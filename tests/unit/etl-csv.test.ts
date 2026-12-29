import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  canonicalizeHeader,
  parseCsvLine,
  streamCsvRecords,
} from "../../scripts/etl/csv-utils";
import {
  parseCsvRecordsFromString,
  validateFacilityRecordForDedupe,
} from "../../scripts/etl/facility-validation";

const tempDirs: string[] = [];

function createTempCsv(content: string): string {
  const dir = mkdtempSync(path.join(tmpdir(), "cd-etl-test-"));
  tempDirs.push(dir);
  const filePath = path.join(dir, "sample.csv");
  writeFileSync(filePath, content, "utf8");
  return filePath;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe("ETL CSV parser & hygiene validation", () => {
  it("normalizes data.gov.in / AIKosh / NIN header aliases and parses quoted fields", () => {
    expect(canonicalizeHeader("NIN Code")).toBe("hfr_id");
    expect(canonicalizeHeader("Hospital Name")).toBe("name");
    expect(canonicalizeHeader("Pin Code")).toBe("pincode");
    expect(canonicalizeHeader("Lon")).toBe("longitude");

    const parsed = parseCsvLine(
      '\uFEFF"IN0710000123","AIIMS, ""New Delhi""",110029,28.5672,77.21',
    );
    expect(parsed).toEqual([
      "IN0710000123",
      'AIIMS, "New Delhi"',
      "110029",
      "28.5672",
      "77.21",
    ]);
  });

  it("streams UTF-8 BOM CSV with embedded newlines and rejects corrupt coords, missing columns, and duplicate NIN codes", async () => {
    const csv = [
      '\uFEFF"NIN Code","Hospital Name","Address","State","District","Pin Code","Latitude","Lon"',
      '"NIN-001","AIIMS New Delhi","Ansari Nagar,\nNew Delhi","Delhi","New Delhi","110029","28.5672","77.2100"',
      '"NIN-002","Bad Coords Hospital","Main Rd","Bihar","Patna","800001","abc","85.1376"',
      '"NIN-003","Zero Coords Hospital","Main Rd","Bihar","Patna","800001","0","0"',
      '"NIN-004","London Hospital","Baker St","Delhi","New Delhi","110001","51.5074","-0.1278"',
      '"NIN-005","Swapped LatLng","Station Rd","Delhi","New Delhi","110001","77.2100","28.5672"',
      '"NIN-006","","Missing Name Rd","Delhi","New Delhi","110001","28.6139","77.2090"',
      '"NIN-007","Bad Pincode Clinic","Park Rd","Delhi","New Delhi","00012","28.6139","77.2090"',
      '"NIN-001","AIIMS Duplicate NIN","Ansari Nagar","Delhi","New Delhi","110029","28.5672","77.2100"',
      '"","No NIN First","Civil Lines","Uttar Pradesh","Lucknow","226003","26.8690","80.9160"',
      '"","No NIN First","Civil Lines","Uttar Pradesh","Lucknow","226003","26.8690","80.9160"',
      '"NIN-008","GB Pant Port Blair","Atlanta Point","Andaman and Nicobar Islands","South Andaman","744104","11.6234","92.7265"',
    ].join("\r\n");

    const filePath = createTempCsv(csv);
    const seenKeys = new Set<string>();
    const accepted: string[] = [];
    const rejects: Record<string, string> = {};

    for await (const { record } of streamCsvRecords(filePath)) {
      const outcome = validateFacilityRecordForDedupe(record, seenKeys);
      if (outcome.ok) {
        accepted.push(outcome.name);
      } else {
        const key = record.hfr_id || record.name || "empty";
        rejects[key] = outcome.reason;
      }
    }

    expect(accepted).toEqual([
      "AIIMS New Delhi",
      "No NIN First",
      "GB Pant Port Blair",
    ]);
    expect(rejects["NIN-002"]).toBe("INVALID_COORDS");
    expect(rejects["NIN-003"]).toBe("OUT_OF_INDIA_BOUNDS");
    expect(rejects["NIN-004"]).toBe("OUT_OF_INDIA_BOUNDS");
    expect(rejects["NIN-005"]).toBe("OUT_OF_INDIA_BOUNDS");
    expect(rejects["NIN-006"]).toBe("MISSING_NAME");
    expect(rejects["NIN-007"]).toBe("INVALID_PINCODE");
    expect(rejects["NIN-001"]).toBe("DUPLICATE_IN_FILE");
    expect(rejects["No NIN First"]).toBe("DUPLICATE_IN_FILE");
  });

  it("handles missing optional and required columns safely without throwing", () => {
    const csv = [
      "Hospital Name,State",
      "Minimal Clinic,Delhi",
    ].join("\n");
    const rows = parseCsvRecordsFromString(csv);
    expect(rows).toHaveLength(1);
    const outcome = validateFacilityRecordForDedupe(rows[0]!, new Set());
    expect(outcome).toEqual({ ok: false, reason: "INVALID_COORDS" });
  });
});
