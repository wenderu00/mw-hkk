import { LoadingRegion, Skeleton } from "@/components/ui/skeleton";

export function PageSkeleton() {
  return (
    <LoadingRegion loading label="Carregando a página">
      <div className="flex flex-col gap-6">
        <Skeleton className="h-12 w-64" />
        <div className="grid gap-4 md:grid-cols-3">
          <Skeleton className="h-32" />
          <Skeleton className="h-32" />
          <Skeleton className="h-32" />
        </div>
        <Skeleton className="h-64" />
      </div>
    </LoadingRegion>
  );
}
