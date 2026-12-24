import type { Metadata } from "next";
import { BrowserOnly } from "@/components/app/browser-only";
import { PageSkeleton } from "@/components/app/page-skeleton";
import { TypingView } from "@/components/typing/typing-view";

export const metadata: Metadata = { title: "Digitar" };

export default function TypingPage() {
  return (
    <BrowserOnly fallback={<PageSkeleton />}>
      <TypingView />
    </BrowserOnly>
  );
}
