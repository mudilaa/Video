import type { Metadata } from 'next';
import './globals.css';
export const metadata: Metadata = { title: 'Storyframe — AI Video Studio', description: 'Turn one idea into an animated story.' };
export default function RootLayout({ children }: { children: React.ReactNode }) { return <html lang="en"><body>{children}</body></html>; }
