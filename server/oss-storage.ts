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

export type ImagePreviewSize = 'card' | 'detail';
export interface MediaDeliveryOptions {
  mime: string;
  downloadName?: string;
  inlineName?: string;
  preview?: ImagePreviewSize;
  snapshot?: boolean;
}

export function imagePreviewProcess(size: ImagePreviewSize) {
  return size === 'card'
    ? 'image/resize,m_lfit,w_480,h_480,limit_1/quality,q_75/format,webp'
    : 'image/resize,m_lfit,w_1440,h_1440,limit_1/quality,q_85/format,webp';
}

export interface OssReader {
  bucket: string;
  list(
    prefix: string,
    cursor?: string,
  ): Promise<{ objects: OssObject[]; nextCursor: string | null }>;
  read(key: string, options: { head: boolean; range?: string }): Promise<ObjectResponse>;
  snapshot?(key: string): Promise<ObjectResponse>;
  preview?(key: string, size: ImagePreviewSize): Promise<ObjectResponse>;
  deliveryOrigin?: string;
  signedUrl?(key: string, options: MediaDeliveryOptions): Promise<string>;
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
    {
      bucket,
      region: process.env.OSS_REGION || 'oss-cn-guangzhou',
      endpoint: process.env.OSS_ENDPOINT || undefined,
      cname: process.env.OSS_CNAME === 'true',
      accessKeyId,
      accessKeySecret,
      secure: true,
      authorizationV4: true,
    },
    bucket,
    process.env.OSS_PUBLIC_ENDPOINT,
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
  const options: OSS.Options = {
    bucket,
    region: process.env.OSS_IMPORT_REGION || process.env.OSS_REGION || 'oss-cn-guangzhou',
    // A custom endpoint can be bound to the upload bucket, so do not reuse it for imports.
    endpoint: process.env.OSS_IMPORT_ENDPOINT || undefined,
    cname: process.env.OSS_IMPORT_CNAME === 'true',
    accessKeyId,
    accessKeySecret,
    secure: true,
    authorizationV4: true,
  };
  return readOnlyImportSource(
    configuredReader(options, bucket, process.env.OSS_IMPORT_PUBLIC_ENDPOINT),
  );
}

export function readOnlyImportSource(storage: OssReader): OssReader {
  const checkKey = (key: string) => {
    if (!key.startsWith('Images/') && !key.startsWith('Videos/'))
      throw new MediaStorageError(404, '素材不在允许读取的 OSS 目录中');
  };
  return {
    bucket: storage.bucket,
    deliveryOrigin: storage.deliveryOrigin,
    async list(prefix, cursor) {
      if (prefix !== 'Images/' && prefix !== 'Videos/')
        throw new MediaStorageError(400, '仅允许导入 Images/ 和 Videos/');
      return storage.list(prefix, cursor);
    },
    async read(key, options) {
      checkKey(key);
      return storage.read(key, options);
    },
    ...(storage.snapshot && {
      async snapshot(key: string) {
        checkKey(key);
        return storage.snapshot!(key);
      },
    }),
    ...(storage.preview && {
      async preview(key: string, size: ImagePreviewSize) {
        checkKey(key);
        return storage.preview!(key, size);
      },
    }),
    ...(storage.signedUrl && {
      async signedUrl(key: string, options: MediaDeliveryOptions) {
        checkKey(key);
        return storage.signedUrl!(key, options);
      },
    }),
  };
}

export function configuredReader(
  options: OSS.Options,
  bucket: string,
  publicEndpoint?: string,
): OssReader {
  // Browser URLs must use a public HTTPS endpoint, even if server reads use an internal endpoint.
  const endpoint =
    publicEndpoint ||
    options.endpoint?.replace('-internal.', '.') ||
    `https://${options.region || 'oss-cn-guangzhou'}.aliyuncs.com`;
  const parsed = new URL(endpoint.includes('://') ? endpoint : `https://${endpoint}`);
  if (
    parsed.protocol !== 'https:' ||
    parsed.username ||
    parsed.password ||
    parsed.search ||
    parsed.hash ||
    (parsed.pathname !== '/' && parsed.pathname !== '') ||
    parsed.hostname.includes('-internal.')
  )
    throw new Error('OSS public endpoint must be a public HTTPS origin');
  const signer = new OSS({ ...options, endpoint: parsed.origin, secure: true });
  const origin = new URL(signer.signatureUrl('origin-check')).origin;
  return objectReader(new OSS(options), bucket, { client: signer, origin });
}

export function objectReader(
  client: OSS,
  bucket: string,
  delivery?: { client: OSS; origin: string },
): OssReader {
  return {
    bucket,
    ...(delivery && {
      deliveryOrigin: delivery.origin,
      async signedUrl(key: string, options: MediaDeliveryOptions) {
        const queries: Record<string, string> = {
          // OSS rejects response-content-type on GET requests (0017-00000902).
          // Use the object's upload metadata or the processing result's content type.
          'response-cache-control': 'private, no-store',
          'x-oss-range-behavior': 'standard',
        };
        const filename = options.downloadName || options.inlineName;
        if (filename) {
          const name = filename.replace(/[\r\n]/g, '').slice(0, 240);
          const fallback = name.replace(/[^a-zA-Z0-9._ -]/g, '_') || 'download';
          const encoded = encodeURIComponent(name).replace(
            /[!'()*]/g,
            (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
          );
          queries['response-content-disposition'] =
            `${options.downloadName ? 'attachment' : 'inline'}; filename="${fallback}"; filename*=UTF-8''${encoded}`;
        } else queries['response-content-disposition'] = 'inline';
        if (options.preview) queries['x-oss-process'] = imagePreviewProcess(options.preview);
        else if (options.snapshot)
          queries['x-oss-process'] = 'video/snapshot,t_0,f_jpg,w_480,m_fast';
        return ossRequest('sign', () =>
          delivery.client.signatureUrlV4(
            'GET',
            options.preview || options.snapshot ? 300 : 3600,
            { queries },
            key,
          ),
        );
      },
    }),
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
    async preview(key, size) {
      // Fixed presets prevent requests from initiating arbitrary OSS processing jobs.
      const process = imagePreviewProcess(size);
      const result = await ossRequest('preview', () =>
        client.getStream(key, { process, timeout: 20_000 }),
      );
      return {
        status: result.res.status,
        headers: result.res.headers as ObjectResponse['headers'],
        stream: result.stream,
      };
    },
    async snapshot(key) {
      const result = await ossRequest('snapshot', () =>
        client.getStream(key, {
          process: 'video/snapshot,t_0,f_jpg,w_480,m_fast',
          timeout: 20_000,
        }),
      );
      return {
        status: result.res.status,
        headers: result.res.headers as ObjectResponse['headers'],
        stream: result.stream,
      };
    },
  };
}

function writableStorage(
  options: OSS.Options,
  bucket: string,
  publicEndpoint?: string,
): OssStorage {
  const client = new OSS(options);
  return {
    ...configuredReader(options, bucket, publicEndpoint),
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
  const disconnect = () => file.stream?.destroy();
  res.once('close', disconnect);
  try {
    await pipeline(file.stream!, res);
  } finally {
    res.off('close', disconnect);
  }
}
