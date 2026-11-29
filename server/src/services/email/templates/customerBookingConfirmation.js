import {
  escapeHtml,
  formatDate,
  formatInr,
  normalizeServiceRows,
} from './emailTemplateUtils.js';

const TAGLINE = 'Microbial Culture Banking, Preservation & Research Solutions';

/**
 * Builds the customer booking confirmation email ({ subject, html, text }).
 * Uses saved booking snapshots only and never includes receipt tokens, private URLs,
 * database IDs, or internal notification metadata.
 */
export function buildCustomerBookingConfirmationEmail(booking = {}) {
  const bookingRef = String(booking.bookingId || 'PENDING').trim();
  const customerName = String(booking.customerName || 'Valued Customer').trim();
  const bookingDate = formatDate(booking.createdAt || new Date());
  const sampleType = typeof booking.sampleType === 'string' ? booking.sampleType.trim() : '';
  const sampleDescription =
    typeof booking.sampleDescription === 'string' ? booking.sampleDescription.trim() : '';

  const rows = normalizeServiceRows(booking);
  const pricedRows = rows.filter((r) => r.priceStatus !== 'quote_only' && r.unitPrice !== null);
  const hasQuoteOnly = rows.some((r) => r.priceStatus === 'quote_only' || r.unitPrice === null);
  const allQuoteOnly = pricedRows.length === 0;
  const subtotal = pricedRows.reduce((sum, r) => sum + r.lineAmount, 0);

  const subject = `BIOVAULT Booking Enquiry Received (${bookingRef})`;

  // ── HTML Service Rows ─────────────────────────────────────────────────────
  const htmlServiceRows = rows
    .map((row, index) => {
      const unitLabel =
        row.priceStatus === 'quote_only' || row.unitPrice === null
          ? '<span style="color:#AE9ABB;font-style:italic;">Price on Request</span>'
          : escapeHtml(formatInr(row.unitPrice));
      const lineLabel =
        row.priceStatus === 'quote_only' || row.lineAmount === null
          ? '<span style="color:#AE9ABB;font-style:italic;">Price on Request</span>'
          : `<strong style="color:#F5F2F8;">${escapeHtml(formatInr(row.lineAmount))}</strong>`;
      const rowBg = index % 2 === 1 ? '#181020' : '#120B18';

      return `
        <tr>
          <td style="padding:12px 10px;border-bottom:1px solid #352440;background-color:${rowBg};color:#AE9ABB;font-size:13px;text-align:center;vertical-align:top;">${index + 1}</td>
          <td style="padding:12px 10px;border-bottom:1px solid #352440;background-color:${rowBg};color:#F5F2F8;font-size:13px;line-height:1.45;word-break:break-word;vertical-align:top;">${escapeHtml(row.serviceName)}</td>
          <td style="padding:12px 10px;border-bottom:1px solid #352440;background-color:${rowBg};color:#F5F2F8;font-size:13px;text-align:center;vertical-align:top;">${escapeHtml(row.quantity)}</td>
          <td style="padding:12px 10px;border-bottom:1px solid #352440;background-color:${rowBg};color:#E2D9EA;font-size:13px;text-align:right;white-space:nowrap;vertical-align:top;">${unitLabel}</td>
          <td style="padding:12px 10px;border-bottom:1px solid #352440;background-color:${rowBg};color:#F5F2F8;font-size:13px;text-align:right;white-space:nowrap;vertical-align:top;">${lineLabel}</td>
        </tr>`;
    })
    .join('');

  // ── HTML Quotation Summary ────────────────────────────────────────────────
  const htmlSummaryBlock = allQuoteOnly
    ? `
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:16px;background-color:#51375b;border:1px solid #AE9ABB;border-radius:10px;">
        <tr>
          <td style="padding:14px 16px;">
            <p style="margin:0 0 4px;font-size:11px;font-weight:700;letter-spacing:1.4px;text-transform:uppercase;color:#AE9ABB;">Quotation Summary (INR)</p>
            <p style="margin:0;font-size:14px;font-weight:700;color:#F5F2F8;">Final quotation amount: Pending BIOVAULT confirmation</p>
            <p style="margin:6px 0 0;font-size:12px;line-height:1.5;color:#E2D9EA;">All selected services are marked Price on Request. Our team will review your requirements and share a confirmed quotation.</p>
          </td>
        </tr>
      </table>`
    : `
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:16px;background-color:#51375b;border:1px solid #AE9ABB;border-radius:10px;">
        <tr>
          <td style="padding:14px 16px;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
              <tr>
                <td style="padding:3px 0;font-size:13px;color:#E2D9EA;">${hasQuoteOnly ? 'Estimated Subtotal (Priced Services, INR)' : 'Estimated Subtotal (INR)'}</td>
                <td style="padding:3px 0;font-size:13px;color:#F5F2F8;text-align:right;font-weight:600;white-space:nowrap;">${escapeHtml(formatInr(subtotal))}</td>
              </tr>
              <tr>
                <td style="padding:6px 0 2px;font-size:15px;color:#F5F2F8;font-weight:700;border-top:1px solid #755882;">${hasQuoteOnly ? 'Estimated Total (Priced Services, INR)' : 'Estimated Total (INR)'}</td>
                <td style="padding:6px 0 2px;font-size:16px;color:#F5F2F8;text-align:right;font-weight:700;border-top:1px solid #755882;white-space:nowrap;">${escapeHtml(formatInr(subtotal))}</td>
              </tr>
            </table>
            ${
              hasQuoteOnly
                ? '<p style="margin:8px 0 0;font-size:12px;line-height:1.5;color:#F5D0DA;">Note: Services marked "Price on Request" are excluded from the subtotal above and remain pending BIOVAULT confirmation.</p>'
                : ''
            }
          </td>
        </tr>
      </table>`;

  // ── HTML Sample Info (optional) ───────────────────────────────────────────
  const htmlSampleRows = [
    sampleType
      ? `<tr><td style="padding:6px 0;font-size:12px;color:#AE9ABB;width:150px;vertical-align:top;">Sample Type</td><td style="padding:6px 0;font-size:13px;color:#F5F2F8;font-weight:600;">${escapeHtml(sampleType)}</td></tr>`
      : '',
    sampleDescription
      ? `<tr><td style="padding:6px 0;font-size:12px;color:#AE9ABB;width:150px;vertical-align:top;">Sample Description</td><td style="padding:6px 0;font-size:13px;color:#E2D9EA;line-height:1.5;">${escapeHtml(sampleDescription)}</td></tr>`
      : '',
  ]
    .filter(Boolean)
    .join('');

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(subject)}</title>
  <style>
    @import url('https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@600;700&family=Manrope:wght@400;600;700&display=swap');
  </style>
</head>
<body style="margin:0;padding:0;background-color:#060409;color:#F5F2F8;font-family:'Manrope',Arial,Helvetica,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#060409;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:640px;background-color:#120B18;border:1px solid #3E2A4A;border-radius:14px;overflow:hidden;">
          <!-- Header -->
          <tr>
            <td style="background-color:#51375b;padding:26px 24px;border-bottom:1px solid #6E4F7A;">
              <p style="margin:0 0 6px;font-family:'Cormorant Garamond',Georgia,'Times New Roman',serif;font-size:28px;font-weight:700;letter-spacing:1.5px;color:#F5F2F8;line-height:1.1;">BIOVAULT</p>
              <p style="margin:0;font-size:12px;line-height:1.45;color:#E2D9EA;letter-spacing:0.3px;">${escapeHtml(TAGLINE)}</p>
            </td>
          </tr>

          <!-- Greeting -->
          <tr>
            <td style="padding:24px 24px 12px;">
              <span style="display:inline-block;background-color:#768340;color:#FFFFFF;font-size:11px;font-weight:700;letter-spacing:1.2px;text-transform:uppercase;padding:5px 12px;border-radius:999px;margin-bottom:14px;">Status: Pending BIOVAULT Review</span>
              <h1 style="margin:0 0 10px;font-family:'Cormorant Garamond',Georgia,'Times New Roman',serif;font-size:26px;font-weight:600;color:#F5F2F8;line-height:1.2;">Booking Enquiry Received</h1>
              <p style="margin:0 0 10px;font-size:14px;line-height:1.6;color:#F5F2F8;">Dear ${escapeHtml(customerName)},</p>
              <p style="margin:0;font-size:14px;line-height:1.6;color:#E2D9EA;">Thank you for submitting your laboratory service enquiry to BIOVAULT. Your booking enquiry has been successfully received and recorded for review by our team.</p>
            </td>
          </tr>

          <!-- Booking Metadata -->
          <tr>
            <td style="padding:12px 24px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#0B0710;border:1px solid #352440;border-radius:10px;">
                <tr>
                  <td style="padding:14px 16px;">
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                      <tr>
                        <td style="padding:5px 0;font-size:12px;color:#AE9ABB;width:150px;">Booking Reference</td>
                        <td style="padding:5px 0;font-size:13px;color:#F5F2F8;font-weight:700;">${escapeHtml(bookingRef)}</td>
                      </tr>
                      <tr>
                        <td style="padding:5px 0;font-size:12px;color:#AE9ABB;">Booking Date</td>
                        <td style="padding:5px 0;font-size:13px;color:#F5F2F8;">${escapeHtml(bookingDate)}</td>
                      </tr>
                      <tr>
                        <td style="padding:5px 0;font-size:12px;color:#AE9ABB;">Status</td>
                        <td style="padding:5px 0;font-size:13px;color:#F5F2F8;">Pending BIOVAULT Review</td>
                      </tr>
                      <tr>
                        <td style="padding:5px 0;font-size:12px;color:#AE9ABB;">Customer Name</td>
                        <td style="padding:5px 0;font-size:13px;color:#F5F2F8;">${escapeHtml(customerName)}</td>
                      </tr>
                      ${htmlSampleRows}
                    </table>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Selected Services -->
          <tr>
            <td style="padding:10px 24px 18px;">
              <p style="margin:0 0 10px;font-size:12px;font-weight:700;letter-spacing:1.4px;text-transform:uppercase;color:#AE9ABB;">Selected Services &amp; Estimated Quotation</p>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #352440;border-radius:10px;overflow:hidden;">
                <tr>
                  <th style="padding:10px;background-color:#51375b;color:#F5F2F8;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.8px;text-align:center;">No.</th>
                  <th style="padding:10px;background-color:#51375b;color:#F5F2F8;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.8px;text-align:left;">Service</th>
                  <th style="padding:10px;background-color:#51375b;color:#F5F2F8;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.8px;text-align:center;">Qty</th>
                  <th style="padding:10px;background-color:#51375b;color:#F5F2F8;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.8px;text-align:right;">Unit Price</th>
                  <th style="padding:10px;background-color:#51375b;color:#F5F2F8;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.8px;text-align:right;">Amount</th>
                </tr>
                ${htmlServiceRows}
              </table>
              ${htmlSummaryBlock}
            </td>
          </tr>

          <!-- Notice & Closing -->
          <tr>
            <td style="padding:0 24px 24px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#0B0710;border:1px solid #352440;border-radius:10px;">
                <tr>
                  <td style="padding:14px 16px;">
                    <p style="margin:0 0 8px;font-size:12px;line-height:1.55;color:#E2D9EA;">
                      <strong style="color:#AE9ABB;">Next Steps:</strong> BIOVAULT will review your enquiry, sample requirements, and service availability, and will contact you directly to confirm final details and pricing.
                    </p>
                    <p style="margin:0;font-size:11px;line-height:1.5;color:#AE9ABB;">
                      This email is an acknowledgement of your enquiry and an estimated quotation only. Submission does not constitute an accepted order, tax invoice, or proof of payment.
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Contact Footer -->
          <tr>
            <td style="background-color:#0B0710;padding:16px 24px;border-top:1px solid #352440;text-align:center;">
              <p style="margin:0 0 4px;font-size:12px;color:#F5F2F8;font-weight:600;">BIOVAULT Official Contact</p>
              <p style="margin:0;font-size:12px;color:#AE9ABB;line-height:1.6;">
                Email: <a href="mailto:biovault26@gmail.com" style="color:#F5F2F8;text-decoration:underline;">biovault26@gmail.com</a>
                &nbsp;|&nbsp;
                WhatsApp: <span style="color:#F5F2F8;">+919180251502</span>
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  // ── Plain Text Version ────────────────────────────────────────────────────
  const textServices = rows.map((row, idx) => {
    const unitText =
      row.priceStatus === 'quote_only' || row.unitPrice === null
        ? 'Price on Request'
        : formatInr(row.unitPrice);
    const lineText =
      row.priceStatus === 'quote_only' || row.lineAmount === null
        ? 'Price on Request'
        : formatInr(row.lineAmount);
    return `${idx + 1}. ${row.serviceName} | Qty: ${row.quantity} | Unit: ${unitText} | Amount: ${lineText}`;
  });

  const textSummary = allQuoteOnly
    ? [
        'Currency: INR',
        'Final quotation amount: Pending BIOVAULT confirmation',
      ]
    : [
        'Currency: INR',
        `${hasQuoteOnly ? 'Estimated Subtotal (Priced Services)' : 'Estimated Subtotal'}: ${formatInr(subtotal)}`,
        `${hasQuoteOnly ? 'Estimated Total (Priced Services)' : 'Estimated Total'}: ${formatInr(subtotal)}`,
        ...(hasQuoteOnly
          ? ['Note: Services marked "Price on Request" are excluded and pending BIOVAULT confirmation.']
          : []),
      ];

  const text = [
    'BIOVAULT',
    TAGLINE,
    '',
    'Booking Enquiry Received',
    `Dear ${customerName},`,
    '',
    'Thank you for submitting your laboratory service enquiry to BIOVAULT. Your request has been received for review.',
    '',
    `Booking Reference: ${bookingRef}`,
    `Booking Date: ${bookingDate}`,
    'Status: Pending BIOVAULT Review',
    `Customer Name: ${customerName}`,
    ...(sampleType ? [`Sample Type: ${sampleType}`] : []),
    ...(sampleDescription ? [`Sample Description: ${sampleDescription}`] : []),
    '',
    'Selected Services & Estimated Quotation:',
    ...textServices,
    '',
    ...textSummary,
    '',
    'BIOVAULT will review your enquiry and contact you directly to confirm final requirements and pricing.',
    'Note: This is an estimated quotation only and does not constitute an accepted order or invoice.',
    '',
    'Contact BIOVAULT:',
    'Email: biovault26@gmail.com',
    'WhatsApp: +919180251502',
  ].join('\n');

  return { subject, html, text };
}

export default buildCustomerBookingConfirmationEmail;
