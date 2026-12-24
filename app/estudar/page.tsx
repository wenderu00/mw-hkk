import type { Metadata } from "next";
import { BrowserOnly } from "@/components/app/browser-only";
import { PageSkeleton } from "@/components/app/page-skeleton";
import { StudyView } from "@/components/study/study-view";

export const metadata: Metadata = { title: "Estudar" };

export default function StudyPage() {
  return (
    <BrowserOnly fallback={<PageSkeleton />}>
      <StudyView />
    </BrowserOnly>
  );
}
