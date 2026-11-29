import {
  escapeHtml,
  formatDate,
  formatInr,
  normalizeServiceRows,
} from './emailTemplateUtils.js';

/**
 * Builds the internal BIOVAULT booking notification email ({ subject, html, text }).
 * Uses saved booking snapshots only and never includes receipt tokens, private URLs,
 * database IDs, or secrets.
 */
export function buildAdminBookingNotificationEmail(booking = {}) {
  const bookingRef = String(booking.bookingId || 'PENDING').trim();
  const submissionDate = formatDate(booking.createdAt || new Date());
  const customerName = String(booking.customerName || '—').trim();
  const email = String(booking.email || '—').trim();
  const phone = String(booking.phone || '—').trim();
  const organisation = typeof booking.organisation === 'string' ? booking.organisation.trim() : '';
  const location = typeof booking.location === 'string' ? booking.location.trim() : '';
  const sampleType = typeof booking.sampleType === 'string' ? booking.sampleType.trim() : '—';
  const sampleDescription =
    typeof booking.sampleDescription === 'string' ? booking.sampleDescription.trim() : '';
  const additionalRequirements =
    typeof booking.additionalRequirements === 'string' ? booking.additionalRequirements.trim() : '';

  const rows = normalizeServiceRows(booking);
  const pricedRows = rows.filter((r) => r.priceStatus !== 'quote_only' && r.unitPrice !== null);
  const hasQuoteOnly = rows.some((r) => r.priceStatus === 'quote_only' || r.unitPrice === null);
  const allQuoteOnly = pricedRows.length === 0;
  const subtotal = pricedRows.reduce((sum, r) => sum + r.lineAmount, 0);

  const subject = `[BIOVAULT] New Booking Enquiry Received (${bookingRef})`;

  const detailRow = (label, valueHtml) => `
    <tr>
      <td style="padding:6px 0;font-size:12px;color:#AE9ABB;width:180px;vertical-align:top;">${escapeHtml(label)}</td>
      <td style="padding:6px 0;font-size:13px;color:#F5F2F8;line-height:1.45;word-break:break-word;">${valueHtml}</td>
    </tr>`;

  const customerRows = [
    detailRow('Full Name', `<strong>${escapeHtml(customerName)}</strong>`),
    detailRow('Email', `<a href="mailto:${escapeHtml(email)}" style="color:#F5F2F8;text-decoration:underline;">${escapeHtml(email)}</a>`),
    detailRow('Phone', escapeHtml(phone)),
    organisation ? detailRow('Institution / Organisation', escapeHtml(organisation)) : '',
    location ? detailRow('Location', escapeHtml(location)) : '',
  ]
    .filter(Boolean)
    .join('');

  const bookingInfoRows = [
    detailRow('Booking Reference', `<strong>${escapeHtml(bookingRef)}</strong>`),
    detailRow('Submission Date', escapeHtml(submissionDate)),
    detailRow('Sample Type', escapeHtml(sampleType)),
    sampleDescription ? detailRow('Sample Description', escapeHtml(sampleDescription)) : '',
    additionalRequirements
      ? detailRow('Additional Requirements', escapeHtml(additionalRequirements))
      : '',
  ]
    .filter(Boolean)
    .join('');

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
          <td style="padding:10px;border-bottom:1px solid #352440;background-color:${rowBg};color:#F5F2F8;font-size:13px;line-height:1.45;word-break:break-word;vertical-align:top;">${escapeHtml(row.serviceName)}</td>
          <td style="padding:10px;border-bottom:1px solid #352440;background-color:${rowBg};color:#F5F2F8;font-size:13px;text-align:center;vertical-align:top;">${escapeHtml(row.quantity)}</td>
          <td style="padding:10px;border-bottom:1px solid #352440;background-color:${rowBg};color:#E2D9EA;font-size:13px;text-align:right;white-space:nowrap;vertical-align:top;">${unitLabel}</td>
          <td style="padding:10px;border-bottom:1px solid #352440;background-color:${rowBg};color:#F5F2F8;font-size:13px;text-align:right;white-space:nowrap;vertical-align:top;">${lineLabel}</td>
        </tr>`;
    })
    .join('');

  const htmlSummaryBlock = allQuoteOnly
    ? `
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:14px;background-color:#51375b;border:1px solid #AE9ABB;border-radius:10px;">
        <tr>
          <td style="padding:14px 16px;">
            <p style="margin:0 0 4px;font-size:11px;font-weight:700;letter-spacing:1.2px;text-transform:uppercase;color:#AE9ABB;">Quotation Summary (INR)</p>
            <p style="margin:0;font-size:14px;font-weight:700;color:#F5F2F8;">Pending BIOVAULT confirmation</p>
            <p style="margin:5px 0 0;font-size:12px;color:#E2D9EA;">All requested services are Price on Request and require manual quotation.</p>
          </td>
        </tr>
      </table>`
    : `
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:14px;background-color:#51375b;border:1px solid #AE9ABB;border-radius:10px;">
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
                ? '<p style="margin:8px 0 0;font-size:12px;line-height:1.5;color:#F5D0DA;">Note: Services marked "Price on Request" are excluded from the subtotal and require BIOVAULT confirmation.</p>'
                : ''
            }
          </td>
        </tr>
      </table>`;

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background-color:#060409;color:#F5F2F8;font-family:Arial,Helvetica,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#060409;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:640px;background-color:#120B18;border:1px solid #3E2A4A;border-radius:14px;overflow:hidden;">
          <!-- Header -->
          <tr>
            <td style="background-color:#51375b;padding:22px 24px;border-bottom:1px solid #6E4F7A;">
              <p style="margin:0 0 4px;font-size:11px;font-weight:700;letter-spacing:1.8px;text-transform:uppercase;color:#AE9ABB;">BIOVAULT INTERNAL NOTIFICATION</p>
              <h1 style="margin:0 0 10px;font-size:22px;font-weight:700;color:#F5F2F8;line-height:1.25;">New Booking Enquiry Received</h1>
              <span style="display:inline-block;background-color:#768340;color:#FFFFFF;font-size:11px;font-weight:700;letter-spacing:1px;text-transform:uppercase;padding:4px 10px;border-radius:999px;">Status: Pending BIOVAULT Review</span>
            </td>
          </tr>

          <!-- Customer Information -->
          <tr>
            <td style="padding:20px 24px 8px;">
              <p style="margin:0 0 8px;font-size:12px;font-weight:700;letter-spacing:1.3px;text-transform:uppercase;color:#AE9ABB;">Customer Information</p>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#0B0710;border:1px solid #352440;border-radius:10px;">
                <tr>
                  <td style="padding:12px 16px;">
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                      ${customerRows}
                    </table>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Booking Information -->
          <tr>
            <td style="padding:10px 24px 8px;">
              <p style="margin:0 0 8px;font-size:12px;font-weight:700;letter-spacing:1.3px;text-transform:uppercase;color:#AE9ABB;">Booking &amp; Sample Information</p>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#0B0710;border:1px solid #352440;border-radius:10px;">
                <tr>
                  <td style="padding:12px 16px;">
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                      ${bookingInfoRows}
                    </table>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Selected Services -->
          <tr>
            <td style="padding:10px 24px 18px;">
              <p style="margin:0 0 8px;font-size:12px;font-weight:700;letter-spacing:1.3px;text-transform:uppercase;color:#AE9ABB;">Selected Services &amp; Quotation</p>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #352440;border-radius:10px;overflow:hidden;">
                <tr>
                  <th style="padding:10px;background-color:#51375b;color:#F5F2F8;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.8px;text-align:left;">Service</th>
                  <th style="padding:10px;background-color:#51375b;color:#F5F2F8;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.8px;text-align:center;">Qty</th>
                  <th style="padding:10px;background-color:#51375b;color:#F5F2F8;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.8px;text-align:right;">Unit Price</th>
                  <th style="padding:10px;background-color:#51375b;color:#F5F2F8;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.8px;text-align:right;">Line Amount</th>
                </tr>
                ${htmlServiceRows}
              </table>
              ${htmlSummaryBlock}
            </td>
          </tr>

          <!-- Internal Notice -->
          <tr>
            <td style="padding:0 24px 20px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#0B0710;border:1px solid #352440;border-radius:10px;">
                <tr>
                  <td style="padding:12px 16px;">
                    <p style="margin:0;font-size:12px;line-height:1.55;color:#E2D9EA;">
                      <strong style="color:#AE9ABB;">Important Internal Notice:</strong> This is a new booking enquiry requiring BIOVAULT scientific and commercial review. It is not an accepted order, confirmed appointment, or confirmed payment.
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="background-color:#0B0710;padding:14px 24px;border-top:1px solid #352440;text-align:center;">
              <p style="margin:0;font-size:12px;color:#AE9ABB;">
                BIOVAULT Official Contact &nbsp;|&nbsp; Email: <a href="mailto:biovault26@gmail.com" style="color:#F5F2F8;text-decoration:underline;">biovault26@gmail.com</a> &nbsp;|&nbsp; WhatsApp: <span style="color:#F5F2F8;">+919180251502</span>
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const textServices = rows.map((row, idx) => {
    const unitText =
      row.priceStatus === 'quote_only' || row.unitPrice === null
        ? 'Price on Request'
        : formatInr(row.unitPrice);
    const lineText =
      row.priceStatus === 'quote_only' || row.lineAmount === null
        ? 'Price on Request'
        : formatInr(row.lineAmount);
    return `${idx + 1}. ${row.serviceName} | Qty: ${row.quantity} | Unit: ${unitText} | Line Amount: ${lineText}`;
  });

  const textSummary = allQuoteOnly
    ? ['Currency: INR', 'Quotation Summary: Pending BIOVAULT confirmation']
    : [
        'Currency: INR',
        `${hasQuoteOnly ? 'Estimated Subtotal (Priced Services)' : 'Estimated Subtotal'}: ${formatInr(subtotal)}`,
        `${hasQuoteOnly ? 'Estimated Total (Priced Services)' : 'Estimated Total'}: ${formatInr(subtotal)}`,
        ...(hasQuoteOnly
          ? ['Note: "Price on Request" services are excluded and pending BIOVAULT confirmation.']
          : []),
      ];

  const text = [
    'BIOVAULT — New Booking Enquiry Received',
    'Status: Pending BIOVAULT Review',
    '',
    'Customer Information:',
    `Full Name: ${customerName}`,
    `Email: ${email}`,
    `Phone: ${phone}`,
    ...(organisation ? [`Institution / Organisation: ${organisation}`] : []),
    ...(location ? [`Location: ${location}`] : []),
    '',
    'Booking & Sample Information:',
    `Booking Reference: ${bookingRef}`,
    `Submission Date: ${submissionDate}`,
    `Sample Type: ${sampleType}`,
    ...(sampleDescription ? [`Sample Description: ${sampleDescription}`] : []),
    ...(additionalRequirements ? [`Additional Requirements: ${additionalRequirements}`] : []),
    '',
    'Selected Services & Quotation:',
    ...textServices,
    '',
    ...textSummary,
    '',
    'Important Internal Notice: This is a new enquiry requiring review. It is not an accepted order or confirmed payment.',
    '',
    'BIOVAULT Official Contact: biovault26@gmail.com | WhatsApp: +919180251502',
  ].join('\n');

  return { subject, html, text };
}

export default buildAdminBookingNotificationEmail;
