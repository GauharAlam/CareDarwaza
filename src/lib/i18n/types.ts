export type DisplayLang = "both" | "en" | "hi";

export interface BilingualText {
  en: string;
  hi: string;
}

export function pickText(text: BilingualText, lang: DisplayLang): string {
  if (lang === "hi") return text.hi;
  return text.en;
}

export function formatDual(
  en: string,
  hi: string,
  lang: DisplayLang,
  separator = " / ",
): string {
  if (lang === "en") return en;
  if (lang === "hi") return hi;
  return `${en}${separator}${hi}`;
}
