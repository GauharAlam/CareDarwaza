import Link from "next/link";
import { MapPinOff, PhoneCall } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-2xl flex-col items-center justify-center px-4 py-16 text-center">
      <div className="w-full rounded-3xl bg-[#0F1E3D] p-8 text-white shadow-2xl sm:p-10">
        <div className="mx-auto mb-4 inline-flex size-14 items-center justify-center rounded-2xl bg-[#1E3561] text-[#FDBA74]">
          <MapPinOff className="size-7" aria-hidden="true" />
        </div>
        <p className="text-xs font-bold tracking-[0.2em] text-[#FDBA74] uppercase">
          404 · Not Found
        </p>
        <h1 className="font-serif mt-2 text-3xl font-semibold leading-tight text-white">
          This care page was not found
        </h1>
        <p
          lang="hi"
          className="font-devanagari mt-2 text-base font-medium leading-[1.6] text-[#FDBA74]"
        >
          यह अस्पताल या पृष्ठ उपलब्ध नहीं है। मुख्य खोज पृष्ठ पर लौटें।
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <Button asChild className="rounded-full">
            <Link href="/">Open CareDarwaza / खोज शुरू करें</Link>
          </Button>
          <Button
            asChild
            variant="pillDark"
            className="rounded-full"
          >
            <a href="tel:108">
              <PhoneCall className="size-4" aria-hidden="true" />
              <span>108 / 112 Emergency</span>
            </a>
          </Button>
        </div>
      </div>
    </main>
  );
}
