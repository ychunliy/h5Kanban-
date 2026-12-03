import type { Readable } from 'node:stream';
import { MediaStorageError } from './oss-storage.js';

interface PreviewFile {
  status: number;
  stream?: Readable;
}

// Each caller checks access before consulting this bounded server-side cache.
export function createPreviewCache(options: {
  maxBytes: number;
  maxEntries: number;
  validate: (data: Buffer) => boolean;
  label: string;
}) {
  const cache = new Map<string, { data: Buffer; expires: number }>();
  const pending = new Map<string, Promise<Buffer>>();
  let bytes = 0;
  let active = 0;
  const waiting: (() => void)[] = [];
  const acquire = async () => {
    if (active < 4) active++;
    else await new Promise<void>((resolve) => waiting.push(resolve));
  };
  const release = () => {
    const next = waiting.shift();
    if (next) next();
    else active--;
  };
  return async (identity: string, load: () => Promise<PreviewFile>): Promise<Buffer> => {
    const existing = cache.get(identity);
    if (existing && existing.expires > Date.now()) return existing.data;
    if (existing) {
      bytes -= existing.data.length;
      cache.delete(identity);
    }
    const inFlight = pending.get(identity);
    if (inFlight) return inFlight;
    if (pending.size >= 64) throw new MediaStorageError(503, `${options.label}处理中，请稍后重试`);
    const operation = (async () => {
      await acquire();
      try {
        const file = await load();
        if (file.status !== 200 || !file.stream) {
          file.stream?.destroy();
          throw new MediaStorageError(502, `${options.label}生成失败`);
        }
        const chunks: Buffer[] = [];
        let length = 0;
        const timer = setTimeout(
          () => file.stream!.destroy(new Error('Media preview timeout')),
          20_000,
        );
        try {
          for await (const chunk of file.stream) {
            const buffer = Buffer.from(chunk);
            length += buffer.length;
            if (length > 2 * 1024 * 1024)
              throw new MediaStorageError(502, `${options.label}文件过大`);
            chunks.push(buffer);
          }
        } finally {
          clearTimeout(timer);
          file.stream.destroy();
        }
        const data = Buffer.concat(chunks);
        if (!options.validate(data))
          throw new MediaStorageError(502, `OSS 未返回有效的${options.label}`);
        while (bytes + data.length > options.maxBytes || cache.size >= options.maxEntries) {
          const oldest = cache.keys().next().value;
          if (!oldest) break;
          bytes -= cache.get(oldest)!.data.length;
          cache.delete(oldest);
        }
        cache.set(identity, { data, expires: Date.now() + 10 * 60_000 });
        bytes += data.length;
        return data;
      } finally {
        release();
      }
    })();
    pending.set(identity, operation);
    try {
      return await operation;
    } finally {
      pending.delete(identity);
    }
  };
}
