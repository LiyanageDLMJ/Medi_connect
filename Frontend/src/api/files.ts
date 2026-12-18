// Private files (CVs and chat attachments) go through the backend, which checks
// the signed-in user before it stores or returns anything.

const API_BASE = window.location.origin.includes('localhost') ? 'http://localhost:3000' : window.location.origin;

export const authHeaders = (): Record<string, string> => ({
  Authorization: `Bearer ${localStorage.getItem('token') || ''}`,
});

const request = async (path: string, init: RequestInit = {}): Promise<Response> => {
  const res = await fetch(`${API_BASE}${path}`, { ...init, headers: authHeaders() });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.message || 'The request failed. Please try again.');
  }
  return res;
};

export const uploadCv = async (file: File): Promise<string> => {
  const body = new FormData();
  body.append('cv', file);
  const res = await request('/files/cv', { method: 'POST', body });
  return (await res.json()).resumeRawUrl;
};

export const uploadChatFile = async (file: File): Promise<string> => {
  const body = new FormData();
  body.append('file', file);
  const res = await request('/chat/upload', { method: 'POST', body });
  return (await res.json()).fileUrl;
};

export const fetchPrivateFile = async (path: string): Promise<Blob> => (await request(path)).blob();

export const downloadPrivateFile = async (path: string, fileName: string): Promise<void> => {
  const href = URL.createObjectURL(await fetchPrivateFile(path));
  const link = document.createElement('a');
  link.href = href;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(href);
};

export const userCvPath = (userId: string) => `/files/cv/${userId}`;
export const applicationCvPath = (applicationId: string) => `/files/applications/${applicationId}/cv`;
