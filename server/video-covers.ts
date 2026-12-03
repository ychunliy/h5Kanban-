import type { OssReader } from './oss-storage.js';
import { MediaStorageError } from './oss-storage.js';
import { createPreviewCache } from './preview-cache.js';

export function createVideoCoverCache() {
  const cached = createPreviewCache({
    maxBytes: 16 * 1024 * 1024,
    maxEntries: 64,
    label: '视频封面',
    validate: (data) => data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff,
  });
  return async (storage: OssReader, key: string): Promise<Buffer> => {
    if (!storage.snapshot) throw new MediaStorageError(503, '当前存储不支持视频封面');
    return cached(JSON.stringify([storage.bucket, key]), () => storage.snapshot!(key));
  };
}
