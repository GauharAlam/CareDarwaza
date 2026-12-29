/**
 * Guards external URL sinks against javascript:, data:, or vbscript: injection.
 */
export function toSafeHttpUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Sanitizes phone numbers for safe use in `tel:` links (strips DTMF/URI params).
 */
export function toSafeTelHref(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw.trim().replace(/[^0-9+\-() ]+/g, "").replace(/\s+/g, "");
  const digitsOnly = cleaned.replace(/[^0-9]/g, "");
  if (digitsOnly.length < 3 || digitsOnly.length > 15) return null;
  return `tel:${cleaned}`;
}

export interface DialableNumber {
  href: string;
  label: string;
}

/**
 * Returns the first number a phone can actually dial from the given fields.
 * Government source fields often hold several numbers ("040 30418888, 040
 * 66668888") or non-numbers ("Extn-777"), which must not reach a `tel:` link.
 */
export function pickDialableNumber(
  ...fields: ReadonlyArray<string | null | undefined>
): DialableNumber | null {
  for (const field of fields) {
    // The source also contains a literal backslash-n between numbers.
    for (const part of (field ?? "").split(/\\n|[,;/|\r\n]/)) {
      const label = part.trim().replace(/\s+/g, " ");
      const digits = label.replace(/[^0-9]/g, "").length;
      const isShortCode = /^[0-9]{3,5}$/.test(label);
      if (!isShortCode && (digits < 6 || digits > 13)) continue;
      const href = toSafeTelHref(label);
      if (href) return { href, label };
    }
  }
  return null;
}

/**
 * Safely serializes JSON-LD payloads for embedding inside `<script type="application/ld+json">`.
 */
export function safeJsonLdStringify(payload: unknown): string {
  return JSON.stringify(payload)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}
