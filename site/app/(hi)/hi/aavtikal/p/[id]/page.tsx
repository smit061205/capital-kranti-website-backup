import { FlArticle, flMeta } from "@/views/Flagship.tsx";

// a day, and at once when the article changes (app/api/refresh; 24 Nov: made again every hour, about 1,150 pages a day)
export const revalidate = 86400;
export const dynamicParams = true;
export async function generateStaticParams() { return []; }
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return flMeta("hi", `/p/${id}`, { id });
}
export default async function Page({ params }: { params: Promise<{ id: string }> }) { return <FlArticle lang="hi" id={(await params).id} />; }
