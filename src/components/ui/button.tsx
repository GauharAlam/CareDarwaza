import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-semibold leading-normal transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316] focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "bg-[#F97316] text-white shadow-sm hover:bg-[#EA580C]",
        navy: "bg-[#0F1E3D] text-white hover:bg-[#1E3561]",
        pillDark: "bg-[#1E3561] text-white hover:bg-[#29457A]",
        destructive: "bg-[#F43F5E] text-white hover:bg-[#E11D48]",
        verified: "bg-[#14B8A6] text-white hover:bg-[#0D9488]",
        outline:
          "border border-[#CBD5E1] bg-white text-[#0F1E3D] hover:bg-[#E3ECF7]/60",
        secondary: "bg-[#E3ECF7] text-[#0F1E3D] hover:bg-[#D4E2F3]",
        ghost: "text-[#0F1E3D] hover:bg-[#E3ECF7]/70",
        link: "text-[#F97316] underline-offset-4 hover:underline",
      },
      size: {
        default: "min-h-10 px-4 py-2",
        sm: "min-h-9 rounded-md px-3 py-1.5 text-xs",
        lg: "min-h-11 rounded-xl px-6 py-2.5 text-base",
        icon: "size-10",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return (
      <Comp
        ref={ref}
        data-slot="button"
        className={cn(buttonVariants({ variant, size, className }))}
        {...props}
      />
    );
  },
);
Button.displayName = "Button";

export { Button, buttonVariants };
