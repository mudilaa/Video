import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { createProjectSchema } from '@/lib/validation';
export const runtime = 'nodejs';
export async function GET() {
  const projects = await db.project.findMany({ orderBy: { createdAt: 'desc' }, take: 30, select: { id: true, prompt: true, title: true, style: true, duration: true, status: true, stage: true, progress: true, outputUrl: true, error: true, createdAt: true } });
  return NextResponse.json(projects);
}
export async function POST(request: Request) {
  try {
    const parsed = createProjectSchema.safeParse(await request.json());
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Invalid request.' }, { status: 400 });
    const project = await db.project.create({ data: parsed.data });
    return NextResponse.json({ id: project.id }, { status: 201 });
  } catch { return NextResponse.json({ error: 'Could not create project. Check database configuration.' }, { status: 500 }); }
}
