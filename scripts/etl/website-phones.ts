import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { Prisma, type PrismaClient } from "@prisma/client";
import { parseCsvLine } from "./csv-utils";
import { nameKey, parseIndianPhones } from "./osm-transform";

/** facility_id, phone and page, written by `npm run etl:website-phones`. */
export const WEBSITE_PHONES_PATH = path.resolve(
  process.cwd(),
  "scripts/etl/data/website-phones.csv",
);

/** Words of a hospital name long enough to recognise it on a web page. */
function distinctiveWords(name: string): string[] {
  return name
    .split(/[^A-Za-z0-9]+/)
    .filter((word) => word.length >= 4 && nameKey(word).length >= 4);
}

/**
 * Reads the numbers a hospital's own page offers for calling (`tel:` links).
 * Old hospital domains are often resold, so a page that does not mention the
 * hospital's name gives nothing.
 */
export function extractPhones(
  html: string,
  hospitalName: string,
  state: string,
): string | null {
  const text = html
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .toLowerCase();
  const words = distinctiveWords(hospitalName);
  if (words.length === 0) return null;
  if (!words.every((word) => text.includes(word.toLowerCase()))) return null;
  const numbers = [...html.matchAll(/href\s*=\s*["']\s*tel:([^"']+)["']/gi)].map(
    ([, raw = ""]) => {
      try {
        return decodeURIComponent(raw);
      } catch {
        return "";
      }
    },
  );
  const phones = parseIndianPhones(state, ...numbers);
  return phones ? phones.split(", ").slice(0, 2).join(", ") : null;
}

export interface WebsitePhone {
  id: string;
  phone: string;
  page: string;
}

export function readWebsitePhones(): WebsitePhone[] {
  if (!existsSync(WEBSITE_PHONES_PATH)) return [];
  return readFileSync(WEBSITE_PHONES_PATH, "utf8")
    .split(/\r?\n/)
    .slice(1)
    .filter(Boolean)
    .map(parseCsvLine)
    .map(([id = "", phone = "", page = ""]) => ({ id, phone, page }))
    .filter(({ id, phone }) => id && phone);
}

/** Fills in missing phone numbers only; never replaces one from a source. */
export async function applyWebsitePhones(prisma: PrismaClient): Promise<number> {
  const rows = readWebsitePhones();
  if (rows.length === 0) return 0;
  return prisma.$executeRaw(Prisma.sql`
    UPDATE "facilities" f
    SET "phone" = v.phone, "updated_at" = NOW()
    FROM (VALUES ${Prisma.join(
      rows.map(({ id, phone }) => Prisma.sql`(${id}::text, ${phone}::text)`),
    )}) AS v(id, phone)
    WHERE f."id" = v.id AND f."phone" IS NULL
  `);
}
