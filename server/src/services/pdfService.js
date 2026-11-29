import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import PDFDocument from 'pdfkit';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const SERVER_ROOT = path.resolve(__dirname, '..', '..');
const FONT_REGULAR_PATH = path.join(SERVER_ROOT, 'assets', 'fonts', 'NotoSans-Regular.ttf');
const LOGO_PATH = path.join(SERVER_ROOT, 'assets', 'brand', 'biovault-logo.jpeg');

const BRAND_COLORS = {
  ink: '#1F1426',
  plum: '#513758',
  accent: '#5A3798',
  olive: '#768340',
  muted: '#5D4E66',
  border: '#D8CEE0',
  headerBg: '#F4EFF8',
  zebraBg: '#FAF7FC',
  noticeBg: '#F7F4FA',
  warning: '#B33252',
};

const IMPORTANT_NOTICE_TEXT =
  'This document is an estimated quotation generated from the submitted enquiry. All prices and service requirements are subject to BIOVAULT review and confirmation. Submission does not constitute an accepted order, invoice, tax invoice or proof of payment.';

function formatInr(amount) {
  const num = Number(amount);
  if (!Number.isFinite(num)) return '₹0.00';
  return `₹${num.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatDate(dateInput) {
  if (!dateInput) return '—';
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    timeZone: 'Asia/Kolkata',
  });
}

/**
 * Normalize booking services into a consistent snapshot list without ever
 * querying live catalogue prices for historical quotations.
 */
function normalizeQuotationRows(booking) {
  if (Array.isArray(booking.services) && booking.services.length > 0) {
    return booking.services.map((item) => {
      const qty = Number(item.quantity) || 1;
      const hasSnapshotPrice =
        item.priceStatus !== 'quote_only' &&
        typeof item.unitPriceSnapshot === 'number' &&
        Number.isFinite(item.unitPriceSnapshot);

      const unitPrice = hasSnapshotPrice ? item.unitPriceSnapshot : null;
      const lineAmount = hasSnapshotPrice
        ? typeof item.lineTotal === 'number' && Number.isFinite(item.lineTotal)
          ? item.lineTotal
          : unitPrice * qty
        : null;

      return {
        serviceName: item.serviceNameSnapshot || item.serviceSlug || 'Laboratory Service',
        quantity: qty,
        priceStatus: hasSnapshotPrice ? item.priceStatus : 'quote_only',
        unitPrice,
        lineAmount,
      };
    });
  }

  // Legacy single-service booking fallback
  const qty = Number(booking.quantity) || 1;
  const hasLegacyPrice =
    booking.priceStatus !== 'quote_only' &&
    typeof booking.unitPriceSnapshot === 'number' &&
    Number.isFinite(booking.unitPriceSnapshot) &&
    booking.unitPriceSnapshot > 0;

  return [
    {
      serviceName: booking.serviceNameSnapshot || booking.serviceSlug || 'Laboratory Service',
      quantity: qty,
      priceStatus: hasLegacyPrice ? booking.priceStatus || 'confirmed' : 'quote_only',
      unitPrice: hasLegacyPrice ? booking.unitPriceSnapshot : null,
      lineAmount: hasLegacyPrice ? booking.unitPriceSnapshot * qty : null,
    },
  ];
}

/**
 * Generate a Buffer containing the BIOVAULT Booking Enquiry & Estimated Quotation PDF.
 * Never embeds raw receipt tokens or tokenized receipt URLs.
 */
export async function generateQuotationPdfBuffer(booking) {
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({
        size: 'A4',
        margin: 44,
        info: {
          Title: `BIOVAULT Quotation - ${booking.bookingId || ''}`,
          Author: 'BIOVAULT',
          Subject: 'Booking Enquiry & Estimated Quotation',
        },
      });

      const chunks = [];
      doc.on('data', (chunk) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', (err) => reject(err));

      const hasNotoFont = fs.existsSync(FONT_REGULAR_PATH);
      if (hasNotoFont) {
        doc.registerFont('NotoSans', FONT_REGULAR_PATH);
        doc.font('NotoSans');
      }

      const pageWidth = doc.page.width;
      const pageHeight = doc.page.height;
      const margin = 44;
      const contentWidth = pageWidth - margin * 2;
      const bottomLimit = pageHeight - 68;

      const rows = normalizeQuotationRows(booking);
      const pricedRows = rows.filter((r) => r.priceStatus !== 'quote_only' && r.unitPrice !== null);
      const hasQuoteOnly = rows.some((r) => r.priceStatus === 'quote_only' || r.unitPrice === null);
      const allQuoteOnly = pricedRows.length === 0;
      const calculatedSubtotal = pricedRows.reduce((sum, r) => sum + r.lineAmount, 0);

      // ── A. Header ──────────────────────────────────────────────────────────
      let headerTop = margin;
      const hasLogo = fs.existsSync(LOGO_PATH);
      if (hasLogo) {
        try {
          doc.image(LOGO_PATH, margin, headerTop, { fit: [48, 48] });
        } catch {
          // Graceful fallback if image cannot be decoded
        }
      }

      const brandX = hasLogo ? margin + 60 : margin;
      doc
        .fillColor(BRAND_COLORS.plum)
        .fontSize(18)
        .text('BIOVAULT', brandX, headerTop + 2, { width: 220 });

      doc
        .fillColor(BRAND_COLORS.muted)
        .fontSize(9)
        .text('Microbial Culture Collection & Laboratory Services', brandX, headerTop + 24, {
          width: 260,
        });

      // Right-aligned document meta
      const metaX = margin + contentWidth - 220;
      doc
        .fillColor(BRAND_COLORS.ink)
        .fontSize(12)
        .text('Booking Enquiry & Estimated Quotation', metaX, headerTop, {
          width: 220,
          align: 'right',
        });

      doc
        .fillColor(BRAND_COLORS.muted)
        .fontSize(8.5)
        .text(`Reference: ${booking.bookingId || '—'}`, metaX, headerTop + 19, {
          width: 220,
          align: 'right',
        })
        .text(`Date: ${formatDate(booking.createdAt)}`, metaX, headerTop + 31, {
          width: 220,
          align: 'right',
        })
        .fillColor(BRAND_COLORS.olive)
        .text('Status: Pending BIOVAULT Review', metaX, headerTop + 43, {
          width: 220,
          align: 'right',
        });

      let y = headerTop + 66;
      doc
        .moveTo(margin, y)
        .lineTo(margin + contentWidth, y)
        .strokeColor(BRAND_COLORS.border)
        .lineWidth(1)
        .stroke();
      y += 14;

      // ── B. Customer Details ────────────────────────────────────────────────
      doc
        .fillColor(BRAND_COLORS.plum)
        .fontSize(10.5)
        .text('Customer & Sample Details', margin, y);
      y += 16;

      const customerPairs = [
        ['Customer Name', booking.customerName || '—'],
        ['Email', booking.email || '—'],
        ['Phone', booking.phone || '—'],
        booking.organisation ? ['Institution / Organisation', booking.organisation] : null,
        booking.location ? ['Location', booking.location] : null,
        ['Sample Type', booking.sampleType || '—'],
        booking.preferredDate ? ['Preferred Date (Requested)', formatDate(booking.preferredDate)] : null,
      ].filter(Boolean);

      const col1X = margin;
      const col2X = margin + contentWidth / 2 + 8;
      const colW = contentWidth / 2 - 12;

      for (let i = 0; i < customerPairs.length; i += 2) {
        const left = customerPairs[i];
        const right = customerPairs[i + 1];

        const leftText = `${left[0]}: ${left[1]}`;
        const rightText = right ? `${right[0]}: ${right[1]}` : '';

        doc.fontSize(8.8);
        const hLeft = doc.heightOfString(leftText, { width: colW });
        const hRight = right ? doc.heightOfString(rightText, { width: colW }) : 0;
        const rowH = Math.max(hLeft, hRight) + 4;

        doc.fillColor(BRAND_COLORS.ink).text(leftText, col1X, y, { width: colW });
        if (right) {
          doc.fillColor(BRAND_COLORS.ink).text(rightText, col2X, y, { width: colW });
        }
        y += rowH;
      }

      if (booking.sampleDescription) {
        doc.fontSize(8.5);
        const descText = `Sample Description: ${booking.sampleDescription}`;
        const descH = doc.heightOfString(descText, { width: contentWidth });
        doc.fillColor(BRAND_COLORS.muted).text(descText, margin, y + 2, { width: contentWidth });
        y += descH + 6;
      }

      if (booking.additionalRequirements) {
        doc.fontSize(8.5);
        const reqText = `Additional Requirements: ${booking.additionalRequirements}`;
        const reqH = doc.heightOfString(reqText, { width: contentWidth });
        doc.fillColor(BRAND_COLORS.muted).text(reqText, margin, y + 2, { width: contentWidth });
        y += reqH + 6;
      }

      y += 10;

      // ── C. Selected Services Table ─────────────────────────────────────────
      doc
        .fillColor(BRAND_COLORS.plum)
        .fontSize(10.5)
        .text('Selected Services & Estimated Quotation', margin, y);
      y += 16;

      // Column layout summing to contentWidth (~507pt)
      const cols = {
        no: { x: margin, w: 30, align: 'center' },
        service: { x: margin + 30, w: contentWidth - 30 - 52 - 110 - 110, align: 'left' },
        qty: { x: margin + contentWidth - 52 - 110 - 110, w: 52, align: 'center' },
        unit: { x: margin + contentWidth - 110 - 110, w: 110, align: 'right' },
        amount: { x: margin + contentWidth - 110, w: 110, align: 'right' },
      };

      const drawTableHeader = (startY) => {
        const headerH = 24;
        doc
          .rect(margin, startY, contentWidth, headerH)
          .fill(BRAND_COLORS.headerBg);
        doc
          .rect(margin, startY, contentWidth, headerH)
          .strokeColor(BRAND_COLORS.border)
          .lineWidth(0.7)
          .stroke();

        doc.fillColor(BRAND_COLORS.plum).fontSize(8.2);
        doc.text('No.', cols.no.x + 4, startY + 7, { width: cols.no.w - 8, align: 'center' });
        doc.text('Service', cols.service.x + 6, startY + 7, { width: cols.service.w - 12, align: 'left' });
        doc.text('Quantity', cols.qty.x + 4, startY + 7, { width: cols.qty.w - 8, align: 'center' });
        doc.text('Estimated Unit Price', cols.unit.x + 4, startY + 7, { width: cols.unit.w - 10, align: 'right' });
        doc.text('Estimated Amount', cols.amount.x + 4, startY + 7, { width: cols.amount.w - 10, align: 'right' });

        return startY + headerH;
      };

      y = drawTableHeader(y);

      rows.forEach((row, index) => {
        doc.fontSize(8.8);
        const serviceTextHeight = doc.heightOfString(row.serviceName, {
          width: cols.service.w - 12,
        });
        const rowH = Math.max(24, serviceTextHeight + 12);

        if (y + rowH > bottomLimit) {
          doc.addPage();
          y = margin;
          y = drawTableHeader(y);
        }

        if (index % 2 === 1) {
          doc.rect(margin, y, contentWidth, rowH).fill(BRAND_COLORS.zebraBg);
        }

        doc
          .rect(margin, y, contentWidth, rowH)
          .strokeColor(BRAND_COLORS.border)
          .lineWidth(0.5)
          .stroke();

        const unitText =
          row.priceStatus === 'quote_only' || row.unitPrice === null
            ? 'Price on Request'
            : formatInr(row.unitPrice);
        const amountText =
          row.priceStatus === 'quote_only' || row.lineAmount === null
            ? 'Price on Request'
            : formatInr(row.lineAmount);

        const textY = y + 6;
        doc.fillColor(BRAND_COLORS.ink).fontSize(8.8);
        doc.text(String(index + 1), cols.no.x + 4, textY, { width: cols.no.w - 8, align: 'center' });
        doc.text(row.serviceName, cols.service.x + 6, textY, { width: cols.service.w - 12, align: 'left' });
        doc.text(String(row.quantity), cols.qty.x + 4, textY, { width: cols.qty.w - 8, align: 'center' });

        doc.fillColor(row.priceStatus === 'quote_only' ? BRAND_COLORS.muted : BRAND_COLORS.ink);
        doc.text(unitText, cols.unit.x + 4, textY, { width: cols.unit.w - 10, align: 'right' });
        doc.text(amountText, cols.amount.x + 4, textY, { width: cols.amount.w - 10, align: 'right' });

        y += rowH;
      });

      y += 12;

      // ── D. Quotation Summary ───────────────────────────────────────────────
      const summaryHeightNeeded = allQuoteOnly ? 58 : hasQuoteOnly ? 86 : 68;
      if (y + summaryHeightNeeded > bottomLimit) {
        doc.addPage();
        y = margin;
      }

      const summaryBoxW = 290;
      const summaryBoxX = margin + contentWidth - summaryBoxW;
      const summaryBoxH = allQuoteOnly ? 44 : hasQuoteOnly ? 74 : 56;

      doc
        .rect(summaryBoxX, y, summaryBoxW, summaryBoxH)
        .fill(BRAND_COLORS.headerBg)
        .strokeColor(BRAND_COLORS.border)
        .lineWidth(0.8)
        .stroke();

      if (allQuoteOnly) {
        doc
          .fillColor(BRAND_COLORS.plum)
          .fontSize(9)
          .text('Currency: INR', summaryBoxX + 12, y + 8, { width: summaryBoxW - 24 });
        doc
          .fillColor(BRAND_COLORS.ink)
          .fontSize(9.5)
          .text(
            'Final quotation amount: Pending BIOVAULT confirmation',
            summaryBoxX + 12,
            y + 23,
            { width: summaryBoxW - 24 },
          );
      } else {
        const subLabel = hasQuoteOnly ? 'Estimated Subtotal (Priced Services)' : 'Estimated Subtotal';
        const totLabel = hasQuoteOnly ? 'Estimated Total (Priced Services)' : 'Estimated Total';

        doc.fillColor(BRAND_COLORS.muted).fontSize(8.8);
        doc.text(`${subLabel} (INR)`, summaryBoxX + 12, y + 10, { width: 170 });
        doc.fillColor(BRAND_COLORS.ink).text(formatInr(calculatedSubtotal), summaryBoxX + 182, y + 10, {
          width: summaryBoxW - 194,
          align: 'right',
        });

        doc.fillColor(BRAND_COLORS.plum).fontSize(10);
        doc.text(`${totLabel} (INR)`, summaryBoxX + 12, y + 29, { width: 170 });
        doc.text(formatInr(calculatedSubtotal), summaryBoxX + 182, y + 29, {
          width: summaryBoxW - 194,
          align: 'right',
        });

        if (hasQuoteOnly) {
          doc
            .fillColor(BRAND_COLORS.warning)
            .fontSize(7.8)
            .text(
              'Note: "Price on Request" services are excluded and pending BIOVAULT confirmation.',
              summaryBoxX + 12,
              y + 49,
              { width: summaryBoxW - 24 },
            );
        }
      }

      y += summaryBoxH + 16;

      // ── E. Important Notice ────────────────────────────────────────────────
      doc.fontSize(8.3);
      const noticeTextH = doc.heightOfString(IMPORTANT_NOTICE_TEXT, { width: contentWidth - 24 });
      const noticeBoxH = noticeTextH + 26;

      if (y + noticeBoxH > bottomLimit) {
        doc.addPage();
        y = margin;
      }

      doc
        .rect(margin, y, contentWidth, noticeBoxH)
        .fill(BRAND_COLORS.noticeBg)
        .strokeColor(BRAND_COLORS.border)
        .lineWidth(0.7)
        .stroke();

      doc
        .fillColor(BRAND_COLORS.plum)
        .fontSize(8.5)
        .text('Important Notice', margin + 12, y + 8, { width: contentWidth - 24 });

      doc
        .fillColor(BRAND_COLORS.muted)
        .fontSize(8.2)
        .text(IMPORTANT_NOTICE_TEXT, margin + 12, y + 21, { width: contentWidth - 24 });

      y += noticeBoxH + 16;

      // ── F. Contact Footer ──────────────────────────────────────────────────
      if (y + 32 > pageHeight - 36) {
        doc.addPage();
        y = margin;
      }

      doc
        .moveTo(margin, y)
        .lineTo(margin + contentWidth, y)
        .strokeColor(BRAND_COLORS.border)
        .lineWidth(0.7)
        .stroke();

      doc
        .fillColor(BRAND_COLORS.muted)
        .fontSize(8.3)
        .text(
          'BIOVAULT Official Contact  |  Email: biovault26@gmail.com  |  WhatsApp: +919180251502',
          margin,
          y + 8,
          { width: contentWidth, align: 'center' },
        );

      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}
