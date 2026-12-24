import { BrowserOnly } from "@/components/app/browser-only";
import { PageSkeleton } from "@/components/app/page-skeleton";
import { HomeView } from "@/components/home/home-view";

export default function HomePage() {
  return (
    <BrowserOnly fallback={<PageSkeleton />}>
      <HomeView />
    </BrowserOnly>
  );
}
