import ExcelJS from 'exceljs';

export const MAX_EXPORT_ROWS = 10000;
const EXPORT_TIMEZONE = 'Asia/Kolkata';

/**
 * Format a date/timestamp in Asia/Kolkata (IST) for export cells.
 */
export function formatIstDateTime(dateInput) {
  if (!dateInput) return '';
  const date = new Date(dateInput);
  if (Number.isNaN(date.getTime())) return '';

  const formatted = new Intl.DateTimeFormat('en-IN', {
    timeZone: EXPORT_TIMEZONE,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date);

  return `${formatted} IST`;
}

/**
 * Format a date-only field (e.g. preferredDate) in Asia/Kolkata (IST).
 */
export function formatIstDateOnly(dateInput) {
  if (!dateInput) return '';
  const date = new Date(dateInput);
  if (Number.isNaN(date.getTime())) return '';

  return new Intl.DateTimeFormat('en-IN', {
    timeZone: EXPORT_TIMEZONE,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

/**
 * Return YYYY-MM-DD in Asia/Kolkata for export filenames.
 */
export function getIstFilenameDate(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: EXPORT_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);

  const map = {};
  for (const part of parts) {
    if (part.type !== 'literal') map[part.type] = part.value;
  }
  return `${map.year}-${map.month}-${map.day}`;
}

/**
 * Neutralize spreadsheet formula injection (CSV & Excel).
 * Prefixes any string starting with =, +, -, @, tab, or carriage return
 * (including optional leading whitespace before =, +, -, @) with a single quote.
 */
export function neutralizeFormulaInjection(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : '';
  }
  if (typeof value === 'boolean') {
    return value ? 'Yes' : 'No';
  }

  const str = String(value);
  if (/^[=+\-@\t\r]/.test(str) || /^\s+[=+\-@]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

/**
 * Escape a single cell according to RFC 4180 after formula-injection neutralization.
 */
function escapeCsvCell(value) {
  const safe = neutralizeFormulaInjection(value);
  const str = String(safe);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Generate an RFC 4180-compliant UTF-8 CSV Buffer with BOM (\uFEFF) for Excel compatibility.
 */
export function generateCsvBuffer(columns, rows) {
  const headerLine = columns.map((col) => escapeCsvCell(col.header)).join(',');
  const dataLines = rows.map((row) =>
    columns.map((col) => escapeCsvCell(row[col.key])).join(','),
  );

  const csvText = [headerLine, ...dataLines].join('\r\n');
  return Buffer.from(`\uFEFF${csvText}`, 'utf8');
}

/**
 * Generate a styled Excel (.xlsx) Buffer using ExcelJS with BIOVAULT branding.
 */
export async function generateExcelBuffer({ sheetName = 'Export', columns, rows }) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'BIOVAULT Admin Portal';
  workbook.created = new Date();

  const worksheet = workbook.addWorksheet(sheetName, {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  // Compute column widths from header + data
  worksheet.columns = columns.map((col) => {
    const headerLen = String(col.header || '').length;
    let maxDataLen = 0;
    for (let i = 0; i < Math.min(rows.length, 200); i += 1) {
      const val = rows[i]?.[col.key];
      if (val !== null && val !== undefined) {
        const firstLine = String(val).split(/\r?\n/)[0];
        if (firstLine.length > maxDataLen) {
          maxDataLen = firstLine.length;
        }
      }
    }
    const minW = col.minWidth || 12;
    const maxW = col.maxWidth || 44;
    const width = Math.min(maxW, Math.max(minW, headerLen + 4, maxDataLen + 3));
    return {
      header: col.header,
      key: col.key,
      width,
    };
  });

  // Style header row
  const headerRow = worksheet.getRow(1);
  headerRow.height = 28;
  headerRow.eachCell((cell) => {
    cell.font = {
      name: 'Calibri',
      size: 11,
      bold: true,
      color: { argb: 'FFF5F2F8' },
    };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF120B18' },
    };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF352440' } },
      left: { style: 'thin', color: { argb: 'FF352440' } },
      bottom: { style: 'medium', color: { argb: 'FF5A3798' } },
      right: { style: 'thin', color: { argb: 'FF352440' } },
    };
    cell.alignment = {
      vertical: 'middle',
      horizontal: 'left',
      wrapText: true,
    };
  });

  // Add data rows with formula-injection protection & subtle alternating styling
  rows.forEach((row, index) => {
    const sanitizedRow = {};
    for (const col of columns) {
      sanitizedRow[col.key] = neutralizeFormulaInjection(row[col.key]);
    }
    const addedRow = worksheet.addRow(sanitizedRow);
    const isEven = index % 2 === 1;

    addedRow.eachCell({ includeEmpty: true }, (cell, colNumber) => {
      const colDef = columns[colNumber - 1];
      cell.font = {
        name: 'Calibri',
        size: 10,
        color: { argb: 'FF1F1629' },
      };
      if (isEven) {
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FFF7F4FA' },
        };
      }
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFE6DFEE' } },
        left: { style: 'thin', color: { argb: 'FFE6DFEE' } },
        bottom: { style: 'thin', color: { argb: 'FFE6DFEE' } },
        right: { style: 'thin', color: { argb: 'FFE6DFEE' } },
      };
      cell.alignment = {
        vertical: 'top',
        horizontal: colDef?.isNumber ? 'right' : 'left',
        wrapText: Boolean(colDef?.wrapText),
      };
      if (colDef?.numFmt && typeof cell.value === 'number') {
        cell.numFmt = colDef.numFmt;
      }
    });
  });

  // Enable auto-filter on header row
  if (columns.length > 0) {
    worksheet.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: 1, column: columns.length },
    };
  }

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

/**
 * Parse and validate requested export format ('csv' | 'xlsx').
 */
export function parseExportFormat(rawFormat) {
  const format = String(rawFormat || 'csv').trim().toLowerCase();
  if (format !== 'csv' && format !== 'xlsx') {
    return null;
  }
  return format;
}

/**
 * Generate the export file buffer first, record the audit event on success,
 * and send the file download response with strict no-store headers.
 */
export async function deliverExport({
  request,
  response,
  format,
  filenamePrefix,
  sheetName,
  columns,
  rows,
  auditAction,
  auditResourceType,
  recordAuditEvent,
}) {
  const fileBuffer =
    format === 'xlsx'
      ? await generateExcelBuffer({ sheetName, columns, rows })
      : generateCsvBuffer(columns, rows);

  // Record audit event ONLY after successful file generation (metadata has no customer PII)
  await recordAuditEvent({
    request,
    action: auditAction,
    resourceType: auditResourceType,
    resourceId: null,
    summary: `Exported ${rows.length} ${auditResourceType} record(s) as ${format.toUpperCase()}`,
    metadata: {
      format,
      rowCount: rows.length,
    },
  });

  const dateStamp = getIstFilenameDate();
  const filename = `${filenamePrefix}-${dateStamp}.${format}`;
  const contentType =
    format === 'xlsx'
      ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      : 'text/csv; charset=utf-8';

  response.setHeader('Content-Type', contentType);
  response.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('X-Export-Row-Count', String(rows.length));

  return response.status(200).send(fileBuffer);
}
