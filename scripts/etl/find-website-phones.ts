import { writeFileSync } from "node:fs";
import { isIP } from "node:net";
import { PrismaClient } from "@prisma/client";
import { toSafeHttpUrl } from "@/lib/url-safety";
import { loadEnvLocalIfMissing } from "../load-env";
import { escapeCsvField } from "./csv-utils";
import {
  extractPhones,
  readWebsitePhones,
  WEBSITE_PHONES_PATH,
  type WebsitePhone,
} from "./website-phones";

const PARALLEL_SITES = 40;
const TIMEOUT_MS = 8_000;
const MAX_PAGE_CHARS = 2_000_000;

async function readPage(url: string): Promise<{ html: string; url: string } | null> {
  try {
    const { hostname } = new URL(url);
    if (isIP(hostname) || !hostname.includes(".")) return null;
    const response = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; hospital-directory/1.0)" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) return null;
    if (!response.headers.get("content-type")?.includes("html")) return null;
    const html = (await response.text()).slice(0, MAX_PAGE_CHARS);
    return { html, url: response.url };
  } catch {
    return null;
  }
}

function findContactPage(html: string, base: string): string | null {
  const href = /href\s*=\s*["']([^"'#]*contact[^"']*)["']/i.exec(html)?.[1];
  if (!href) return null;
  try {
    const url = new URL(href, base);
    return url.hostname === new URL(base).hostname ? toSafeHttpUrl(url.href) : null;
  } catch {
    return null;
  }
}

/** Looks up missing phone numbers on the hospitals' own websites. */
async function main(): Promise<void> {
  loadEnvLocalIfMissing();
  const prisma = new PrismaClient({
    datasourceUrl: process.env.DIRECT_URL || process.env.DATABASE_URL,
  });
  const facilities = await prisma.facility.findMany({
    where: { phone: null, website: { not: null } },
    select: { id: true, name: true, state: true, website: true },
    orderBy: { id: "asc" },
  });
  await prisma.$disconnect();

  const queue = [...facilities];
  const found: WebsitePhone[] = [];
  let opened = 0;
  await Promise.all(
    Array.from({ length: PARALLEL_SITES }, async () => {
      for (let next = queue.shift(); next; next = queue.shift()) {
        const url = toSafeHttpUrl(next.website);
        const home = url ? await readPage(url) : null;
        if (!home) continue;
        opened += 1;
        let page = home;
        let phone = extractPhones(home.html, next.name, next.state);
        if (!phone) {
          const contactUrl = findContactPage(home.html, home.url);
          const contact = contactUrl ? await readPage(contactUrl) : null;
          if (contact) {
            page = contact;
            phone = extractPhones(contact.html, next.name, next.state);
          }
        }
        if (phone) found.push({ id: next.id, phone, page: page.url });
      }
    }),
  );

  // Numbers from earlier runs stay: their hospitals now have a phone, so they
  // are no longer looked up here.
  const merged = new Map(
    [...readWebsitePhones(), ...found].map((entry) => [entry.id, entry]),
  );
  const entries = [...merged.values()].sort((a, b) => a.id.localeCompare(b.id));
  // "+91" would be read as a formula by the CSV escaper, so quote it directly.
  const lines = entries.map(
    ({ id, phone, page }) => `${id},"${phone}",${escapeCsvField(page)}`,
  );
  writeFileSync(
    WEBSITE_PHONES_PATH,
    `${["facility_id,phone,page", ...lines].join("\n")}\n`,
  );
  console.info(
    JSON.stringify({ status: "ok", sites: facilities.length, opened, found: found.length }),
  );
  process.exit(0);
}

main().catch((err: unknown) => {
  console.error(
    `find-website-phones failed (${err instanceof Error ? err.name : "UnknownError"})`,
  );
  process.exit(1);
});
