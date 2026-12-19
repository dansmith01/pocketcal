// Thin wrappers around the server API.

async function json(method, url, body) {
  const res = await fetch(url, {
    method,
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : {},
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `${res.status} ${res.statusText}`);
  return data;
}

export const api = {
  projects: () => json('GET', '/api/projects'),
  createProject: (body) => json('POST', '/api/projects', body),
  project: (id) => json('GET', `/api/projects/${id}`),
  saveProject: (id, body) => json('PUT', `/api/projects/${id}`, body),
  deleteProject: (id) => json('DELETE', `/api/projects/${id}`),
  layout: (id, override) => (override ? json('POST', `/api/projects/${id}/layout`, override) : json('GET', `/api/projects/${id}/layout`)),
  fonts: () => json('GET', '/api/fonts'),
  icons: () => json('GET', '/api/icons'),
  deletePhoto: (id, pid) => json('DELETE', `/api/projects/${id}/photos/${pid}`),
  addUrl: (id, url) => json('POST', `/api/projects/${id}/photos/url`, { url }),
  render: (id) => json('POST', `/api/projects/${id}/render`),
  job: (jobId) => json('GET', `/api/jobs/${jobId}`),
};

export const photoUrl = (projectId, pid, kind = 'preview') => `/api/projects/${projectId}/photos/${pid}/${kind}`;

// Upload one file with progress (fetch has no upload progress events).
export function uploadFile(projectId, file, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `/api/projects/${projectId}/photos`);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total);
    xhr.onload = () => {
      try {
        const data = JSON.parse(xhr.responseText);
        if (xhr.status >= 400) reject(new Error(data.error || xhr.statusText));
        else resolve(data[0]);
      } catch (e) { reject(e); }
    };
    xhr.onerror = () => reject(new Error('network error'));
    const fd = new FormData();
    fd.append('files', file, file.name);
    xhr.send(fd);
  });
}
