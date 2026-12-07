import archiver from 'archiver';
import { createWriteStream } from 'node:fs';
import { readFile, mkdir, writeFile, copyFile, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import installer from '../deploy/release-frontend.cjs';

const h5 = fileURLToPath(new URL('../', import.meta.url));
const erp = path.resolve(process.argv[2] || path.join(h5, '..', 'huiyi-console-tpl'));
const projects = [
  { project: 'H5', root: h5, target: 'dist', productionRoot: '/www/wwwroot/grxplore-assets', zip: 'h5kanban-production-i18n-update.zip' },
  { project: 'ERP', root: erp, target: 'frontend/dist', productionRoot: '/www/wwwroot/console-tpl', zip: 'huiyi-console-production-i18n-update.zip' },
];

for (const project of projects) {
  const source = path.join(project.root, project.target);
  const files = {};
  for (const name of installer.filesIn(source)) {
    files[name] = createHash('sha256').update(await readFile(path.join(source, name))).digest('hex');
  }
  if (!files['index.html']) throw new Error(`${project.project}: build frontend first`);
  const deploy = path.join(project.root, 'deploy');
  await mkdir(deploy, { recursive: true });
  const script = path.join(deploy, 'release-frontend.cjs');
  if (project.root !== h5) await copyFile(path.join(h5, 'deploy/release-frontend.cjs'), script);
  const manifest = JSON.stringify({
    project: project.project, productionRoot: project.productionRoot,
    target: project.target, createdAt: new Date().toISOString(),
    languages: ['zh-CN', 'en', 'fr', 'it', 'de', 'es', 'ja'], files,
  }, null, 2) + '\n';
  const filename = path.join(deploy, project.zip);
  const output = createWriteStream(filename);
  const archive = archiver('zip', { zlib: { level: 9 } });
  const complete = new Promise((resolve, reject) => {
    output.on('close', resolve);
    output.on('error', reject);
    archive.on('error', reject);
    archive.on('warning', reject);
  });
  archive.pipe(output);
  for (const name of Object.keys(files)) archive.file(path.join(source, name), { name: `${project.target}/${name}` });
  archive.file(script, { name: 'release-frontend.cjs' });
  archive.append(manifest, { name: 'manifest.json' });
  archive.file(path.join(deploy, 'i18n-update.md'), { name: 'RELEASE.md' });
  await archive.finalize();
  await complete;
  const checksum = createHash('sha256').update(await readFile(filename)).digest('hex');
  await writeFile(filename + '.sha256', `${checksum}  ${project.zip}\n`);
  console.log(`${project.project}: ${filename} (${(await stat(filename)).size} bytes, ${Object.keys(files).length} frontend files)`);
}
