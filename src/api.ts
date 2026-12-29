export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}
export async function api<T>(url: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(url, {
    ...options,
    credentials: 'same-origin',
    headers: {
      'X-Requested-With': 'GRXMedia',
      ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...options.headers,
    },
  });
  const data = await response.json().catch(() => ({ message: '服务器响应异常' }));
  if (!response.ok) {
    if (
      response.status === 401 &&
      /^\/api\/(assets|catalog)/.test(url) &&
      !location.pathname.startsWith('/admin')
    )
      location.assign(`/login?redirect=${encodeURIComponent(location.pathname + location.search)}`);
    throw new ApiError(response.status, data.message || '请求失败');
  }
  return data as T;
}
export function uploadAsset(body: FormData, progress: (value: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/admin/assets');
    xhr.setRequestHeader('X-Requested-With', 'GRXMedia');
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) progress(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () => {
      let data: { message?: string } = {};
      try {
        data = JSON.parse(xhr.responseText);
      } catch {
        /* Handle non-JSON gateway errors. */
      }
      if (xhr.status >= 200 && xhr.status < 300) resolve();
      else reject(new Error(data.message || '上传失败，请重试'));
    };
    xhr.onerror = () => reject(new Error('网络连接失败，请检查网络后重试'));
    xhr.send(body);
  });
}
export const fileSize = (bytes: number) =>
  bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;
