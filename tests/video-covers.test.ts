import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import type OSS from 'ali-oss';
import { createVideoCoverCache } from '../server/video-covers.js';
import { objectReader, type OssReader } from '../server/oss-storage.js';

test('OSS adapter forwards byte ranges and requests a small JPEG snapshot', async () => {
  const calls: { key: string; options: OSS.GetStreamOptions }[] = [];
  const storage = objectReader(
    {
      async getStream(key: string, options: OSS.GetStreamOptions) {
        calls.push({ key, options });
        return {
          res: {
            status: options.process ? 200 : 206,
            headers: { 'content-range': 'bytes 0-7/20' },
          },
          stream: Readable.from('content'),
        };
      },
    } as OSS,
    'test',
  );
  const response = await storage.read('Videos/test.mp4', { head: false, range: 'bytes=0-7' });
  assert.equal(response.status, 206);
  assert.equal(response.headers['content-range'], 'bytes 0-7/20');
  assert.deepEqual(calls[0]!.options.headers, {
    Range: 'bytes=0-7',
    'x-oss-range-behavior': 'standard',
  });
  response.stream!.destroy();
  const image = await storage.snapshot!('Videos/test.mp4');
  assert.equal(calls[1]!.options.process, 'video/snapshot,t_0,f_jpg,w_480,m_fast');
  image.stream!.destroy();
});

test('video covers deduplicate requests, queue processing and reject invalid data', async () => {
  const cover = createVideoCoverCache();
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0]);
  let active = 0,
    maximum = 0,
    calls = 0;
  const storage: OssReader = {
    bucket: 'test',
    list: async () => ({ objects: [], nextCursor: null }),
    read: async () => {
      throw new Error('Unexpected original file download');
    },
    snapshot: async (key) => {
      calls++;
      maximum = Math.max(maximum, ++active);
      await new Promise((resolve) => setTimeout(resolve, 5));
      active--;
      return {
        status: 200,
        headers: {},
        stream: Readable.from(key === 'invalid' ? Buffer.from('not an image') : jpeg),
      };
    },
  };
  const images = await Promise.all(
    Array.from({ length: 12 }, (_, i) => cover(storage, `Videos/${i}.mp4`)),
  );
  assert.equal(maximum, 4);
  assert.ok(images.every((image) => image.equals(jpeg)));
  await Promise.all([cover(storage, 'Videos/0.mp4'), cover(storage, 'Videos/0.mp4')]);
  assert.equal(calls, 12);
  const before = calls;
  await Promise.all([cover(storage, 'same'), cover(storage, 'same')]);
  assert.equal(calls, before + 1);
  await assert.rejects(cover(storage, 'invalid'), /有效的视频封面/);
  await assert.rejects(cover(storage, 'invalid'), /有效的视频封面/);
});
