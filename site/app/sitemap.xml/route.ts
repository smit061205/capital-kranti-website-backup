// The site's sitemap: a list of its files (lib/feeds.ts sitemapIndex), the fixed pages and one a week of stories
// (app/sitemaps). 23 Nov: one file of every story was 11.5 MB, more than the CDN keeps, so each crawl made it again from
// 15,000 stories, and stories past 15,000 fell out; a week's file is about 2 MB. Kept half an hour by the CDN (lib/feeds.ts xml).
import { sitemapWeeks } from "@/lib/db.ts";
import { sitemapIndex, xml } from "@/lib/feeds.ts";

export const dynamic = "force-dynamic";

export async function GET() {
  const weeks = await sitemapWeeks();
  return xml(sitemapIndex([
    { path: "/sitemaps/pages.xml", lastModified: weeks[0]?.lastModified },
    ...weeks.map((w) => ({ path: `/sitemaps/w-${w.week}.xml`, lastModified: w.lastModified })),
  ]), 1800);
}
