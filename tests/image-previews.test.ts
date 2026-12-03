import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import type OSS from 'ali-oss';
import { objectReader, type OssReader } from '../server/oss-storage.js';
import { createImagePreviewCache } from '../server/image-previews.js';

test('image previews use fixed OSS resizing presets without reading the original', async () => {
  const calls: OSS.GetStreamOptions[] = [];
  const storage = objectReader(
    {
      async getStream(_key: string, options: OSS.GetStreamOptions) {
        calls.push(options);
        return { res: { status: 200, headers: {} }, stream: Readable.from('preview') };
      },
    } as OSS,
    'source',
  );
  for (const size of ['card', 'detail'] as const) {
    const result = await storage.preview!('Images/test.jpeg', size);
    result.stream!.destroy();
  }
  assert.deepEqual(
    calls.map((call) => call.process),
    [
      'image/resize,m_lfit,w_480,h_480,limit_1/quality,q_75/format,webp',
      'image/resize,m_lfit,w_1440,h_1440,limit_1/quality,q_85/format,webp',
    ],
  );
});

test('preview cache separates sizes and buckets, deduplicates and rejects oversized or invalid responses', async () => {
  const cached = createImagePreviewCache();
  let calls = 0;
  const storage: OssReader = {
    bucket: 'source',
    list: async () => ({ objects: [], nextCursor: null }),
    read: async () => {
      throw new Error('Must not read the original');
    },
    async preview(key) {
      calls++;
      const data =
        key === 'oversized'
          ? Buffer.alloc(2 * 1024 * 1024 + 1)
          : Buffer.from(key === 'invalid' ? 'not a preview' : 'RIFF0000WEBPdata');
      return { status: 200, headers: {}, stream: Readable.from(data) };
    },
  };
  await Promise.all([
    cached(storage, 'Images/test.jpeg', 'card'),
    cached(storage, 'Images/test.jpeg', 'card'),
  ]);
  assert.equal(calls, 1);
  await cached(storage, 'Images/test.jpeg', 'detail');
  await cached({ ...storage, bucket: 'other' }, 'Images/test.jpeg', 'card');
  assert.equal(calls, 3);
  await assert.rejects(cached(storage, 'oversized', 'card'), /文件过大/);
  await assert.rejects(cached(storage, 'invalid', 'card'), /有效的图片预览/);
  await assert.rejects(cached(storage, 'invalid', 'card'), /有效的图片预览/);
  assert.equal(calls, 6);
});
