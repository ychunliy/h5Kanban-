import { createPreviewCache } from './preview-cache.js';
import { MediaStorageError, type OssReader, type ImagePreviewSize } from './oss-storage.js';

export function createImagePreviewCache() {
  const cached = createPreviewCache({
    maxBytes: 24 * 1024 * 1024,
    maxEntries: 96,
    label: '图片预览',
    validate: (data) =>
      data.toString('ascii', 0, 4) === 'RIFF' && data.toString('ascii', 8, 12) === 'WEBP',
  });
  return async (storage: OssReader, key: string, size: ImagePreviewSize): Promise<Buffer> => {
    if (!storage.preview) throw new MediaStorageError(503, '当前存储不支持图片预览');
    return cached(JSON.stringify([storage.bucket, key, size]), () => storage.preview!(key, size));
  };
}
