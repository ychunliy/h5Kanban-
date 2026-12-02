import OSS from 'ali-oss';
import type { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { Request, Response } from 'express';
import { config } from './config.js';

export interface OssObject {
  key: string;
  size: number;
}

interface ObjectResponse {
  status: number;
  headers: Record<string, string | undefined>;
  stream?: Readable;
}

export interface OssReader {
  bucket: string;
  list(
    prefix: string,
    cursor?: string,
  ): Promise<{ objects: OssObject[]; nextCursor: string | null }>;
  read(key: string, options: { head: boolean; range?: string }): Promise<ObjectResponse>;
}

export interface OssStorage extends OssReader {
  put(key: string, filename: string, mime: string): Promise<void>;
  remove(key: string): Promise<void>;
}

export class MediaStorageError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function ossRequest<T>(operation: string, run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    const { status, code, requestId } = error as {
      status?: number;
      code?: string;
      requestId?: string;
    };
    // SDK errors can carry request headers. Log only the fields needed to trace a failure.
    console.error('OSS request failed', { operation, status, code, requestId });
    if (operation === 'read') {
      if (code === 'NoSuchKey' || status === 404)
        throw new MediaStorageError(404, 'OSS 文件不存在');
      if (status === 416) throw new MediaStorageError(416, '请求的文件范围无效');
      if (code === 'InvalidObjectState')
        throw new MediaStorageError(409, 'OSS 文件处于归档状态，请恢复后重试');
    }
    if (code === 'PublicEndpointForbidden')
      throw new MediaStorageError(
        502,
        '当前 OSS 公网地址受限，请配置桶绑定的自定义域名或同地域内网地址',
      );
    if (status === 403)
      throw new MediaStorageError(502, 'OSS 拒绝访问，请检查服务端凭据和 RAM 权限');
    throw new MediaStorageError(502, 'OSS 请求失败，请检查存储配置和网络');
  }
}

export function configuredOss(): OssStorage | undefined {
  if (config.mediaStorage !== 'local' && config.mediaStorage !== 'oss') {
    throw new Error('MEDIA_STORAGE must be local or oss');
  }
  const bucket = process.env.OSS_BUCKET;
  const accessKeyId = process.env.OSS_ACCESS_KEY_ID;
  const accessKeySecret = process.env.OSS_ACCESS_KEY_SECRET;
  if (!bucket || !accessKeyId || !accessKeySecret) {
    if (config.mediaStorage === 'oss')
      throw new Error('OSS_BUCKET, OSS_ACCESS_KEY_ID and OSS_ACCESS_KEY_SECRET are required');
    return;
  }
  return writableStorage(
    new OSS({
      bucket,
      region: process.env.OSS_REGION || 'oss-cn-guangzhou',
      endpoint: process.env.OSS_ENDPOINT || undefined,
      cname: process.env.OSS_CNAME === 'true',
      accessKeyId,
      accessKeySecret,
      secure: true,
      authorizationV4: true,
    }),
    bucket,
  );
}

// The import client exposes no upload or delete methods, even when credentials allow them.
export function configuredOssImport(fallback?: OssReader): OssReader | undefined {
  const bucket = process.env.OSS_IMPORT_BUCKET;
  if (!bucket) return fallback;
  const ownCredentials = Boolean(
    process.env.OSS_IMPORT_ACCESS_KEY_ID || process.env.OSS_IMPORT_ACCESS_KEY_SECRET,
  );
  const accessKeyId = ownCredentials
    ? process.env.OSS_IMPORT_ACCESS_KEY_ID
    : process.env.OSS_ACCESS_KEY_ID;
  const accessKeySecret = ownCredentials
    ? process.env.OSS_IMPORT_ACCESS_KEY_SECRET
    : process.env.OSS_ACCESS_KEY_SECRET;
  if (!accessKeyId || !accessKeySecret)
    throw new Error('OSS import requires a complete AccessKey ID and secret pair');
  const client = new OSS({
    bucket,
    region: process.env.OSS_IMPORT_REGION || process.env.OSS_REGION || 'oss-cn-guangzhou',
    // A custom endpoint can be bound to the upload bucket, so do not reuse it for imports.
    endpoint: process.env.OSS_IMPORT_ENDPOINT || undefined,
    cname: process.env.OSS_IMPORT_CNAME === 'true',
    accessKeyId,
    accessKeySecret,
    secure: true,
    authorizationV4: true,
  });
  return readOnlyImportSource(objectReader(client, bucket));
}

export function readOnlyImportSource(storage: OssReader): OssReader {
  return {
    bucket: storage.bucket,
    async list(prefix, cursor) {
      if (prefix !== 'Images/' && prefix !== 'Videos/')
        throw new MediaStorageError(400, '仅允许导入 Images/ 和 Videos/');
      return storage.list(prefix, cursor);
    },
    async read(key, options) {
      if (!key.startsWith('Images/') && !key.startsWith('Videos/'))
        throw new MediaStorageError(404, '素材不在允许读取的 OSS 目录中');
      return storage.read(key, options);
    },
  };
}

function objectReader(client: OSS, bucket: string): OssReader {
  return {
    bucket,
    async list(prefix, cursor) {
      const page = await ossRequest('list', () =>
        client.listV2({
          prefix,
          'continuation-token': cursor,
          'max-keys': 200,
          'encoding-type': 'url',
        }),
      );
      const nextCursor =
        page.isTruncated && page.nextContinuationToken
          ? decodeURIComponent(page.nextContinuationToken)
          : null;
      if (page.isTruncated && (!nextCursor || nextCursor === cursor)) {
        throw new MediaStorageError(502, 'OSS 文件列表分页异常，请重试');
      }
      return {
        objects: (page.objects || []).map((object) => ({
          key: decodeURIComponent(object.name),
          size: object.size,
        })),
        nextCursor,
      };
    },
    async read(key, { head, range }) {
      const headers = range ? { Range: range, 'x-oss-range-behavior': 'standard' } : undefined;
      const result = await ossRequest<OSS.HeadObjectResult | OSS.GetStreamResult>('read', () =>
        head ? client.head(key) : client.getStream(key, { headers }),
      );
      return {
        status: result.res.status,
        headers: result.res.headers as ObjectResponse['headers'],
        stream: 'stream' in result ? result.stream : undefined,
      };
    },
  };
}

function writableStorage(client: OSS, bucket: string): OssStorage {
  return {
    ...objectReader(client, bucket),
    async put(key, filename, mime) {
      await ossRequest('upload', () => client.put(key, filename, { mime, timeout: 5 * 60_000 }));
    },
    async remove(key) {
      await ossRequest('delete', () => client.delete(key));
    },
  };
}

export function requireOss<T extends OssReader>(storage: T | undefined, bucket?: string): T {
  if (!storage || (bucket && storage.bucket !== bucket)) {
    throw new MediaStorageError(503, '素材服务尚未配置对应的 OSS 存储，请检查服务器配置');
  }
  return storage;
}

export async function sendOssFile(
  storage: OssReader,
  req: Request,
  res: Response,
  key: string,
  mime: string,
  downloadName?: string,
) {
  const head = req.method === 'HEAD';
  const range =
    !head && req.headers.range && /^bytes=(?:\d+-\d*|-\d+)$/.test(req.headers.range)
      ? req.headers.range
      : undefined;
  const file = await storage.read(key, { head, range });
  if (res.destroyed) {
    file.stream?.destroy();
    return;
  }
  if (!head && !file.stream) throw new MediaStorageError(502, 'OSS 未返回文件内容');
  if (downloadName) res.attachment(downloadName);
  res.type(mime).status(file.status).set('Accept-Ranges', 'bytes');
  for (const name of ['content-length', 'content-range']) {
    const value = file.headers[name];
    if (value) res.set(name, value);
  }
  if (head) {
    res.end();
    return;
  }
  await pipeline(file.stream!, res);
}
