export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatInr(amount) {
  const num = Number(amount);
  if (!Number.isFinite(num)) return null;
  return `₹${num.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatDate(dateInput) {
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
 * Normalizes booking service snapshots without querying live catalogue prices.
 * Supports multi-service bookings and legacy single-service records.
 */
export function normalizeServiceRows(booking) {
  if (Array.isArray(booking?.services) && booking.services.length > 0) {
    return booking.services.map((item) => {
      const qty =
        Number.isInteger(Number(item?.quantity)) && Number(item.quantity) > 0
          ? Number(item.quantity)
          : 1;
      const hasSnapshotPrice =
        item?.priceStatus !== 'quote_only' &&
        typeof item?.unitPriceSnapshot === 'number' &&
        Number.isFinite(item.unitPriceSnapshot);

      const unitPrice = hasSnapshotPrice ? item.unitPriceSnapshot : null;
      const lineAmount = hasSnapshotPrice
        ? typeof item?.lineTotal === 'number' && Number.isFinite(item.lineTotal)
          ? item.lineTotal
          : unitPrice * qty
        : null;

      return {
        serviceName: String(item?.serviceNameSnapshot || item?.serviceSlug || 'Laboratory Service'),
        quantity: qty,
        priceStatus: hasSnapshotPrice ? item.priceStatus : 'quote_only',
        unitPrice,
        lineAmount,
      };
    });
  }

  // Legacy single-service fallback
  const qty =
    Number.isInteger(Number(booking?.quantity)) && Number(booking.quantity) > 0
      ? Number(booking.quantity)
      : 1;
  const hasLegacyPrice =
    booking?.priceStatus !== 'quote_only' &&
    typeof booking?.unitPriceSnapshot === 'number' &&
    Number.isFinite(booking.unitPriceSnapshot) &&
    booking.unitPriceSnapshot > 0;

  return [
    {
      serviceName: String(booking?.serviceNameSnapshot || booking?.serviceSlug || 'Laboratory Service'),
      quantity: qty,
      priceStatus: hasLegacyPrice ? booking?.priceStatus || 'confirmed' : 'quote_only',
      unitPrice: hasLegacyPrice ? booking.unitPriceSnapshot : null,
      lineAmount: hasLegacyPrice ? booking.unitPriceSnapshot * qty : null,
    },
  ];
}
