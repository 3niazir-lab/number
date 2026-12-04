import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate';
import { normalizeToE164 } from './phone';

/**
 * Escapes XML special characters cleanly.
 */
function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function unescapeXml(value: string): string {
  return value
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&gt;/g, '>')
    .replace(/&lt;/g, '<')
    .replace(/&amp;/g, '&');
}

/**
 * TXT Export: One E.164 phone number per line.
 */
export function buildTxtExport(confirmedPhones: string[]): string {
  return confirmedPhones.join('\n');
}

/**
 * CSV Export: Single column named `phone_e164` for confirmed numbers.
 */
export function buildCsvExport(confirmedPhones: string[]): string {
  const lines = ['phone_e164', ...confirmedPhones];
  return lines.join('\r\n');
}

export interface CampaignSummaryRow {
  campaignName: string;
  campaignCode: string;
  status: string;
  confirmedCount: number;
  notVerifiedCount: number;
  createdAt: string;
}

/**
 * Quick CSV Campaign Report (UTF-8 BOM for seamless Excel Persian rendering).
 */
export function buildCampaignReportCsv(rows: CampaignSummaryRow[]): string {
  const header = [
    'campaign_name',
    'campaign_code',
    'status',
    'telegram_confirmed_count',
    'not_verified_count',
    'created_at',
  ].join(',');

  const escapeCsvCell = (val: string | number): string => {
    const str = String(val);
    const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
    if (/[",\r\n]/.test(safe)) {
      return `"${safe.replace(/"/g, '""')}"`;
    }
    return safe;
  };

  const body = rows.map((r) =>
    [
      escapeCsvCell(r.campaignName),
      escapeCsvCell(r.campaignCode),
      escapeCsvCell(r.status),
      escapeCsvCell(r.confirmedCount),
      escapeCsvCell(r.notVerifiedCount),
      escapeCsvCell(r.createdAt),
    ].join(',')
  );

  // UTF-8 BOM ensures Microsoft Excel opens Persian text cleanly without mojibake
  return '\uFEFF' + [header, ...body].join('\r\n');
}

/**
 * XLSX Export:
 * Single worksheet named `Verified Numbers`, with one column: `Phone Number`.
 * Built using pure Uint8Array OOXML + fflate so it works identically in Browser,
 * Next.js, and Cloudflare Workers without Node fs/stream dependencies.
 */
export function buildXlsxExport(confirmedPhones: string[]): Uint8Array {
  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>`;

  const relsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const workbookRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
</Relationships>`;

  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="Verified Numbers" sheetId="1" r:id="rId1"/>
  </sheets>
</workbook>`;

  const rowXmlParts: string[] = [
    `<row r="1"><c r="A1" t="inlineStr"><is><t>Phone Number</t></is></c></row>`,
  ];

  for (let i = 0; i < confirmedPhones.length; i++) {
    const rowIdx = i + 2;
    const phone = escapeXml(confirmedPhones[i]);
    rowXmlParts.push(
      `<row r="${rowIdx}"><c r="A${rowIdx}" t="inlineStr"><is><t>${phone}</t></is></c></row>`
    );
  }

  const sheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <cols>
    <col min="1" max="1" width="22" customWidth="1"/>
  </cols>
  <sheetData>
    ${rowXmlParts.join('\n    ')}
  </sheetData>
</worksheet>`;

  return zipSync({
    '[Content_Types].xml': strToU8(contentTypesXml),
    '_rels/.rels': strToU8(relsXml),
    'xl/_rels/workbook.xml.rels': strToU8(workbookRelsXml),
    'xl/workbook.xml': strToU8(workbookXml),
    'xl/worksheets/sheet1.xml': strToU8(sheetXml),
  });
}

export interface ParsedImportResult {
  validNumbers: string[];
  duplicateInFile: number;
  invalidRows: number;
  totalRowsScanned: number;
}

/**
 * Extracts raw cell strings from an `.xlsx` OOXML archive (sheet1.xml + sharedStrings.xml).
 */
export function extractStringsFromXlsx(bytes: Uint8Array): string[] {
  const files = unzipSync(bytes);
  const sharedStringsRaw = files['xl/sharedStrings.xml']
    ? strFromU8(files['xl/sharedStrings.xml'])
    : '';

  const sharedStrings: string[] = [];
  if (sharedStringsRaw) {
    const siMatches = sharedStringsRaw.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g);
    for (const match of siMatches) {
      const tMatches = match[1].matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g);
      let combined = '';
      for (const t of tMatches) {
        combined += unescapeXml(t[1]);
      }
      sharedStrings.push(combined);
    }
  }

  // Prefer sheet1.xml, fallback to first worksheet
  const sheetKey = files['xl/worksheets/sheet1.xml']
    ? 'xl/worksheets/sheet1.xml'
    : Object.keys(files).find((k) => /^xl\/worksheets\/sheet\d+\.xml$/.test(k));

  if (!sheetKey) {
    throw new Error('فایل اکسل معتبر نیست (کاربرگ یافت نشد).');
  }

  const sheetXml = strFromU8(files[sheetKey]);
  const extracted: string[] = [];

  const cellMatches = sheetXml.matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>/g);
  for (const match of cellMatches) {
    const attrs = match[1];
    const body = match[2];
    const typeMatch = attrs.match(/\bt="([^"]+)"/);
    const cellType = typeMatch ? typeMatch[1] : 'n';

    if (cellType === 'inlineStr') {
      const tMatches = body.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g);
      let combined = '';
      for (const t of tMatches) {
        combined += unescapeXml(t[1]);
      }
      if (combined.trim()) extracted.push(combined.trim());
    } else if (cellType === 's') {
      const vMatch = body.match(/<v>([\s\S]*?)<\/v>/);
      if (vMatch) {
        const idx = Number.parseInt(vMatch[1].trim(), 10);
        if (!Number.isNaN(idx) && sharedStrings[idx] !== undefined) {
          extracted.push(sharedStrings[idx].trim());
        }
      }
    } else {
      const vMatch = body.match(/<v>([\s\S]*?)<\/v>/);
      if (vMatch && vMatch[1].trim()) {
        // Handle numeric cells stored without leading 0 or scientific notation
        const rawVal = vMatch[1].trim();
        if (/^\d+\.0+$/.test(rawVal)) {
          extracted.push(rawVal.split('.')[0]);
        } else {
          extracted.push(rawVal);
        }
      }
    }
  }

  return extracted;
}

/**
 * Parses an uploaded `.xlsx`, `.csv`, or `.txt` file into normalized, deduplicated E.164 phone numbers.
 */
export function parseSpreadsheetImport(
  bytes: Uint8Array,
  fileName: string,
  defaultCountryCode = '98'
): ParsedImportResult {
  const lower = fileName.toLowerCase();
  let rawCells: string[] = [];

  if (lower.endsWith('.xlsx')) {
    rawCells = extractStringsFromXlsx(bytes);
  } else if (lower.endsWith('.csv') || lower.endsWith('.txt')) {
    const text = strFromU8(bytes).replace(/^\uFEFF/, '');
    const lines = text.split(/\r?\n/);
    for (const line of lines) {
      if (!line.trim()) continue;
      const cols = line.split(/[,;\t]/);
      for (const col of cols) {
        const cleaned = col.replace(/^["']|["']$/g, '').trim();
        if (cleaned) rawCells.push(cleaned);
      }
    }
  } else {
    throw new Error('فرمت فایل پشتیبانی نمی‌شود. لطفاً فایل XLSX، CSV یا TXT بارگذاری کنید.');
  }

  const headerTokens = new Set([
    'phone',
    'phone_number',
    'phone number',
    'phone_e164',
    'mobile',
    'number',
    'شماره',
    'شماره تلفن',
    'تلفن',
    'موبایل',
  ]);

  const seen = new Set<string>();
  let duplicateInFile = 0;
  let invalidRows = 0;
  let totalRowsScanned = 0;

  for (const cell of rawCells) {
    const trimmed = cell.trim();
    if (!trimmed) continue;
    if (headerTokens.has(trimmed.toLowerCase())) continue;

    totalRowsScanned++;
    const normalized = normalizeToE164(trimmed, defaultCountryCode);
    if (!normalized) {
      invalidRows++;
      continue;
    }
    if (seen.has(normalized)) {
      duplicateInFile++;
      continue;
    }
    seen.add(normalized);
  }

  return {
    validNumbers: Array.from(seen),
    duplicateInFile,
    invalidRows,
    totalRowsScanned,
  };
}
