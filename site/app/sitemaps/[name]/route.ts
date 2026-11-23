// The site's sitemap files (listed by app/sitemap.xml): pages.xml, the fixed pages, sections, past issues and Aavtikal;
// w-<Monday>.xml, a week's stories (India time). Every page in its three languages, each naming all its versions; a story
// or article not yet translated is listed in Gujarati only. A past week's file changes only when the editor changes a
// story, so the CDN keeps it a day; this week's and the pages' half an hour (lib/feeds.ts xml).
import { archiveDays, sitemapEntries } from "@/lib/db.ts";
import { siteMap, xml } from "@/lib/feeds.ts";
import { langsOf } from "@/lib/meta.ts";
import { ALL_SECTIONS } from "@/lib/sections.ts";
import { POLICY } from "@/views/Policy.tsx";
import { BEATS, features } from "@/lib/flagship.ts";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ name: string }> }) {
  const name = (await params).name;
  if (name === "pages.xml") {
    const [days, flagship] = await Promise.all([archiveDays(), features({ limit: 500 })]);
    return xml(siteMap([
      { path: "/" }, { path: "/latest" }, { path: "/archive" },
      ...ALL_SECTIONS.map((k) => ({ path: `/section/${k}` })),
      ...Object.keys(POLICY).map((p) => ({ path: `/${p}` })),
      ...days.map((d) => ({ path: `/archive/${d.date}` })),
      { path: "/aavtikal" }, ...BEATS.map((b) => ({ path: `/aavtikal/${b}` })),
      ...flagship.map((f) => ({ path: `/aavtikal/p/${f.id}`, lastModified: f.updatedAt, langs: langsOf(f) })),
    ]), 1800);
  }
  const week = name.match(/^w-(\d{4}-\d{2}-\d{2})\.xml$/)?.[1];
  if (!week || Number.isNaN(Date.parse(week))) return new Response("not found", { status: 404 });
  const stories = await sitemapEntries(undefined, week);
  if (!stories.length) return new Response("not found", { status: 404, headers: { "cache-control": "public, max-age=0, s-maxage=600" } });
  const recent = Date.now() - Date.parse(`${week}T00:00:00+05:30`) < 14 * 86400_000;
  return xml(siteMap(stories.map((s) => ({ path: `/news/${s.id}`, lastModified: s.updatedAt, langs: langsOf(s) }))), recent ? 1800 : 86400);
}
