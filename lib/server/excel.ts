import fs from 'node:fs';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { getRuntimeCloudflareEnv } from './cf-env';
import {
  loadExportArtifactBlob,
  saveExportArtifactBlob,
  type AppDatabase,
} from './db';
import {
  buildXlsxRows,
  formatCampaignReportCsv,
  formatCsvExport,
  formatTxtExport,
} from '@/lib/domain/exports';
import type {
  Campaign,
  ExportFormat,
  PhoneVerificationStatus,
} from '@/lib/domain/types';

function getExportsDir(): string {
  const dir = path.resolve(process.cwd(), './data/exports');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

/**
 * Safely resolves an export artifact path within ./data/exports/ preventing path traversal.
 */
export function resolveSafeExportFilePath(fileKey: string): string {
  const baseDir = getExportsDir();
  const safeName = path.basename(fileKey);
  const resolved = path.resolve(baseDir, safeName);
  if (!resolved.startsWith(baseDir + path.sep)) {
    throw new Error('Invalid export file path');
  }
  return resolved;
}

/**
 * Generates an Excel (.xlsx) buffer with strictly ONE worksheet ("Verified Numbers")
 * and ONE column ("Phone Number") containing only telegram_confirmed numbers.
 */
export async function generateConfirmedXlsxBuffer(
  records: Array<{ phone_e164: string; status: PhoneVerificationStatus }>
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Telegram Opt-in Number Manager';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('Verified Numbers');
  sheet.columns = [
    { header: 'Phone Number', key: 'Phone Number', width: 22 },
  ];

  const rows = buildXlsxRows(records);
  for (const r of rows) {
    sheet.addRow(r);
  }

  sheet.getRow(1).font = { bold: true };

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

/**
 * Generates and stores export file payload across R2 (Cloudflare), D1/SQLite fallback,
 * or local filesystem (Node.js).
 */
export async function buildAndSaveExportArtifact(params: {
  db: AppDatabase;
  exportId: string;
  format: ExportFormat;
  confirmedRecords: Array<{ phone_e164: string; status: PhoneVerificationStatus }>;
  campaigns: Campaign[];
}): Promise<{
  fileKey: string;
  recordCount: number;
  contentType: string;
  extension: string;
}> {
  let buffer: Buffer;
  let recordCount = 0;
  let contentType = 'text/plain; charset=utf-8';
  let extension = 'txt';

  if (params.format === 'xlsx') {
    buffer = await generateConfirmedXlsxBuffer(params.confirmedRecords);
    recordCount = params.confirmedRecords.length;
    contentType =
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    extension = 'xlsx';
  } else if (params.format === 'csv') {
    const csv = formatCsvExport(params.confirmedRecords);
    buffer = Buffer.from(csv, 'utf8');
    recordCount = params.confirmedRecords.length;
    contentType = 'text/csv; charset=utf-8';
    extension = 'csv';
  } else if (params.format === 'csv_report') {
    const csvReport = formatCampaignReportCsv(params.campaigns);
    buffer = Buffer.from(csvReport, 'utf8');
    recordCount = params.campaigns.length;
    contentType = 'text/csv; charset=utf-8';
    extension = 'csv';
  } else {
    const txt = formatTxtExport(params.confirmedRecords);
    buffer = Buffer.from(txt, 'utf8');
    recordCount = params.confirmedRecords.length;
    contentType = 'text/plain; charset=utf-8';
    extension = 'txt';
  }

  const fileKey = `export_${params.exportId}.${extension}`;
  const cfEnv = await getRuntimeCloudflareEnv();

  if (cfEnv.EXPORTS_BUCKET) {
    await cfEnv.EXPORTS_BUCKET.put(fileKey, new Uint8Array(buffer));
    return { fileKey, recordCount, contentType, extension };
  }

  if (params.db.kind === 'd1') {
    await saveExportArtifactBlob(params.db, params.exportId, buffer);
    return { fileKey, recordCount, contentType, extension };
  }

  try {
    const fullPath = resolveSafeExportFilePath(fileKey);
    fs.writeFileSync(fullPath, buffer);
  } catch {
    await saveExportArtifactBlob(params.db, params.exportId, buffer);
  }

  return { fileKey, recordCount, contentType, extension };
}

export async function readSavedExportArtifact(params: {
  db: AppDatabase;
  exportId: string;
  fileKey: string;
}): Promise<Buffer | null> {
  const cfEnv = await getRuntimeCloudflareEnv();
  if (cfEnv.EXPORTS_BUCKET) {
    const obj = await cfEnv.EXPORTS_BUCKET.get(params.fileKey);
    if (obj) {
      return Buffer.from(await obj.arrayBuffer());
    }
  }

  if (params.db.kind === 'sqlite') {
    try {
      const filePath = resolveSafeExportFilePath(params.fileKey);
      if (fs.existsSync(filePath)) {
        return fs.readFileSync(filePath);
      }
    } catch {
      // fall through to DB blob fallback
    }
  }

  return loadExportArtifactBlob(params.db, params.exportId);
}

/**
 * Parses uploaded .xlsx or .csv file bytes and extracts raw phone strings.
 */
export async function extractPhoneColumnFromFile(
  fileName: string,
  fileBuffer: Buffer
): Promise<string[]> {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.csv') || lower.endsWith('.txt')) {
    const text = fileBuffer.toString('utf8').replace(/^\uFEFF/, '');
    const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length === 0) return [];

    const firstCells = parseCsvLine(lines[0]);
    const phoneColIdx = detectPhoneColumnIndex(firstCells);
    const startIdx = isLikelyHeaderRow(firstCells) ? 1 : 0;

    const extracted: string[] = [];
    for (let i = startIdx; i < lines.length; i += 1) {
      const cells = parseCsvLine(lines[i]);
      const val = cells[phoneColIdx] ?? cells[0];
      if (val && val.trim().length > 0) {
        extracted.push(val.trim());
      }
    }
    return extracted;
  }

  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(fileBuffer as unknown as ArrayBuffer);
  const sheet = workbook.worksheets[0];
  if (!sheet) return [];

  const extracted: string[] = [];
  let phoneColIdx = 1;
  let checkedFirstRow = false;

  sheet.eachRow((row, rowNumber) => {
    const values = row.values;
    const cells: string[] = [];
    if (Array.isArray(values)) {
      for (let i = 1; i < values.length; i += 1) {
        const cellVal = values[i];
        cells.push(formatExcelCellValue(cellVal));
      }
    }

    if (cells.every((c) => c.trim().length === 0)) return;

    if (!checkedFirstRow && rowNumber === 1) {
      checkedFirstRow = true;
      const idx = detectPhoneColumnIndex(cells);
      phoneColIdx = idx + 1;
      if (isLikelyHeaderRow(cells)) {
        return;
      }
    }

    const raw = cells[phoneColIdx - 1] ?? cells[0] ?? '';
    if (raw.trim().length > 0) {
      extracted.push(raw.trim());
    }
  });

  return extracted;
}

function formatExcelCellValue(val: unknown): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'string') return val;
  if (typeof val === 'number') return String(val);
  if (
    typeof val === 'object' &&
    'text' in val &&
    typeof (val as { text?: unknown }).text === 'string'
  ) {
    return (val as { text: string }).text;
  }
  return String(val);
}

function detectPhoneColumnIndex(cells: string[]): number {
  const keywords = [
    'phone',
    'mobile',
    'tel',
    'e164',
    'number',
    'شماره',
    'موبایل',
    'تلفن',
  ];
  for (let i = 0; i < cells.length; i += 1) {
    const c = cells[i].toLowerCase().trim();
    if (keywords.some((kw) => c.includes(kw))) {
      return i;
    }
  }
  return 0;
}

function isLikelyHeaderRow(cells: string[]): boolean {
  const joined = cells.join(' ').toLowerCase();
  return (
    /phone|mobile|tel|number|e164|شماره|موبایل|تلفن|نام/.test(joined) &&
    !/^\+?\d{7,}$/.test(cells[0]?.trim() ?? '')
  );
}

function parseCsvLine(line: string): string[] {
  const delimiter = line.includes(';') && !line.includes(',') ? ';' : ',';
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}
