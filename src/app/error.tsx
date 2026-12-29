"use client";

import * as React from "react";
import Link from "next/link";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  React.useEffect(() => {
    // Log sanitized reference only — never dump stack traces into UI
    console.error(
      JSON.stringify({
        event: "app_error_boundary",
        digest: error.digest ?? null,
      }),
    );
  }, [error.digest]);

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-2xl flex-col items-center justify-center px-4 py-16 text-center">
      <div className="w-full rounded-3xl border border-[#E3ECF7] bg-white p-8 shadow-xl">
        <div className="mx-auto mb-4 inline-flex size-14 items-center justify-center rounded-2xl bg-[#F43F5E]/15 text-[#BE123C]">
          <AlertTriangle className="size-7" aria-hidden="true" />
        </div>
        <h1 className="font-serif text-2xl font-semibold leading-snug text-[#0F1E3D] sm:text-3xl">
          Something went wrong
        </h1>
        <p
          lang="hi"
          className="font-devanagari mt-1 text-base font-medium leading-[1.6] text-[#C2410C]"
        >
          कुछ तकनीकी समस्या आई है। कृपया पुनः प्रयास करें।
        </p>
        <p className="mt-3 text-sm leading-relaxed text-slate-600">
          CareDarwaza could not load this view right now. In a medical emergency,
          call{" "}
          <a href="tel:108" className="font-bold text-[#BE123C] underline">
            108
          </a>{" "}
          or{" "}
          <a href="tel:112" className="font-bold text-[#BE123C] underline">
            112
          </a>{" "}
          directly.
        </p>
        {error.digest ? (
          <p className="mt-2 font-mono text-[11px] text-slate-400">
            Ref: {error.digest}
          </p>
        ) : null}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <Button type="button" onClick={reset} className="rounded-full">
            <RotateCcw className="size-4" aria-hidden="true" />
            <span>Try again / पुनः प्रयास करें</span>
          </Button>
          <Button asChild variant="outline" className="rounded-full">
            <Link href="/">Back home / मुख्य पृष्ठ</Link>
          </Button>
        </div>
      </div>
    </main>
  );
}
