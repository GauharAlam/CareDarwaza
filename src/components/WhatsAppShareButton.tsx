"use client";

import * as React from "react";
import { MessageCircle } from "lucide-react";
import { Button, type ButtonProps } from "@/components/ui/button";
import { buildWhatsAppShareUrl } from "@/lib/facility-links";
import { SITE_COPY } from "@/lib/i18n/dictionary";
import { pickText, type DisplayLang } from "@/lib/i18n/types";
import type { FacilitySummary } from "@/lib/validators";

const noSubscription = () => () => {};

export interface WhatsAppShareButtonProps
  extends Pick<ButtonProps, "size" | "variant" | "className"> {
  facility: FacilitySummary;
  displayLang: DisplayLang;
}

export function WhatsAppShareButton({
  facility,
  displayLang,
  ...buttonProps
}: WhatsAppShareButtonProps) {
  // The server cannot know the public address, so the page link joins on load.
  const origin = React.useSyncExternalStore(
    noSubscription,
    () => window.location.origin,
    () => null,
  );
  return (
    <Button asChild {...buttonProps}>
      <a
        href={buildWhatsAppShareUrl(facility, {
          origin,
          lang: displayLang === "hi" ? "hi" : "en",
        })}
        target="_blank"
        rel="noopener noreferrer"
      >
        <MessageCircle aria-hidden="true" />
        <span className={displayLang === "hi" ? "font-devanagari" : ""}>
          {pickText(SITE_COPY.shareWhatsApp, displayLang)}
        </span>
      </a>
    </Button>
  );
}
