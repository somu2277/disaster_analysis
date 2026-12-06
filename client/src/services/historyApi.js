import apiClient from './apiClient';

export const getHistoryRecords = (params = {}, signal) =>
  apiClient.get('/history', { params, signal });

export const getHistoryRecordDetail = (type, id, signal) => {
  const safeId = encodeURIComponent(id);
  if (type && type !== 'auto') {
    return apiClient.get(`/history/${encodeURIComponent(type)}/${safeId}`, { signal });
  }
  return apiClient.get(`/history/${safeId}`, { signal });
};

export const downloadHistoryReportPdf = async (type, id) => {
  const safeId = encodeURIComponent(id);
  const path = type && type !== 'auto'
    ? `/history/${encodeURIComponent(type)}/${safeId}/report`
    : `/history/${safeId}/report`;

  const response = await apiClient.get(path, {
    params: { format: 'pdf' },
    responseType: 'blob',
    timeout: 30000
  });

  const blob = new Blob([response.data], { type: 'application/pdf' });
  const blobUrl = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = blobUrl;
  link.download = `${id}-report.pdf`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(blobUrl);
};
