import { FlFront, flMeta } from "@/views/Flagship.tsx";

// an hour, and at once when an article is new or changed (app/api/refresh, 24 Nov)
export const revalidate = 3600;
export const generateMetadata = () => flMeta("en", "");
export default function Page() { return <FlFront lang="en" />; }
