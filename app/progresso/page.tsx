import type { Metadata } from "next";
import { BrowserOnly } from "@/components/app/browser-only";
import { PageSkeleton } from "@/components/app/page-skeleton";
import { ProgressView } from "@/components/progress/progress-view";

export const metadata: Metadata = { title: "Progresso" };

export default function ProgressPage() {
  return (
    <BrowserOnly fallback={<PageSkeleton />}>
      <ProgressView />
    </BrowserOnly>
  );
}
