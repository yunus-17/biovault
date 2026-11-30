import apiClient from '../services/apiClient';

/**
 * Download an exported CSV or XLSX file from an authenticated admin export endpoint.
 * Preserves active query params, parses blob error payloads cleanly, and triggers browser download.
 */
export async function downloadAdminExport({
  endpoint,
  params = {},
  format = 'csv',
  fallbackFilenamePrefix = 'biovault-export',
}) {
  try {
    const response = await apiClient.get(endpoint, {
      params: { ...params, format },
      responseType: 'blob',
    });

    const disposition = response.headers?.['content-disposition'] || '';
    const match = disposition.match(/filename="([^"]+)"/i);
    const filename = match?.[1] || `${fallbackFilenamePrefix}.${format}`;

    const blob = new Blob([response.data], {
      type:
        response.headers?.['content-type'] ||
        (format === 'xlsx'
          ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
          : 'text/csv;charset=utf-8'),
    });

    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.URL.revokeObjectURL(url);

    return { filename };
  } catch (err) {
    let message = `Failed to export ${format.toUpperCase()} file. Please try again.`;
    const data = err?.response?.data;

    if (data instanceof Blob) {
      try {
        const text = await data.text();
        const parsed = JSON.parse(text);
        if (parsed?.error?.message) {
          message = parsed.error.message;
        } else if (parsed?.message) {
          message = parsed.message;
        }
      } catch {
        // Fallback to default message if blob is not JSON
      }
    } else if (data?.error?.message) {
      message = data.error.message;
    } else if (data?.message) {
      message = data.message;
    }

    throw new Error(message);
  }
}
