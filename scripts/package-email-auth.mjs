import archiver from 'archiver';
import { createWriteStream } from 'node:fs';
import { realpath, mkdir } from 'node:fs/promises';

await mkdir('deploy', { recursive: true });
const filename = 'deploy/h5kanban-production-email-auth-update.zip';
const output = createWriteStream(filename);
const archive = archiver('zip', { zlib: { level: 9 } });
const complete = new Promise((resolve, reject) => {
  output.on('close', resolve);
  output.on('error', reject);
  archive.on('error', reject);
});
archive.pipe(output);
archive.directory('dist', 'dist');
archive.directory('dist-server', 'dist-server');
archive.directory(await realpath('node_modules/nodemailer'), 'node_modules/nodemailer');
archive.file('package.json', { name: 'package.json' });
archive.file('pnpm-lock.yaml', { name: 'pnpm-lock.yaml' });
archive.file('deploy/email-auth-release.md', { name: 'email-auth-release.md' });
await archive.finalize();
await complete;
console.log(
  `${filename}: ${archive.pointer()} bytes; includes compiled application and portable email dependency.`,
);
