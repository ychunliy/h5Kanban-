import { createHash, randomUUID } from 'node:crypto';
import path from 'node:path';
import type { Express } from 'express';
import { z } from 'zod';
import { requireAdmin, requestOperator } from './auth.js';
import { execute, query } from './database.js';
import { requireOss, type OssReader } from './oss-storage.js';

const importQuery = z.object({
  prefix: z.enum(['Images/', 'Videos/']),
  cursor: z.string().min(1).max(2048).optional(),
});
const formats = new Map([
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.png', 'image/png'],
  ['.gif', 'image/gif'],
  ['.webp', 'image/webp'],
  ['.mp4', 'video/mp4'],
  ['.mov', 'video/quicktime'],
  ['.webm', 'video/webm'],
]);

export function mountOssImport(app: Express, storage: OssReader | undefined) {
  async function scan(input: unknown, write: boolean, operatorName = '') {
    const { prefix, cursor } = importQuery.parse(input);
    const oss = requireOss(storage);
    const page = await oss.list(prefix, cursor);
    const kind = prefix === 'Images/' ? 'image' : 'video';
    const candidates = page.objects.flatMap(({ key, size }) => {
      if (!key.startsWith(prefix) || key.endsWith('/') || !Number.isSafeInteger(size) || size <= 0)
        return [];
      const originalName = path.posix.basename(key);
      const extension = path.posix.extname(originalName).toLowerCase();
      const mime = formats.get(extension);
      if (!mime?.startsWith(`${kind}/`)) return [];
      const identity = createHash('sha256')
        .update(oss.bucket)
        .update('\0')
        .update(key)
        .digest('hex');
      return [{ key, size, extension, mime, originalName, identity }];
    });
    const existing = candidates.length
      ? await query(
          `SELECT ossImportIdentity FROM assets WHERE ossImportIdentity IN (${candidates.map(() => '?').join(',')})`,
          candidates.map((item) => item.identity),
        )
      : [];
    const identities = new Set(existing.map((row) => row.ossImportIdentity));
    const pending = candidates.filter((item) => !identities.has(item.identity));
    let added = 0;
    let alreadyImported = candidates.length - pending.length;
    if (write) {
      for (const item of pending) {
        const id = randomUUID(),
          now = new Date().toISOString();
        try {
          await execute(
            `INSERT INTO assets (id,name,kind,type,series,model,theme,creator,sku,source,platform,status,
            filename,originalName,mime,size,createdAt,updatedAt,ossBucket,ossKey,ossImportIdentity,operatorName)
            VALUES (?,?,?,'','','','','','','','','draft',?,?,?,?,?,?,?,?,?,?)`,
            [
              id,
              item.originalName.slice(0, 200),
              kind,
              `${id}${item.extension}`,
              item.originalName.slice(0, 255),
              item.mime,
              item.size,
              now,
              now,
              oss.bucket,
              item.key,
              item.identity,
              operatorName,
            ],
          );
          added++;
        } catch (error) {
          // A concurrent import may have inserted the same key since this page was read.
          if (
            !/UNIQUE constraint failed: assets\.ossImportIdentity|Duplicate entry.+assets_oss_import_identity/i.test(
              String(error),
            )
          )
            throw error;
          alreadyImported++;
        }
      }
    }
    return {
      bucket: oss.bucket,
      scanned: page.objects.length,
      skipped: page.objects.length - candidates.length,
      alreadyImported,
      pending: write ? 0 : pending.length,
      added,
      nextCursor: page.nextCursor,
      sample: write ? [] : pending.slice(0, 5).map((item) => ({ key: item.key, size: item.size })),
    };
  }

  app.get('/api/admin/oss-import', requireAdmin, async (req, res) => {
    res.json(await scan(req.query, false));
  });
  app.post('/api/admin/oss-import', requireAdmin, async (req, res) => {
    res.json(await scan(req.body, true, requestOperator(req)));
  });
}
