import { FlBeat, flMeta } from "@/views/Flagship.tsx";
import { BEATS, isBeat, beatName } from "@/lib/flagship.ts";

// an hour, and at once when an article is new or changed (app/api/refresh, 24 Nov)
export const revalidate = 3600;
export const dynamicParams = false;
export function generateStaticParams() { return BEATS.map((beat) => ({ beat })); }
export async function generateMetadata({ params }: { params: Promise<{ beat: string }> }) {
  const { beat } = await params;
  return flMeta("hi", `/${beat}`, { title: isBeat(beat) ? beatName(beat, "hi") : undefined });
}
export default async function Page({ params }: { params: Promise<{ beat: string }> }) { return <FlBeat lang="hi" beat={(await params).beat} />; }
