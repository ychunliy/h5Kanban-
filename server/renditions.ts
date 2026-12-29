import { createHash, randomUUID } from 'node:crypto';
import type { Row } from './database.js';
import type { OssStorage } from './oss-storage.js';

export function renditionFiles(kind: string) {
  return kind === 'video' ? ['card.webp', 'video.mp4'] : ['card.webp', 'detail.webp'];
}
export function renditionKey(set: string, file: string) {
  if (!/^[a-f0-9-]{36}$/.test(set) || !['card.webp', 'detail.webp', 'video.mp4'].includes(file))
    throw new Error('Invalid rendition');
  return `ERP/Previews/${set}/${file}`;
}
export function renditionMime(file: string) {
  return file === 'video.mp4' ? 'video/mp4' : 'image/webp';
}
export async function removeRenditions(storage: OssStorage, row: Row) {
  if (!row.previewSet || row.previewBucket !== storage.bucket) return;
  for (const file of renditionFiles(row.kind)) {
    try {
      await storage.remove(renditionKey(row.previewSet, file));
    } catch {
      console.warn('Preview cleanup failed', row.previewSet, file);
    }
  }
}
// Alibaba Cloud CDN Type A. Only immutable, server-generated preview paths are signed.
export function previewCdn(bucket?: string) {
  const raw = process.env.PREVIEW_CDN_ORIGIN;
  if (!raw) return;
  const secret = process.env.PREVIEW_CDN_KEY;
  const origin = new URL(raw);
  if (
    !bucket ||
    process.env.PREVIEW_CDN_BUCKET !== bucket ||
    !secret ||
    secret.length < 16 ||
    origin.protocol !== 'https:' ||
    raw !== origin.origin
  )
    throw new Error('Check PREVIEW_CDN_ORIGIN, PREVIEW_CDN_BUCKET and PREVIEW_CDN_KEY');
  return {
    origin: origin.origin,
    url(set: string, file: string) {
      const uri = '/' + renditionKey(set, file);
      const token = `${Math.floor(Date.now() / 1000)}-${randomUUID().replaceAll('-', '')}-0`;
      const digest = createHash('md5').update(`${uri}-${token}-${secret}`).digest('hex');
      return `${origin.origin}${uri}?auth_key=${token}-${digest}`;
    },
  };
}
