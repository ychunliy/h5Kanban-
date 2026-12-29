// Refresh ERP's read-only product directory after editing shared/mall.ts (Node 22.13+ with --experimental-strip-types).
import { copyFile, writeFile } from 'node:fs/promises';
import { materials } from '../shared/mall.ts';
const root = new URL('../../huiyi-console-tpl/frontend/src/views/materials/', import.meta.url);
await writeFile(new URL('mallCatalog.json', root), JSON.stringify(materials, null, 2) + '\n');
await copyFile(new URL('../public/brand/mall-default.svg', import.meta.url),new URL('mall-default.svg',root));
