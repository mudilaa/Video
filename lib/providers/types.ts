export type StoryScene = { title: string; narration: string; visualPrompt: string; duration: number };
export type StoryPlan = { title: string; summary: string; characters: string[]; scenes: StoryScene[] };
