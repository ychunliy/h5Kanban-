import '../dist-server/server/config.js';

// Run on the test server with its existing environment; never print signatures or keys.
const origin = new URL(process.env.PUBLIC_ORIGIN || 'http://127.0.0.1:3002').origin;
const assetId = process.argv[2] || 'd96d4f4a-e6f8-49f2-8301-eac5f4dba847';
const key = process.env.ERP_SERVICE_KEY;
if (!key) throw new Error('ERP_SERVICE_KEY is missing from the selected environment');
if (!/^[a-zA-Z0-9-]+$/.test(assetId)) throw new Error('Invalid asset ID');

async function probe(path, label, range) {
  const started = Date.now();
  try {
    const entry = await fetch(new URL(path, origin), {
      redirect: 'manual',
      headers: { 'X-ERP-Service-Key': key, ...(range ? { Range: range } : {}) },
      signal: AbortSignal.timeout(15000),
    });
    const location = entry.headers.get('location');
    if (entry.status !== 302 || !location) {
      await entry.body?.cancel();
      console.log(
        JSON.stringify({ label, entryStatus: entry.status, direct: false, passed: false }),
      );
      process.exitCode = 1;
      return;
    }
    const target = new URL(location);
    if (target.protocol !== 'https:' || target.username || target.password)
      throw new Error('Delivery URL must use HTTPS');
    if (target.searchParams.has('response-content-type')) {
      await entry.body?.cancel();
      console.log(
        JSON.stringify({
          label,
          entryStatus: entry.status,
          passed: false,
          error: 'UnsupportedResponseContentType',
          fix: 'Deploy the OSS GET fix and restart the Node project',
        }),
      );
      process.exitCode = 1;
      return;
    }
    await entry.body?.cancel();
    const response = await fetch(target, {
      headers: range ? { Range: range } : {},
      signal: AbortSignal.timeout(20000),
    });
    const contentRange = response.headers.get('content-range');
    if (!response.ok) {
      let xml = '';
      for await (const chunk of response.body) {
        xml += Buffer.from(chunk).toString('utf8');
        if (xml.length > 16384) break;
      }
      const match = xml.match(/<Code>([A-Za-z0-9_-]+)<\/Code>/);
      console.log(
        JSON.stringify({
          label,
          entryStatus: entry.status,
          finalStatus: response.status,
          host: target.host,
          error: match?.[1] || 'UpstreamError',
          passed: false,
        }),
      );
      process.exitCode = 1;
      return;
    }
    let bytes = 0;
    for await (const chunk of response.body) {
      bytes += chunk.length;
      if (bytes > 2 * 1024 * 1024) break;
    }
    const attachment =
      response.headers.get('content-disposition')?.startsWith('attachment;') || false;
    const passed = range
      ? response.status === 206 &&
        !!contentRange &&
        bytes === 2 &&
        (label !== 'original-download' || attachment)
      : response.status === 200 && response.headers.get('content-type')?.startsWith('image/');
    console.log(
      JSON.stringify({
        label,
        entryStatus: entry.status,
        finalStatus: response.status,
        host: target.host,
        range: contentRange,
        bytes,
        ms: Date.now() - started,
        attachment,
        passed,
      }),
    );
    if (!passed) process.exitCode = 1;
  } catch (error) {
    // Do not print SDK errors or request URLs; they can include authorization material.
    console.log(JSON.stringify({ label, passed: false, error: error.cause?.code || error.name }));
    process.exitCode = 1;
  }
}

const metadata = await fetch(new URL(`/api/assets/${assetId}`, origin), {
  headers: { 'X-ERP-Service-Key': key },
  signal: AbortSignal.timeout(15000),
});
if (!metadata.ok) throw new Error(`Asset metadata HTTP ${metadata.status}`);
const asset = await metadata.json();
await probe(asset.url, 'video-first-bytes', 'bytes=0-1');
await probe(asset.url, 'video-last-bytes', 'bytes=-2');
await probe(`/api/assets/${assetId}/download`, 'original-download', 'bytes=0-1');
await probe(`/api/assets/${assetId}/cover`, 'video-cover');
