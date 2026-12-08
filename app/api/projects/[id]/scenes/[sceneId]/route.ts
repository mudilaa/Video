import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { z } from 'zod';
export const runtime = 'nodejs';
const schema = z.object({ narration: z.string().trim().min(1).max(4000) });
export async function PATCH(request: Request, { params }: { params: { id: string; sceneId: string } }) {
  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: 'Narration must be between 1 and 4000 characters.' }, { status: 400 });
  const scene = await db.scene.findFirst({ where: { id: params.sceneId, projectId: params.id } });
  if (!scene) return NextResponse.json({ error: 'Scene not found.' }, { status: 404 });
  const project = await db.project.findUniqueOrThrow({ where: { id: params.id } });
  if (project.status === 'processing') return NextResponse.json({ error: 'Wait for the current render before editing narration.' }, { status: 409 });
  await db.scene.update({ where: { id: scene.id }, data: { narration: parsed.data.narration } });
  await db.project.update({ where: { id: params.id }, data: { status: 'queued', stage: 'queued', progress: 0, outputUrl: null, error: null } });
  return NextResponse.json({ ok: true, message: 'Narration saved and render queued.' });
}
