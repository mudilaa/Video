import { spawn } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { StoryPlan } from './types';

const ollamaUrl = () => (process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434').replace(/\/$/, '');
const comfyUrl = () => (process.env.COMFYUI_BASE_URL || 'http://127.0.0.1:8188').replace(/\/$/, '');
const outputDir = (projectId: string) => path.join(process.cwd(), process.env.VIDEO_OUTPUT_DIR || 'public/generated', projectId);

async function jsonRequest(url: string, init?: RequestInit) {
  const response = await fetch(url, { ...init, signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`Local provider ${url} returned HTTP ${response.status}. Check that the local service is running.`);
  return response.json();
}

export async function makeStory(prompt: string, style: string, duration: number, aspectRatio: string): Promise<StoryPlan> {
  const count = Math.max(3, Math.min(20, Math.ceil(duration / 15)));
  const response = await jsonRequest(`${ollamaUrl()}/api/generate`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: process.env.OLLAMA_TEXT_MODEL || 'llama3.2', stream: false, format: 'json',
      prompt: `Return only JSON matching {"title":string,"summary":string,"characters":string[],"scenes":[{"title":string,"narration":string,"visualPrompt":string,"duration":number}]}. Create exactly ${count} coherent scenes for a ${duration}-second ${aspectRatio} animated film. Style: ${style}. User idea: ${prompt}. Keep character descriptions visually consistent; repeat their stable appearance in every visualPrompt. Distribute duration evenly.` })
  });
  let plan: StoryPlan;
  try { plan = JSON.parse(response.response); } catch { throw new Error('Ollama returned an invalid storyboard. Try another local text model.'); }
  if (!plan?.title || !Array.isArray(plan.scenes) || plan.scenes.length === 0) throw new Error('The local text model returned an incomplete storyboard.');
  return plan;
}

function replaceWorkflow(value: unknown, replacements: Record<string, string | number>): unknown {
  if (typeof value === 'string') return Object.entries(replacements).reduce((result, [key, replacement]) => result.replaceAll(key, String(replacement)), value);
  if (Array.isArray(value)) return value.map(item => replaceWorkflow(item, replacements));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, replaceWorkflow(item, replacements)]));
  return value;
}
async function readWorkflow(envName: string) {
  const file = process.env[envName];
  if (!file) throw new Error(`${envName} is not set. Configure an exported ComfyUI API workflow; no cloud fallback is used.`);
  return JSON.parse(await readFile(path.resolve(file), 'utf8'));
}
async function runComfyWorkflow(workflow: unknown, replacements: Record<string, string | number>, projectId: string, prefix: string) {
  const submitted = await jsonRequest(`${comfyUrl()}/prompt`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt: replaceWorkflow(workflow, replacements) }) });
  if (!submitted.prompt_id) throw new Error('ComfyUI did not return a prompt id. Check the exported workflow and its required nodes.');
  for (let attempt = 0; attempt < 900; attempt++) {
    await new Promise(resolve => setTimeout(resolve, 2000));
    const history = await jsonRequest(`${comfyUrl()}/history/${submitted.prompt_id}`);
    const record = history[submitted.prompt_id];
    if (!record) continue;
    const files: Array<{filename:string;subfolder?:string;type?:string}> = [];
    for (const node of Object.values(record.outputs || {}) as any[]) for (const kind of ['images', 'gifs', 'videos']) if (Array.isArray(node[kind])) files.push(...node[kind]);
    if (!files.length) continue;
    const file = files[0];
    const query = new URLSearchParams({ filename: file.filename, subfolder: file.subfolder || '', type: file.type || 'output' });
    const response = await fetch(`${comfyUrl()}/view?${query}`);
    if (!response.ok) throw new Error(`ComfyUI output download failed (${response.status}).`);
    const dir = outputDir(projectId); await mkdir(dir, { recursive: true });
    const extension = path.extname(file.filename) || (prefix === 'scene' ? '.png' : '.mp4');
    const target = path.join(dir, `${prefix}-${Date.now()}${extension}`);
    await writeFile(target, Buffer.from(await response.arrayBuffer()));
    return `/generated/${projectId}/${path.basename(target)}`;
  }
  throw new Error('ComfyUI generation timed out after 30 minutes. Check the local queue and GPU memory.');
}
export async function makeImage(prompt: string, aspectRatio: string, projectId = 'preview', sceneNo = Date.now()): Promise<Buffer> {
  const workflow = await readWorkflow('COMFYUI_IMAGE_WORKFLOW');
  const [width, height] = aspectRatio === '9:16' ? [768, 1360] : aspectRatio === '1:1' ? [1024, 1024] : [1360, 768];
  const url = await runComfyWorkflow(workflow, { '__PROMPT__': prompt, '__WIDTH__': width, '__HEIGHT__': height, '__SEED__': Math.floor(Math.random() * 2 ** 31), '__SCENE__': sceneNo }, projectId, 'frame');
  return readFile(path.join(process.cwd(), 'public', url.replace(/^\//, '')));
}
export async function animateImage(image: Buffer, prompt: string, projectId: string, sceneNo: number): Promise<string> {
  const workflow = await readWorkflow('COMFYUI_VIDEO_WORKFLOW');
  const upload = new FormData(); upload.append('image', new Blob([new Uint8Array(image)], { type: 'image/png' }), `scene-${sceneNo}.png`); upload.append('overwrite', 'true');
  const uploaded = await fetch(`${comfyUrl()}/upload/image`, { method: 'POST', body: upload });
  if (!uploaded.ok) throw new Error(`ComfyUI image upload failed (${uploaded.status}).`);
  const file = await uploaded.json();
  return runComfyWorkflow(workflow, { '__PROMPT__': prompt, '__IMAGE_FILENAME__': file.name, '__IMAGE_SUBFOLDER__': file.subfolder || '', '__SEED__': Math.floor(Math.random() * 2 ** 31), '__SCENE__': sceneNo }, projectId, 'video');
}
export async function makeSpeech(text: string): Promise<Buffer> {
  const executable = process.env.PIPER_EXECUTABLE || 'piper';
  return new Promise((resolve, reject) => {
    const child = spawn(executable, ['--model', process.env.PIPER_MODEL || ''], { stdio: ['pipe', 'pipe', 'pipe'] });
    const chunks: Buffer[] = []; let error = '';
    child.stdout.on('data', chunk => chunks.push(Buffer.from(chunk))); child.stderr.on('data', chunk => { error += chunk.toString(); });
    child.once('error', () => reject(new Error('Piper was not found. Install Piper and set PIPER_MODEL to a downloaded voice model path.')));
    child.once('close', code => code === 0 && chunks.length ? resolve(Buffer.concat(chunks)) : reject(new Error(`Piper TTS failed: ${error || `exit code ${code}`}`)));
    child.stdin.end(text);
  });
}
