import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex w-fit shrink-0 items-center justify-center gap-1 overflow-visible whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-semibold leading-normal transition-colors focus:outline-none focus:ring-2 focus:ring-[#F97316] focus:ring-offset-1 [&>svg]:pointer-events-none [&>svg]:size-3",
  {
    variants: {
      variant: {
        default: "border-transparent bg-[#0F1E3D] text-white",
        coral: "border-transparent bg-[#F97316] text-white",
        verified: "border-[#14B8A6]/30 bg-[#14B8A6]/15 text-[#0F766E]",
        emergency: "border-[#F43F5E]/30 bg-[#F43F5E]/15 text-[#BE123C]",
        pillDark: "border-[#2D4A7D] bg-[#1E3561] text-[#E3ECF7]",
        accentSoft: "border-[#CBD5E1] bg-[#E3ECF7] text-[#0F1E3D]",
        outline: "border-[#CBD5E1] bg-white text-[#0F1E3D]",
        warning: "border-amber-300 bg-amber-50 text-amber-800",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <span
      data-slot="badge"
      className={cn(badgeVariants({ variant }), className)}
      {...props}
    />
  );
}

export { Badge, badgeVariants };
