import { mountSelections } from './selections.js';
import { productCards } from './product-cards.js';
import {
  previewCdn,
  renditionFiles,
  renditionKey,
  renditionMime,
  removeRenditions,
} from './renditions.js';
import express from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import multer from 'multer';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { mkdir, open, rename, stat, unlink } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { z } from 'zod';
import { config } from './config.js';
import { execute, query } from './database.js';
import {
  equal,
  isAdmin,
  makeSession,
  protectOrigin,
  requireAdmin,
  requestOperator,
} from './auth.js';
import {
  assetMetadata,
  categoryFields,
  tagFields,
  metadataOptions,
  tagSql,
  detectMedia,
  filters,
  toAsset,
} from './assets.js';
import { mountViewerAuth, requireViewer } from './viewer-auth.js';
import {
  configuredOss,
  configuredOssImport,
  MediaStorageError,
  readOnlyImportSource,
  requireOss,
  sendOssFile,
  type OssStorage,
  type OssReader,
} from './oss-storage.js';
import { mountOssImport } from './oss-import.js';
import { createVideoCoverCache } from './video-covers.js';
import { createImagePreviewCache } from './image-previews.js';
import { mountBatchDownloads } from './batch-downloads.js';
import { assetDisplayName, assetDownloadName, originalAssetStem } from '../shared/asset-names.js';
import { configuredEmailSender, type EmailSender } from './email.js';
import { EmailCodeError } from './email-codes.js';

export async function createApp(
  oss: OssStorage | undefined = configuredOss(),
  importSource: OssReader | undefined = configuredOssImport(oss),
  emailSender: EmailSender | undefined = configuredEmailSender(),
) {
  await mkdir(config.uploadDir, { recursive: true });
  const uploadStorage = config.mediaStorage === 'oss' ? requireOss(oss) : undefined;
  const importStorage = importSource && readOnlyImportSource(importSource);
  const readStorage = (bucket: string): OssReader => {
    if (bucket && bucket === oss?.bucket) return requireOss(oss);
    if (bucket && bucket === importStorage?.bucket) return requireOss(importStorage);
    throw new MediaStorageError(503, '素材服务尚未配置对应的 OSS 存储，请检查服务器配置');
  };
  const app = express();
  const videoCover = createVideoCoverCache();
  const imagePreview = createImagePreviewCache();
  const cdn = previewCdn(oss?.bucket);
  const deliveryOrigins = [
    ...new Set(
      [oss?.deliveryOrigin, importStorage?.deliveryOrigin, cdn?.origin].filter(
        (origin): origin is string => !!origin,
      ),
    ),
  ];
  // The deployed service accepts requests only from a local reverse proxy.
  app.set('trust proxy', 'loopback');
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'blob:', 'data:', ...deliveryOrigins],
          mediaSrc: ["'self'", 'blob:', ...deliveryOrigins],
          connectSrc: ["'self'"],
          objectSrc: ["'none'"],
          frameSrc: ["'self'", ...deliveryOrigins],
          frameAncestors: ["'self'"],
          upgradeInsecureRequests: config.production ? [] : null,
        },
      },
      crossOriginEmbedderPolicy: false,
    }),
  );
  // Large multi-select metadata also includes the full generated name in ERP saves.
  app.use('/api/admin/mall-products', express.json({limit:'128kb'}));
  app.use('/api/admin/assets', express.json({ limit: '512kb' }));
  app.use(express.json({ limit: '64kb' }));
  app.use('/api', protectOrigin);
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'private, no-store');
    next();
  });
  mountViewerAuth(app, emailSender);
  mountSelections(app);
  app.use(['/api/assets', '/api/catalog', '/media', '/demo'], requireViewer);
  mountBatchDownloads(app, readStorage);
  app.get('/api/health', (_req, res) => res.json({ ok: true }));
  app.get('/api/auth/session', (req, res) =>
    res.json({ authenticated: isAdmin(req), username: isAdmin(req) ? config.username : null }),
  );
  app.post(
    '/api/auth/login',
    rateLimit({
      windowMs: 15 * 60_000,
      limit: 15,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      message: { message: '登录尝试过多，请稍后重试' },
    }),
    (req, res) => {
      if (!config.password || !config.secret) {
        res.status(503).json({ message: '管理员尚未配置，请先运行 npm run setup' });
        return;
      }
      if (
        typeof req.body?.username !== 'string' ||
        typeof req.body?.password !== 'string' ||
        !equal(req.body.username, config.username) ||
        !equal(req.body.password, config.password)
      ) {
        res.status(401).json({ message: '账号或密码不正确' });
        return;
      }
      res.cookie('grx_session', makeSession(), {
        httpOnly: true,
        secure: config.production,
        sameSite: 'strict',
        maxAge: 8 * 60 * 60_000,
        path: '/',
      });
      res.json({ username: config.username });
    },
  );
  app.post('/api/auth/logout', (_req, res) => {
    res.clearCookie('grx_session', { path: '/' });
    res.json({ ok: true });
  });
  app.get('/api/catalog/products', async (_req, res) => {
    res.json(await productCards());
  });
  app.get('/api/catalog', async (req, res) => {
    const base = filters(req.query);
    const [totals] = await query(
      `SELECT COUNT(*) AS total, SUM(CASE WHEN kind='image' THEN 1 ELSE 0 END) AS images, SUM(CASE WHEN kind='video' THEN 1 ELSE 0 END) AS videos, SUM(demo) AS demos FROM assets${base.where}`,
      base.params,
    );
    const groups: Record<string, unknown> = {};
    for (const field of categoryFields) {
      const tag = tagSql(field, 'tag');
      groups[field === 'series' ? 'series' : `${field}s`] = await query(
        `SELECT ${tag.value} AS name, COUNT(DISTINCT assets.id) AS count FROM assets JOIN ${tag.table}${base.where} AND ${tag.value} <> '' GROUP BY ${tag.value} ORDER BY name`,
        base.params,
      );
    }
    res.json({
      ...groups,
      total: Number(totals!.total),
      images: Number(totals!.images || 0),
      videos: Number(totals!.videos || 0),
      demo: Number(totals!.demos) > 0,
    });
  });
  async function list(req: express.Request, res: express.Response, admin = false) {
    const { where, params } = filters(req.query, admin);
    const page = Math.max(1, Math.min(100000, Math.floor(Number(req.query.page) || 1)));
    const pageSize = Math.max(1, Math.min(50, Math.floor(Number(req.query.pageSize) || 12)));
    const [count] = await query(`SELECT COUNT(*) AS total FROM assets${where}`, params);
    const order = req.query.sort === 'name' ? 'name ASC' : 'createdAt DESC, id ASC';
    const rows = await query(
      `SELECT * FROM assets${where} ORDER BY ${order} LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`,
      params,
    );
    res.json({ items: rows.map(toAsset), total: Number(count!.total), page, pageSize });
  }
  app.get('/api/assets', (req, res) => list(req, res));
  app.get('/api/admin/assets', requireAdmin, (req, res) => list(req, res, true));
  app.post('/api/admin/assets/publish-all', requireAdmin, async (req, res) => {
    const published = await execute(
      "UPDATE assets SET status='published', operatorName=?, updatedAt=? WHERE status='draft'",
      [requestOperator(req), new Date().toISOString()],
    );
    res.json({ published });
  });
  mountOssImport(app, importStorage);
  app.get('/api/admin/metadata-options', requireAdmin, async (_req, res) => {
    // Include off-shelf assets, but exclude demonstration records from dictionary suggestions.
    const options: Record<string, string[]> = {};
    for (const field of tagFields) {
      if (field === 'series') {
        options[field] = [...metadataOptions.series!];
        continue;
      }
      const tag = tagSql(field, 'tag');
      const rows = await query(
        `SELECT DISTINCT ${tag.value} AS value FROM assets JOIN ${tag.table} WHERE assets.demo=0 AND TRIM(${tag.value}) <> '' ORDER BY value`,
      );
      options[field] = [
        ...new Set([...(metadataOptions[field] || []), ...rows.map((row) => String(row.value))]),
      ];
    }
    for (const field of ['sku', 'platform', 'creator']) {
      const rows = await query(
        `SELECT DISTINCT ${field} AS value FROM assets WHERE demo=0 AND TRIM(${field}) <> '' ORDER BY ${field}`,
      );
      options[field] = rows.map((row) => String(row.value));
    }
    res.json(options);
  });
  app.get('/api/admin/stats', requireAdmin, async (_req, res) => {
    const [row] = await query(
      "SELECT COUNT(*) AS total, SUM(CASE WHEN status='published' THEN 1 ELSE 0 END) AS published, SUM(CASE WHEN status='draft' THEN 1 ELSE 0 END) AS drafts, SUM(size) AS bytes FROM assets",
    );
    res.json({
      total: Number(row!.total),
      published: Number(row!.published || 0),
      drafts: Number(row!.drafts || 0),
      bytes: Number(row!.bytes || 0),
    });
  });
  async function downloadableAsset(req: express.Request) {
    const [row] = await query('SELECT * FROM assets WHERE id = ?', [String(req.params.id)]);
    if (!row || (row.status !== 'published' && !isAdmin(req))) {
      throw new MediaStorageError(404, '素材不存在或已下架');
    }
    if (row.demo || !row.filename) {
      throw new MediaStorageError(400, '演示素材不包含原始文件，请先上传真实素材');
    }
    return row;
  }
  app.get('/api/assets/:id/download-link', async (req, res) => {
    const row = await downloadableAsset(req);
    let url = `/api/assets/${encodeURIComponent(row.id)}/download`;
    if (row.ossKey) {
      const storage = readStorage(row.ossBucket);
      // Only read metadata here. Large originals go directly to the browser download manager.
      const file = await storage.read(row.ossKey, { head: true });
      file.stream?.destroy();
      if (file.status < 200 || file.status >= 300)
        throw new MediaStorageError(502, '原文件暂时无法访问，请稍后重试');
      if (storage.signedUrl)
        url = await storage.signedUrl(row.ossKey, {
          mime: row.mime,
          downloadName: assetDownloadName(row),
        });
    } else {
      const file = await stat(path.join(config.uploadDir, path.basename(row.filename))).catch(
        (error: NodeJS.ErrnoException) => {
          if (error.code === 'ENOENT') throw new MediaStorageError(404, '原文件不存在');
          throw error;
        },
      );
      if (!file.isFile()) throw new MediaStorageError(404, '原文件不存在');
    }
    // Refresh well before the one-hour OSS signature expires. Never cache signed URLs.
    res.json({ url, filename: assetDownloadName(row), refreshAfterSeconds: 300 });
  });
  app.get('/api/assets/:id/download', async (req, res) => {
    const row = await downloadableAsset(req);
    if (row.ossKey) {
      const storage = readStorage(row.ossBucket);
      if (storage.signedUrl && req.method === 'GET') {
        res.set('Referrer-Policy', 'no-referrer').redirect(
          302,
          await storage.signedUrl(row.ossKey, {
            mime: row.mime,
            downloadName: assetDownloadName(row),
          }),
        );
        return;
      }
      await sendOssFile(storage, req, res, row.ossKey, row.mime, assetDownloadName(row));
    } else {
      res.download(
        path.join(config.uploadDir, path.basename(row.filename)),
        assetDownloadName(row),
      );
    }
  });
  app.get('/api/assets/:id/rendition/:type', async (req, res) => {
    const row = await downloadableAsset(req);
    const file = renditionFiles(row.kind).find((name) => name.split('.')[0] === req.params.type);
    if (!file || !row.previewSet || !oss || row.previewBucket !== oss.bucket) {
      res.sendStatus(404);
      return;
    }
    const mime = renditionMime(file);
    const key = renditionKey(row.previewSet, file);
    if (req.method === 'GET' && (cdn || oss.signedUrl)) {
      const url = cdn ? cdn.url(row.previewSet, file) : await oss.signedUrl!(key, { mime });
      res.set('Referrer-Policy', 'no-referrer').redirect(302, url);
      return;
    }
    await sendOssFile(oss, req, res, key, mime);
  });
  app.get('/api/assets/:id/cover', async (req, res) => {
    const [row] = await query('SELECT * FROM assets WHERE id = ?', [String(req.params.id)]);
    if (
      !row ||
      row.kind !== 'video' ||
      !row.ossKey ||
      (row.status !== 'published' && !isAdmin(req))
    ) {
      res.status(404).json({ message: '视频不存在或已下架' });
      return;
    }
    const storage = readStorage(row.ossBucket);
    if (storage.signedUrl && req.method === 'GET') {
      res
        .set('Referrer-Policy', 'no-referrer')
        .redirect(302, await storage.signedUrl(row.ossKey, { mime: 'image/jpeg', snapshot: true }));
      return;
    }
    const image = await videoCover(storage, row.ossKey);
    res.type('image/jpeg').set('Cache-Control', 'private, no-store').send(image);
  });
  app.get('/api/assets/:id/preview', async (req, res) => {
    const size = req.query.size ?? 'detail';
    if (size !== 'card' && size !== 'detail') {
      res.status(400).json({ message: '图片预览尺寸无效' });
      return;
    }
    const [row] = await query('SELECT * FROM assets WHERE id = ?', [String(req.params.id)]);
    if (
      !row ||
      row.kind !== 'image' ||
      !row.ossKey ||
      (row.status !== 'published' && !isAdmin(req))
    ) {
      res.status(404).json({ message: '图片不存在或已下架' });
      return;
    }
    const storage = readStorage(row.ossBucket);
    if (storage.signedUrl && req.method === 'GET') {
      res
        .set('Referrer-Policy', 'no-referrer')
        .redirect(302, await storage.signedUrl(row.ossKey, { mime: 'image/webp', preview: size }));
      return;
    }
    const image = await imagePreview(storage, row.ossKey, size);
    res.type('image/webp').set('Cache-Control', 'private, no-store').send(image);
  });
  app.get('/api/assets/:id', async (req, res) => {
    const [row] = await query('SELECT * FROM assets WHERE id = ?', [String(req.params.id)]);
    if (!row || (row.status !== 'published' && !isAdmin(req))) {
      res.status(404).json({ message: '素材不存在或已下架' });
      return;
    }
    res.json(toAsset(row));
  });
  // File access observes publication status as well as the metadata APIs.
  app.get('/media/:filename', async (req, res) => {
    const filename = String(req.params.filename);
    if (path.basename(filename) !== filename) {
      res.sendStatus(404);
      return;
    }
    const [row] = await query('SELECT * FROM assets WHERE filename = ? OR coverFilename = ?', [
      filename,
      filename,
    ]);
    if (!row || (row.status !== 'published' && !isAdmin(req))) {
      res.sendStatus(404);
      return;
    }
    res.setHeader('Cache-Control', 'private, no-store');
    const isCover = filename === row.coverFilename;
    const inlineName = isCover ? undefined : assetDownloadName(row);
    if (inlineName) {
      res.attachment(inlineName);
      res.set(
        'Content-Disposition',
        res.get('Content-Disposition')!.replace(/^attachment/, 'inline'),
      );
    }
    if (row.ossKey) {
      const key = isCover ? row.ossCoverKey : row.ossKey;
      if (!key) {
        res.sendStatus(404);
        return;
      }
      const mime = isCover
        ? { '.jpg': 'image/jpeg', '.png': 'image/png', '.gif': 'image/gif', '.webp': 'image/webp' }[
            path.extname(filename)
          ] || 'application/octet-stream'
        : row.mime;
      const storage = readStorage(row.ossBucket);
      if (storage.signedUrl && req.method === 'GET') {
        res
          .set('Referrer-Policy', 'no-referrer')
          .redirect(302, await storage.signedUrl(key, { mime, inlineName }));
        return;
      }
      await sendOssFile(storage, req, res, key, mime);
    } else {
      res.sendFile(path.join(config.uploadDir, filename));
    }
  });
  const upload = multer({
    storage: multer.diskStorage({
      destination: config.uploadDir,
      filename: (_req, _file, cb) => cb(null, `${randomUUID()}.pending`),
    }),
    limits: { fileSize: config.maxBytes, files: 2, fields: 32, fieldSize: 32 * 1024 },
  });
  app.post(
    '/api/admin/assets',
    requireAdmin,
    rateLimit({ windowMs: 60_000, limit: 30, message: { message: '上传过于频繁，请稍后重试' } }),
    (req, res, next) => {
      upload.fields([
        { name: 'file', maxCount: 1 },
        { name: 'cover', maxCount: 1 },
      ])(req, res, async (error) => {
        const files = Object.values(
          (req.files || {}) as Record<string, Express.Multer.File[]>,
        ).flat();
        const localFiles: string[] = [];
        const ossKeys: string[] = [];
        const id = randomUUID();
        let insertAttempted = false,
          saved = false;
        try {
          if (error) throw error;
          const metadata: Record<string, string> = {
            ...assetMetadata(req.body),
            operatorName: requestOperator(req),
          };
          const file = files.find((f) => f.fieldname === 'file');
          const cover = files.find((f) => f.fieldname === 'cover');
          if (!file) throw new Error('请选择图片或视频文件');
          const inspect = async (f: Express.Multer.File) => {
            const handle = await open(f.path, 'r');
            try {
              const bytes = Buffer.alloc(4096);
              const read = await handle.read(bytes, 0, bytes.length, 0);
              return detectMedia(bytes.subarray(0, read.bytesRead));
            } finally {
              await handle.close();
            }
          };
          const detected = await inspect(file);
          if (!detected || detected.kind !== metadata.kind)
            throw new Error('文件内容与素材类型不符，仅支持 JPG、PNG、GIF、WebP、MP4、MOV 和 WebM');
          const detectedCover = cover ? await inspect(cover) : null;
          if (
            cover &&
            (!detectedCover || detectedCover.kind !== 'image' || cover.size > 10 * 1024 * 1024)
          ) {
            throw new Error('封面必须为不超过 10MB 的图片');
          }
          async function saveFile(
            input: Express.Multer.File,
            media: NonNullable<ReturnType<typeof detectMedia>>,
            folder: string,
          ) {
            const filename = `${randomUUID()}${media.extension}`;
            if (uploadStorage) {
              const key = `ERP/${folder}/${filename}`;
              ossKeys.push(key);
              await uploadStorage.put(key, input.path, media.mime);
              return { filename, key };
            }
            const target = path.join(config.uploadDir, filename);
            localFiles.push(target);
            await rename(input.path, target);
            return { filename, key: null };
          }
          const original = await saveFile(
            file,
            detected,
            detected.kind === 'image' ? 'Images' : 'Videos',
          );
          const poster =
            cover && detectedCover ? await saveFile(cover, detectedCover, 'Covers') : null;
          const now = new Date().toISOString();
          const originalName = Buffer.from(file.originalname, 'latin1')
            .toString('utf8')
            .slice(0, 255);
          const row = {
            id,
            ...metadata,
            name: assetDisplayName(metadata, metadata.name || originalAssetStem(originalName)),
            filename: original.filename,
            coverFilename: poster?.filename ?? null,
            originalName,
            mime: detected.mime,
            size: file.size,
            demo: 0,
            createdAt: now,
            updatedAt: now,
            ossBucket: uploadStorage?.bucket ?? null,
            ossKey: original.key,
            ossCoverKey: poster?.key ?? null,
          };
          const columns = Object.keys(row);
          insertAttempted = true;
          await execute(
            `INSERT INTO assets (${columns.join(',')}) VALUES (${columns.map(() => '?').join(',')})`,
            Object.values(row),
          );
          saved = true;
          res.status(201).json(toAsset(row));
        } catch (err) {
          // A lost database response can leave the insert committed. Preserve files until its outcome is known.
          const canClean =
            !saved &&
            (!insertAttempted ||
              (await query('SELECT id FROM assets WHERE id=?', [id]).then(
                (rows) => !rows.length,
                () => false,
              )));
          if (canClean) {
            await Promise.allSettled(localFiles.map((p) => unlink(p)));
            if (uploadStorage)
              await Promise.allSettled(ossKeys.map((key) => uploadStorage.remove(key)));
          }
          next(err);
        } finally {
          await Promise.allSettled(files.map((f) => unlink(f.path)));
        }
      });
    },
  );
  app.patch('/api/admin/assets/:id', requireAdmin, async (req, res) => {
    const id = String(req.params.id);
    const [old] = await query('SELECT * FROM assets WHERE id=?', [id]);
    if (!old) {
      res.status(404).json({ message: '素材不存在' });
      return;
    }
    const values = assetMetadata(req.body, old);
    if (values.kind !== old.kind) {
      res.status(400).json({ message: '已上传素材不支持修改文件类型' });
      return;
    }
    const updated = {
      ...values,
      ...(values.name !== old.name && old.legacyName == null ? { legacyName: old.name } : {}),
      operatorName: requestOperator(req),
      updatedAt: new Date().toISOString(),
    };
    await execute(
      `UPDATE assets SET ${Object.keys(updated)
        .map((field) => `${field}=?`)
        .join(',')} WHERE id=?`,
      [...Object.values(updated), id],
    );
    const [row] = await query('SELECT * FROM assets WHERE id=?', [id]);
    res.json(toAsset(row!));
  });
  app.delete('/api/admin/assets/:id', requireAdmin, async (req, res) => {
    const id = String(req.params.id),
      [row] = await query('SELECT * FROM assets WHERE id=?', [id]);
    if (!row) {
      res.status(404).json({ message: '素材不存在' });
      return;
    }
    const ownedStorage =
      row.ossKey && !row.ossImportIdentity ? requireOss(oss, row.ossBucket) : undefined;
    await execute('DELETE FROM assets WHERE id=?', [id]);
    if (oss) await removeRenditions(oss, row);
    if (ownedStorage) {
      await Promise.allSettled(
        [row.ossKey, row.ossCoverKey].filter(Boolean).map((key) => ownedStorage.remove(key)),
      );
    } else if (!row.ossKey) {
      await Promise.allSettled(
        [row.filename, row.coverFilename]
          .filter(Boolean)
          .map((f) => unlink(path.join(config.uploadDir, path.basename(f)))),
      );
    }
    res.json({ ok: true });
  });
  app.use('/api', (_req, res) => res.status(404).json({ message: '接口不存在' }));
  app.use(express.static(path.resolve('public')));
  if (existsSync(path.resolve('dist/index.html'))) {
    app.use(express.static(path.resolve('dist')));
    app.get('/{*splat}', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.resolve('dist/index.html'));
    });
  }
  app.use(
    (err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
      if (res.destroyed) return;
      if (res.headersSent) {
        next(err);
        return;
      }
      if (err instanceof MediaStorageError || err instanceof EmailCodeError) {
        res.status(err.status).json({ message: err.message });
        return;
      }
      if (err instanceof z.ZodError) {
        res.status(400).json({ message: err.issues[0]?.message || '参数有误' });
        return;
      }
      if (err instanceof multer.MulterError) {
        res.status(400).json({
          message:
            err.code === 'LIMIT_FILE_SIZE'
              ? `文件不能超过 ${config.maxBytes / 1024 / 1024}MB`
              : '上传文件数量或格式不正确',
        });
        return;
      }
      const message = err instanceof Error ? err.message : '请求失败';
      if (/请选择|文件内容|封面必须/.test(message)) {
        res.status(400).json({ message });
        return;
      }
      console.error(err);
      res.status(500).json({ message: '服务暂时不可用，请稍后重试' });
    },
  );
  return app;
}
