import Link from 'next/link';
import { notFound } from 'next/navigation';
import { db } from '@/lib/db';
import { Clapperboard, ArrowLeft } from 'lucide-react';
import { ProjectView } from '@/components/project-view';
export const dynamic = 'force-dynamic';
export default async function ProjectPage({params}:{params:{id:string}}){const project=await db.project.findUnique({where:{id:params.id},include:{scenes:{orderBy:{order:'asc'}}}});if(!project)notFound();return <main className="min-h-screen bg-ink"><header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5"><Link href="/" className="flex items-center gap-2 text-sm text-zinc-300"><ArrowLeft size={17}/>Workspace</Link><Link href="/" className="flex items-center gap-2 font-semibold"><span className="grid h-8 w-8 place-items-center rounded-lg bg-accent text-ink"><Clapperboard size={17}/></span>storyframe<span className="text-accent">.</span></Link><Link href="/settings" className="w-20 text-right text-xs text-zinc-400">Модели</Link></header><ProjectView initial={JSON.parse(JSON.stringify(project))}/></main>}
