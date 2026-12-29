import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createWriteStream } from 'node:fs';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { execute, query, type Row } from './database.js';
import {
  configuredOss,
  configuredOssImport,
  readOnlyImportSource,
  requireOss,
  type OssReader,
  type OssStorage,
} from './oss-storage.js';
import { renditionFiles, renditionKey, renditionMime, removeRenditions } from './renditions.js';

const run = promisify(execFile);
export async function generatePreview(row: Row, source: OssReader, target: OssStorage) {
  const dir = await mkdtemp(path.join(tmpdir(), 'hub-preview-'));
  const set = randomUUID();
  const discard = () =>
    removeRenditions(target, { ...row, previewSet: set, previewBucket: target.bucket });
  try {
    const input = path.join(dir, 'input');
    const download = async (key: string, dest: string) => {
      const response = await source.read(key, { head: false });
      if (!response.stream) throw new Error('No source stream');
      await pipeline(response.stream, createWriteStream(dest));
    };
    const customCover = row.kind === 'video' && row.ossCoverKey;
    const poster = path.join(dir, 'poster');
    try {
      await download(row.ossKey, input);
      if (customCover) await download(customCover, poster);
      for (const file of renditionFiles(row.kind)) {
        const video = file === 'video.mp4';
        const size = video ? 1280 : file === 'card.webp' ? 480 : 1440;
        const height = video ? 720 : size;
        const filter = `scale=w='min(${size},iw)':h='min(${height},ih)':force_original_aspect_ratio=decrease:force_divisible_by=2`;
        const out = path.join(dir, file);
        await run(
          process.env.FFMPEG_PATH || 'ffmpeg',
          [
            '-nostdin',
            '-loglevel',
            'error',
            '-protocol_whitelist',
            'file',
            '-threads',
            '2',
            '-i',
            customCover && !video ? poster : input,
            '-map',
            '0:v:0',
            '-map_metadata',
            '-1',
            '-vf',
            filter,
            '-threads',
            '2',
            ...(video
              ? [
                  '-map',
                  '0:a:0?',
                  '-c:v',
                  'libx264',
                  '-pix_fmt',
                  'yuv420p',
                  '-preset',
                  'veryfast',
                  '-crf',
                  '27',
                  '-maxrate',
                  '1600k',
                  '-bufsize',
                  '3200k',
                  '-c:a',
                  'aac',
                  '-b:a',
                  '96k',
                  '-movflags',
                  '+faststart',
                ]
              : ['-frames:v', '1', '-c:v', 'libwebp', '-quality', '80']),
            out,
          ],
          { timeout: 3600000, windowsHide: true },
        );
        if (video && (await stat(out)).size >= (await stat(input)).size) {
          await discard();
          await execute('UPDATE assets SET previewAttempt=? WHERE id=? AND previewSet IS NULL', [
            '9999-12-31T00:00:00.000Z',
            row.id,
          ]);
          console.log('Original smaller, skipped', row.id);
          return;
        }
        await target.put(renditionKey(set, file), out, renditionMime(file));
      }
    } catch (error) {
      await discard();
      throw error;
    }
    // Do not delete objects on ambiguous database failures: the write may have committed.
    const updated = await execute(
      'UPDATE assets SET previewSet=?,previewBucket=? WHERE id=? AND ossBucket=? AND ossKey=? AND previewSet IS NULL',
      [set, target.bucket, row.id, source.bucket, row.ossKey],
    );
    if (!updated) await discard();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
export async function backfillPreviews() {
  const target = requireOss(configuredOss());
  const imported = configuredOssImport(target);
  const limit = Number(process.env.PREVIEW_BATCH_SIZE || 10);
  if (!Number.isInteger(limit) || limit < 1 || limit > 1000)
    throw new Error('Invalid PREVIEW_BATCH_SIZE');
  await run(process.env.FFMPEG_PATH || 'ffmpeg', ['-version'], { windowsHide: true });
  const rows = await query(
    `SELECT * FROM assets WHERE demo=0 AND ossKey IS NOT NULL AND previewSet IS NULL AND status='published' AND (previewAttempt IS NULL OR previewAttempt < ?) ORDER BY previewAttempt ASC, createdAt DESC LIMIT ${limit}`,
    [new Date(Date.now() - 86400000).toISOString()],
  );
  for (const row of rows) {
    try {
      const claimed = await execute(
        'UPDATE assets SET previewAttempt=? WHERE id=? AND previewSet IS NULL AND (previewAttempt IS NULL OR previewAttempt < ?)',
        [new Date().toISOString(), row.id, new Date(Date.now() - 86400000).toISOString()],
      );
      if (!claimed) continue;
      const source = row.ossImportIdentity
        ? readOnlyImportSource(requireOss(imported, row.ossBucket))
        : requireOss(target, row.ossBucket);
      await generatePreview(row, source, target);
      console.log('Processed', row.id);
    } catch (error) {
      console.error(
        'Preview failed',
        row.id,
        error instanceof Error ? error.message.split('\n')[0] : 'unknown',
      );
      process.exitCode = 1;
    }
  }
}
