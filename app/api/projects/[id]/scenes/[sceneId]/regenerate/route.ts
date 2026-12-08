import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
export const runtime = 'nodejs';
export async function POST(_: Request, { params }: { params: { id: string; sceneId: string } }) {
  const scene = await db.scene.findFirst({ where: { id: params.sceneId, projectId: params.id } });
  if (!scene) return NextResponse.json({ error: 'Scene not found.' }, { status: 404 });
  const project = await db.project.findUniqueOrThrow({ where: { id: params.id } });
  if (project.status === 'processing') return NextResponse.json({ error: 'Wait for current render to finish.' }, { status: 409 });
  await db.project.update({ where: { id: params.id }, data: { status: 'queued', stage: 'queued', progress: 0, outputUrl: null, error: null } });
  return NextResponse.json({ ok: true });
}
