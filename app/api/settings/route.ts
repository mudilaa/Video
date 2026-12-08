import { NextResponse } from 'next/server';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
export const runtime = 'nodejs';
export async function GET() {
  const check = async (url: string) => { try { const response = await fetch(url, { signal: AbortSignal.timeout(2500) }); return response.ok; } catch { return false; } };
  const ollama = (process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434').replace(/\/$/, '');
  const comfy = (process.env.COMFYUI_BASE_URL || 'http://127.0.0.1:8188').replace(/\/$/, '');
  const workflowExists = async (key: string) => { try { if (!process.env[key]) return false; await readFile(path.resolve(process.env[key]!)); return true; } catch { return false; } };
  const writable = async () => { try { const dir = path.resolve(process.env.VIDEO_OUTPUT_DIR || 'public/generated'); await mkdir(dir, { recursive: true }); return true; } catch { return false; } };
  const [ollamaOnline, comfyOnline, imageWorkflow, videoWorkflow, outputWritable] = await Promise.all([check(`${ollama}/api/tags`), check(`${comfy}/system_stats`), workflowExists('COMFYUI_IMAGE_WORKFLOW'), workflowExists('COMFYUI_VIDEO_WORKFLOW'), writable()]);
  return NextResponse.json({ providers: { text: { name: 'Ollama (local)', online: ollamaOnline, ready: ollamaOnline }, image: { name: 'ComfyUI (local)', online: comfyOnline, ready: comfyOnline && imageWorkflow }, video: { name: 'ComfyUI (local)', online: comfyOnline, ready: comfyOnline && videoWorkflow }, voice: { name: 'Piper (local)', online: Boolean(process.env.PIPER_MODEL), ready: Boolean(process.env.PIPER_MODEL) }, export: { name: 'FFmpeg (local)', online: outputWritable, ready: outputWritable } }, billing: 'No cloud AI APIs are called. Local electricity and hardware costs may apply.' });
}
