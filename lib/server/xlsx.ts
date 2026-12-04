import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';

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
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) =>
      String.fromCodePoint(parseInt(hex, 16))
    );
}

function sanitizeSheetName(name: string): string {
  const cleaned = name.replace(/[\\/*?:[\]]/g, '').trim();
  return (cleaned || 'Sheet1').slice(0, 31);
}

/**
 * Generates a valid single-sheet, single-column OOXML (.xlsx) Buffer
 * purely in JS/Uint8Array so it works identically in Node.js and Cloudflare Workers.
 */
export function buildSingleColumnXlsxBuffer(
  sheetName: string,
  header: string,
  values: string[]
): Buffer {
  const safeSheetName = escapeXml(sanitizeSheetName(sheetName));

  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`;

  const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="${safeSheetName}" sheetId="1" r:id="rId1"/>
  </sheets>
</workbook>`;

  const workbookRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="2">
    <font><sz val="11"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><name val="Calibri"/></font>
  </fonts>
  <fills count="2">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
  </fills>
  <borders count="1">
    <border><left/><right/><top/><bottom/><diagonal/></border>
  </borders>
  <cellStyleXfs count="1">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
  </cellStyleXfs>
  <cellXfs count="2">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>
  </cellXfs>
</styleSheet>`;

  const rowChunks: string[] = [
    `<row r="1"><c r="A1" t="inlineStr" s="1"><is><t>${escapeXml(header)}</t></is></c></row>`,
  ];

  for (let i = 0; i < values.length; i += 1) {
    const rowIdx = i + 2;
    const cellVal = escapeXml(String(values[i] ?? ''));
    rowChunks.push(
      `<row r="${rowIdx}"><c r="A${rowIdx}" t="inlineStr"><is><t>${cellVal}</t></is></c></row>`
    );
  }

  const sheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <cols>
    <col min="1" max="1" width="22" customWidth="1"/>
  </cols>
  <sheetData>
    ${rowChunks.join('')}
  </sheetData>
</worksheet>`;

  const zipped = zipSync(
    {
      '[Content_Types].xml': strToU8(contentTypes),
      '_rels/.rels': strToU8(rootRels),
      'xl/workbook.xml': strToU8(workbookXml),
      'xl/_rels/workbook.xml.rels': strToU8(workbookRels),
      'xl/styles.xml': strToU8(stylesXml),
      'xl/worksheets/sheet1.xml': strToU8(sheetXml),
    },
    { level: 6 }
  );

  return Buffer.from(zipped);
}

function columnRefToIndex(ref: string): number {
  const lettersMatch = ref.match(/^([A-Za-z]+)/);
  if (!lettersMatch) return -1;
  const letters = lettersMatch[1].toUpperCase();
  let col = 0;
  for (let i = 0; i < letters.length; i += 1) {
    col = col * 26 + (letters.charCodeAt(i) - 64);
  }
  return col - 1;
}

function extractTextRuns(xml: string): string {
  const parts: string[] = [];
  const tRegex = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g;
  let m: RegExpExecArray | null;
  while ((m = tRegex.exec(xml)) !== null) {
    parts.push(unescapeXml(m[1]));
  }
  return parts.join('');
}

function parseSharedStrings(xml: string): string[] {
  const strings: string[] = [];
  const siRegex = /<si(?:\s[^>]*)?>([\s\S]*?)<\/si>/g;
  let m: RegExpExecArray | null;
  while ((m = siRegex.exec(xml)) !== null) {
    strings.push(extractTextRuns(m[1]));
  }
  return strings;
}

function resolveFirstWorksheetKey(
  files: Record<string, Uint8Array>
): string | null {
  const keys = Object.keys(files);
  const workbookBytes = files['xl/workbook.xml'];
  const relsBytes = files['xl/_rels/workbook.xml.rels'];

  if (workbookBytes && relsBytes) {
    const workbookXml = strFromU8(workbookBytes);
    const relsXml = strFromU8(relsBytes);
    const sheetMatch = workbookXml.match(/<sheet\b[^>]*r:id="([^"]+)"/);
    if (sheetMatch) {
      const rid = sheetMatch[1];
      const relRegex = /<Relationship\b([^>]+)\/?>/g;
      let relMatch: RegExpExecArray | null;
      while ((relMatch = relRegex.exec(relsXml)) !== null) {
        const attrs = relMatch[1];
        const idMatch = attrs.match(/Id="([^"]+)"/);
        const targetMatch = attrs.match(/Target="([^"]+)"/);
        if (idMatch?.[1] === rid && targetMatch?.[1]) {
          const rawTarget = targetMatch[1].replace(/^\/+/, '');
          const normalized = rawTarget.startsWith('xl/')
            ? rawTarget
            : `xl/${rawTarget}`;
          if (files[normalized]) {
            return normalized;
          }
        }
      }
    }
  }

  if (files['xl/worksheets/sheet1.xml']) {
    return 'xl/worksheets/sheet1.xml';
  }

  const fallback = keys
    .filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(k))
    .sort()[0];
  return fallback ?? null;
}

function getAttr(attrString: string, name: string): string | null {
  const match = attrString.match(new RegExp(`\\b${name}="([^"]*)"`));
  return match ? match[1] : null;
}

/**
 * Parses the first worksheet of an .xlsx file into a 2D array of string cell values.
 * Pure JS/Uint8Array implementation compatible with Cloudflare Workers and Node.js.
 */
export function parseFirstWorksheetRowsFromXlsx(
  fileBytes: Uint8Array
): string[][] {
  const files = unzipSync(fileBytes);
  const sheetKey = resolveFirstWorksheetKey(files);
  if (!sheetKey || !files[sheetKey]) {
    return [];
  }

  const sharedStrings = files['xl/sharedStrings.xml']
    ? parseSharedStrings(strFromU8(files['xl/sharedStrings.xml']))
    : [];

  const sheetXml = strFromU8(files[sheetKey]);
  const rows: string[][] = [];
  const rowRegex = /<row\b[^>]*>([\s\S]*?)<\/row>/g;
  const cellRegex = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;

  let rowMatch: RegExpExecArray | null;
  while ((rowMatch = rowRegex.exec(sheetXml)) !== null) {
    const rowBody = rowMatch[1];
    const rowCells: string[] = [];
    let sequentialCol = 0;

    cellRegex.lastIndex = 0;
    let cellMatch: RegExpExecArray | null;
    while ((cellMatch = cellRegex.exec(rowBody)) !== null) {
      const attrs = cellMatch[1] ?? '';
      const inner = cellMatch[2] ?? '';
      const ref = getAttr(attrs, 'r');
      const colIdx = ref ? columnRefToIndex(ref) : sequentialCol;
      if (colIdx < 0) continue;
      sequentialCol = colIdx + 1;

      const cellType = getAttr(attrs, 't') ?? '';
      let val = '';

      if (cellType === 'inlineStr') {
        const isMatch = inner.match(/<is\b[^>]*>([\s\S]*?)<\/is>/);
        val = extractTextRuns(isMatch ? isMatch[1] : inner);
      } else {
        const vMatch = inner.match(/<v\b[^>]*>([\s\S]*?)<\/v>/);
        const rawV = vMatch ? unescapeXml(vMatch[1]) : '';
        if (cellType === 's') {
          const idx = Number(rawV);
          val = Number.isInteger(idx) && sharedStrings[idx] !== undefined
            ? sharedStrings[idx]
            : '';
        } else {
          val = rawV;
        }
      }

      while (rowCells.length <= colIdx) {
        rowCells.push('');
      }
      rowCells[colIdx] = val;
    }

    if (rowCells.some((c) => c.trim().length > 0)) {
      rows.push(rowCells);
    }
  }

  return rows;
}
