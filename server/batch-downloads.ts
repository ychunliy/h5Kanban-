import archiver from 'archiver';
import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { Transform, type Readable } from 'node:stream';
import type { Express, Request } from 'express';
import { z } from 'zod';
import { MAX_BATCH_BYTES, MAX_BATCH_FILES, type BatchDownload } from '../shared/downloads.js';
import { isAdmin } from './auth.js';
import { config } from './config.js';
import { query, type Row } from './database.js';
import { MediaStorageError, type OssReader } from './oss-storage.js';

const input = z.object({ ids: z.array(z.string().min(1).max(80)).min(1).max(MAX_BATCH_FILES) });
const lifetime = 10 * 60_000;
interface Job extends BatchDownload {
  owner: string;
  ids: string[];
}
function owner(req: Request) {
  const cookies = (req.headers.cookie || '')
    .split(';')
    .map((value) => value.trim())
    .filter((value) => /^grx_(viewer|session)=/.test(value))
    .sort()
    .join(';');
  return createHash('sha256')
    .update(cookies || String(req.headers['x-erp-service-key'] || ''))
    .digest('hex');
}
function publicJob(job: Job): BatchDownload {
  const { owner: _owner, ids: _ids, ...visible } = job;
  return visible;
}
export function archiveNames(rows: Row[]) {
  const used = new Set<string>();
  return rows.map((row) => {
    const filename =
      String(row.originalName || row.name || 'asset')
        .replace(/[\\/\u0000-\u001f\u007f<>:"|?*]/g, '_')
        .replace(/^\.+|[. ]+$/g, '')
        .slice(0, 180) || 'asset';
    const ext = path.extname(filename),
      stem = filename.slice(0, filename.length - ext.length);
    let name = filename,
      duplicate = 1;
    while (used.has(name.toLowerCase())) name = `${stem} (${++duplicate})${ext}`;
    used.add(name.toLowerCase());
    return name;
  });
}

export function mountBatchDownloads(app: Express, readStorage: (bucket: string) => OssReader) {
  const jobs = new Map<string, Job>();
  const pendingCount = (user: string) =>
    [...jobs.values()].filter(
      (job) => job.owner === user && (job.state === 'ready' || job.state === 'streaming'),
    ).length;
  function prune() {
    for (const [id, job] of jobs)
      if (job.expiresAt <= Date.now() && job.state !== 'streaming') jobs.delete(id);
  }
  async function rowsFor(ids: string[], req: Request) {
    const found = await query(
      `SELECT * FROM assets WHERE id IN (${ids.map(() => '?').join(',')})`,
      ids,
    );
    const rows = ids.map((id) => found.find((row) => row.id === id));
    if (rows.some((row) => !row || (row.status !== 'published' && !isAdmin(req))))
      throw new MediaStorageError(404, '部分素材不存在或已下架，请重新选择');
    if (rows.some((row) => row!.demo || !row!.filename))
      throw new MediaStorageError(400, '演示素材不能批量下载，请取消选择演示素材');
    const valid = rows as Row[];
    if (valid.reduce((total, row) => total + Number(row.size), 0) > MAX_BATCH_BYTES)
      throw new MediaStorageError(413, '每批最多下载 2 GB，请分批选择');
    return valid;
  }
  async function checkFiles(rows: Row[]) {
    let cursor = 0;
    await Promise.all(
      Array.from({ length: Math.min(3, rows.length) }, async () => {
        while (cursor < rows.length) {
          const row = rows[cursor++]!;
          if (row.ossKey) {
            const file = await readStorage(row.ossBucket).read(row.ossKey, { head: true });
            file.stream?.destroy();
            if (file.status < 200 || file.status >= 300)
              throw new MediaStorageError(502, '部分原文件暂时无法访问，请稍后重试');
            const length = Number(file.headers['content-length']);
            if (Number.isSafeInteger(length) && length >= 0) row.size = length;
          } else {
            const file = await stat(path.join(config.uploadDir, path.basename(row.filename))).catch(
              () => null,
            );
            if (!file?.isFile()) throw new MediaStorageError(404, '部分原文件不存在，请重新选择');
            row.size = file.size;
          }
        }
      }),
    );
    if (rows.reduce((total, row) => total + Number(row.size), 0) > MAX_BATCH_BYTES)
      throw new MediaStorageError(413, '每批最多下载 2 GB，请分批选择');
  }
  function findJob(req: Request) {
    prune();
    const job = jobs.get(String(req.params.ticket));
    if (!job || job.owner !== owner(req) || job.expiresAt <= Date.now())
      throw new MediaStorageError(404, '批量下载已过期，请重新准备');
    return job;
  }
  app.post('/api/assets/batch-downloads', async (req, res) => {
    const parsed = input.safeParse(req.body);
    if (!parsed.success)
      throw new MediaStorageError(400, `每批请选择 1 到 ${MAX_BATCH_FILES} 个素材`);
    const ids = [...new Set(parsed.data.ids)];
    prune();
    const user = owner(req);
    if (jobs.size >= 100 || pendingCount(user) >= 5)
      throw new MediaStorageError(429, '批量下载请求过多，请稍后重试');
    const rows = await rowsFor(ids, req);
    await checkFiles(rows);
    if (jobs.size >= 100 || pendingCount(user) >= 5)
      throw new MediaStorageError(429, '批量下载请求过多，请稍后重试');
    const id = randomUUID();
    const job: Job = {
      id,
      owner: user,
      ids,
      state: 'ready',
      expiresAt: Date.now() + lifetime,
      filename: `GRXPLORE-assets-${new Date().toISOString().slice(0, 10)}.zip`,
      count: rows.length,
      bytes: rows.reduce((total, row) => total + Number(row.size), 0),
      url: `/api/assets/batch-downloads/${id}/download`,
    };
    jobs.set(id, job);
    res.status(201).json(publicJob(job));
  });
  app.get('/api/assets/batch-downloads/:ticket', (req, res) => res.json(publicJob(findJob(req))));
  app.get('/api/assets/batch-downloads/:ticket/download', async (req, res) => {
    const job = findJob(req);
    if (req.method === 'HEAD') {
      res.attachment(job.filename).type('application/zip').end();
      return;
    }
    if (
      [...jobs.values()].some((other) => other.owner === job.owner && other.state === 'streaming')
    )
      throw new MediaStorageError(409, '已有批量下载正在传输，请等待完成');
    if (job.state !== 'ready') throw new MediaStorageError(409, '请重新准备批量下载');
    job.state = 'streaming';
    job.expiresAt = Date.now() + 30 * 60_000;
    let archive: ReturnType<typeof archiver> | undefined;
    const active = new Set<Readable>();
    const stop = () => {
      for (const stream of active) stream.destroy();
      archive?.abort();
    };
    const fail = () => {
      job.state = 'failed';
      job.message = '批量下载中断，请重新准备后重试';
      stop();
      if (!res.destroyed) res.destroy();
    };
    const disconnected = () => {
      if (job.state === 'streaming') {
        job.state = res.writableFinished ? 'sent' : 'failed';
        if (job.state === 'failed') job.message = '批量下载已中断，请重新准备后重试';
      }
      stop();
    };
    const finished = () => {
      if (job.state === 'streaming') job.state = 'sent';
    };
    const timeout = setTimeout(fail, 30 * 60_000);
    timeout.unref();
    res.once('finish', finished);
    res.once('close', disconnected);
    res.once('error', fail);
    try {
      const rows = await rowsFor(job.ids, req);
      await checkFiles(rows);
      if (res.destroyed) return;
      archive = archiver('zip', { store: true });
      archive.on('warning', fail).on('error', fail);
      res.attachment(job.filename).type('application/zip').set('X-Accel-Buffering', 'no');
      archive.pipe(res);
      const names = archiveNames(rows);
      let bytesRead = 0;
      for (const [index, row] of rows.entries()) {
        if (res.destroyed) break;
        const file = row.ossKey
          ? await readStorage(row.ossBucket).read(row.ossKey, { head: false })
          : {
              status: 200,
              stream: createReadStream(path.join(config.uploadDir, path.basename(row.filename))),
            };
        const stream = file.stream;
        if (file.status !== 200 || !stream) {
          stream?.destroy();
          throw new MediaStorageError(502, '原文件读取失败');
        }
        if (res.destroyed) {
          stream.destroy();
          break;
        }
        active.add(stream);
        stream.once('error', fail);
        // Each entry is consumed before the next OSS stream opens. Backpressure limits memory.
        let entryBytes = 0;
        const entry = new Transform({
          transform(chunk: Buffer, _encoding, callback) {
            entryBytes += chunk.length;
            bytesRead += chunk.length;
            callback(bytesRead > MAX_BATCH_BYTES ? new Error('Batch size exceeded') : null, chunk);
          },
          flush(callback) {
            callback(
              entryBytes !== Number(row.size) ? new Error('Incomplete original file') : null,
            );
          },
        });
        active.add(entry);
        entry.once('error', fail);
        archive.append(entry, { name: names[index]!, date: new Date(row.createdAt) });
        const consumed = new Promise<void>((resolve) => {
          entry.once('end', resolve);
          entry.once('close', resolve);
        });
        stream.pipe(entry);
        await consumed;
        active.delete(stream);
        active.delete(entry);
      }
      if (!res.destroyed) {
        const completed = new Promise<void>((resolve) => {
          if (res.writableFinished || res.destroyed) resolve();
          else {
            res.once('finish', resolve);
            res.once('close', resolve);
          }
        });
        // An aborted archive may never finish finalizing. The response lifecycle also settles this wait.
        void archive.finalize().catch(fail);
        await completed;
        if (res.writableFinished && job.state === 'streaming') job.state = 'sent';
      }
    } catch (error) {
      job.state = 'failed';
      job.message = error instanceof MediaStorageError ? error.message : '批量下载失败，请稍后重试';
      stop();
      if (res.headersSent) {
        if (!res.destroyed) res.destroy();
      } else if (!res.destroyed)
        res
          .status(error instanceof MediaStorageError ? error.status : 502)
          .json({ message: job.message });
    } finally {
      res.off('close', disconnected);
      res.off('error', fail);
      res.off('finish', finished);
      clearTimeout(timeout);
      stop();
    }
  });
}
