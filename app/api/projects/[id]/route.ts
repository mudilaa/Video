import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
export const runtime = 'nodejs';
export async function GET(_: Request, { params }: { params: { id: string } }) {
  const project = await db.project.findUnique({ where: { id: params.id }, include: { scenes: { orderBy: { order: 'asc' } } } });
  if (!project) return NextResponse.json({ error: 'Project not found.' }, { status: 404 });
  return NextResponse.json(project);
}
