import { Suspense } from "react";
import { CareDarwazaApp } from "@/components/CareDarwazaApp";
import { Skeleton } from "@/components/ui/skeleton";

function AppShellFallback() {
  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex items-center justify-between">
        <Skeleton className="h-10 w-52 rounded-xl" />
        <Skeleton className="h-9 w-40 rounded-full" />
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Skeleton className="h-[460px] rounded-3xl lg:col-span-7" />
        <Skeleton className="h-[460px] rounded-3xl lg:col-span-5" />
      </div>
    </div>
  );
}

export default function HomePage() {
  return (
    <Suspense fallback={<AppShellFallback />}>
      <CareDarwazaApp />
    </Suspense>
  );
}
