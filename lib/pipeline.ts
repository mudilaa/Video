import { spawn } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { db } from './db';
import { makeImage, makeSpeech, makeStory } from './providers/openai';
import { animateImage } from './providers/replicate';

const outputRoot = (id: string) => path.join(process.cwd(), process.env.VIDEO_OUTPUT_DIR || 'public/generated', id);
async function ffmpeg(args: string[]) {
  await new Promise<void>((resolve, reject) => {
    const child = spawn(process.env.FFMPEG_PATH || 'ffmpeg', args, { stdio: 'ignore' });
    child.once('error', reject);
    child.once('close', code => code === 0 ? resolve() : reject(new Error(`FFmpeg exited with code ${code}. Install FFmpeg and add it to PATH.`)));
  });
}
function dimensions(ratio: string) { return ratio === '9:16' ? '720:1280' : ratio === '1:1' ? '1080:1080' : '1280:720'; }
async function combine(video: string, audio: string, output: string, ratio: string) {
  const size = dimensions(ratio);
  await ffmpeg(['-y', '-i', video, '-i', audio, '-vf', `scale=${size}:force_original_aspect_ratio=decrease,pad=${size}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=24,format=yuv420p`, '-c:v', 'libx264', '-preset', 'veryfast', '-c:a', 'aac', '-ar', '44100', '-shortest', '-movflags', '+faststart', output]);
}
async function assemble(projectId: string, scenes: Array<{ videoUrl: string | null }>) {
  const dir = outputRoot(projectId);
  const concat = path.join(dir, 'concat.txt');
  const entries = scenes.map(scene => {
    const clip = path.join(process.cwd(), 'public', scene.videoUrl!.replace(/^\//, ''));
    return `file '${clip.replaceAll("'", "'\\''")}'`;
  });
  await writeFile(concat, entries.join('\n'));
  await ffmpeg(['-y', '-f', 'concat', '-safe', '0', '-i', concat, '-c', 'copy', '-movflags', '+faststart', path.join(dir, 'final.mp4')]);
  return `/generated/${projectId}/final.mp4`;
}
async function renderProject(id: string) {
  const project = await db.project.findUniqueOrThrow({ where: { id }, include: { scenes: { orderBy: { order: 'asc' } } } });
  const dir = outputRoot(id);
  await mkdir(dir, { recursive: true });
  try {
    await db.project.update({ where: { id }, data: { status: 'processing', stage: 'script', progress: 3, error: null } });
    let scenes = project.scenes;
    if (!scenes.length) {
      const plan = await makeStory(project.prompt, project.style, project.duration, project.aspectRatio);
      await db.project.update({ where: { id }, data: { title: plan.title, script: plan.summary, stage: 'characters', progress: 12 } });
      scenes = await Promise.all(plan.scenes.map((scene, index) => db.scene.create({ data: { projectId: id, order: index + 1, title: scene.title, narration: scene.narration, visualPrompt: scene.visualPrompt, duration: scene.duration } })));
    }
    await db.project.update({ where: { id }, data: { stage: 'characters', progress: 15 } });
    const characterNotes = scenes.map(scene => scene.visualPrompt).join('\n');
    await db.project.update({ where: { id }, data: { stage: 'frames', progress: 20 } });
    for (let i = 0; i < scenes.length; i++) {
      const scene = scenes[i];
      const image = await makeImage(`${scene.visualPrompt}. Preserve consistent character appearance across the film. Continuity notes: ${characterNotes}. Art style: ${project.style}. No lettering or captions.`, project.aspectRatio);
      await writeFile(path.join(dir, `scene-${scene.order}.png`), image);
      await db.scene.update({ where: { id: scene.id }, data: { imageUrl: `/generated/${id}/scene-${scene.order}.png`, status: 'frame-ready' } });
      await db.project.update({ where: { id }, data: { progress: 20 + Math.round((i + 1) / scenes.length * 22) } });
    }
    await db.project.update({ where: { id }, data: { stage: 'animation', progress: 43 } });
    for (let i = 0; i < scenes.length; i++) {
      const scene = scenes[i];
      const image = await readFile(path.join(dir, `scene-${scene.order}.png`));
      const videoUrl = await animateImage(image, scene.visualPrompt, id, scene.order);
      await db.scene.update({ where: { id: scene.id }, data: { videoUrl, status: 'animated' } });
      await db.project.update({ where: { id }, data: { progress: 43 + Math.round((i + 1) / scenes.length * 27) } });
    }
    await db.project.update({ where: { id }, data: { stage: 'voice', progress: 72 } });
    for (let i = 0; i < scenes.length; i++) {
      const scene = scenes[i];
      const audio = await makeSpeech(scene.narration);
      await writeFile(path.join(dir, `scene-${scene.order}.mp3`), audio);
      await db.scene.update({ where: { id: scene.id }, data: { audioUrl: `/generated/${id}/scene-${scene.order}.mp3` } });
      await db.project.update({ where: { id }, data: { progress: 72 + Math.round((i + 1) / scenes.length * 15) } });
    }
    await db.project.update({ where: { id }, data: { stage: 'render', progress: 90 } });
    const readyScenes = await db.scene.findMany({ where: { projectId: id }, orderBy: { order: 'asc' } });
    for (const scene of readyScenes) {
      const video = path.join(process.cwd(), 'public', scene.videoUrl!.replace(/^\//, ''));
      const audio = path.join(process.cwd(), 'public', scene.audioUrl!.replace(/^\//, ''));
      const merged = path.join(dir, `scene-${scene.order}-final.mp4`);
      await combine(video, audio, merged, project.aspectRatio);
      await db.scene.update({ where: { id: scene.id }, data: { videoUrl: `/generated/${id}/scene-${scene.order}-final.mp4`, status: 'complete' } });
    }
    const outputUrl = await assemble(id, await db.scene.findMany({ where: { projectId: id }, orderBy: { order: 'asc' } }));
    await db.project.update({ where: { id }, data: { status: 'complete', stage: 'complete', progress: 100, outputUrl } });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Generation failed unexpectedly.';
    await db.project.update({ where: { id }, data: { status: 'failed', error: message } });
  }
}
export async function processNext() {
  const project = await db.project.findFirst({ where: { status: 'queued' }, orderBy: { createdAt: 'asc' } });
  if (!project) return false;
  const claimed = await db.project.updateMany({ where: { id: project.id, status: 'queued' }, data: { status: 'processing' } });
  if (!claimed.count) return true;
  await renderProject(project.id);
  return true;
}
