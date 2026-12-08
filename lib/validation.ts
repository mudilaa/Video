import {z} from 'zod';
export const styles=['2D Cartoon','Anime','Pencil Sketch','Watercolor','Comic','3D Animation','Cinematic','Pixel Art'] as const;
export const createProjectSchema=z.object({prompt:z.string().trim().min(8).max(2000),style:z.enum(styles).default('Cinematic'),duration:z.coerce.number().int().min(15).max(300).default(30),aspectRatio:z.enum(['16:9','9:16','1:1']).default('16:9')});
export function stageLabel(stage:string){return ({queued:'Waiting for a worker',script:'Writing your story',characters:'Designing characters',frames:'Creating story frames',animation:'Animating scenes',voice:'Recording narration',render:'Rendering MP4',complete:'Ready to watch'} as Record<string,string>)[stage]??stage}
