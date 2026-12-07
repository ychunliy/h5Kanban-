import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import installer from '../deploy/release-frontend.cjs';

function fixture(t, target = 'dist') {
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'frontend-release-'));
  t.after(() => fs.rmSync(temporary, { recursive: true, force: true }));
  const root = path.join(temporary, 'site');
  const packageDir = path.join(temporary, 'package');
  const destination = path.join(root, target);
  const source = path.join(packageDir, target);
  for (const directory of [destination, source]) fs.mkdirSync(path.join(directory, 'assets'), { recursive: true });
  fs.writeFileSync(path.join(destination, 'index.html'), 'previous page');
  fs.writeFileSync(path.join(destination, 'assets/old.js'), 'previous script');
  fs.writeFileSync(path.join(root, '.env.production'), 'configuration unchanged');
  fs.mkdirSync(path.join(root, 'backend/uploads'), { recursive: true });
  fs.writeFileSync(path.join(root, 'backend/uploads/keep.txt'), 'business data');
  fs.writeFileSync(path.join(source, 'index.html'), 'new page');
  fs.writeFileSync(path.join(source, 'assets/new.js'), 'new script');
  const manifest = { project: target === 'dist' ? 'H5' : 'ERP', target, files: {} };
  function saveManifest() {
    manifest.files = Object.fromEntries(installer.filesIn(source).map((name) => [
      name, createHash('sha256').update(fs.readFileSync(path.join(source, name))).digest('hex'),
    ]));
    fs.writeFileSync(path.join(packageDir, 'manifest.json'), JSON.stringify(manifest));
  }
  saveManifest();
  return { root, packageDir, destination, source, saveManifest };
}

for (const target of ['dist', 'frontend/dist']) {
  test(`${target}: publish, preserve configuration and old assets, restore previous page`, (t) => {
    const f = fixture(t, target);
    const result = installer.release(f);
    assert.equal(result.status, 'RELEASE_OK');
    assert.equal(fs.readFileSync(path.join(f.destination, 'index.html'), 'utf8'), 'new page');
    assert.equal(fs.readFileSync(path.join(f.destination, 'assets/new.js'), 'utf8'), 'new script');
    assert.equal(fs.readFileSync(path.join(f.destination, 'assets/old.js'), 'utf8'), 'previous script');
    assert.equal(fs.readFileSync(path.join(result.backup, 'index.html'), 'utf8'), 'previous page');
    assert.equal(fs.readFileSync(path.join(f.root, '.env.production'), 'utf8'), 'configuration unchanged');
    assert.equal(fs.readFileSync(path.join(f.root, 'backend/uploads/keep.txt'), 'utf8'), 'business data');
    assert.equal(installer.release({ ...f, rollback: true }).status, 'ROLLBACK_OK');
    assert.equal(fs.readFileSync(path.join(f.destination, 'index.html'), 'utf8'), 'previous page');
  });
}

test('reject damaged package before creating a backup or changing pages', (t) => {
  const f = fixture(t);
  fs.writeFileSync(path.join(f.source, 'assets/new.js'), 'damaged');
  assert.throws(() => installer.release(f), /Checksum mismatch/);
  assert.equal(fs.existsSync(path.join(f.root, 'deploy-backups')), false);
  assert.equal(fs.readFileSync(path.join(f.destination, 'index.html'), 'utf8'), 'previous page');
});

test('reject files omitted from manifest', (t) => {
  const f = fixture(t);
  fs.writeFileSync(path.join(f.source, '.env'), 'unexpected');
  assert.throws(() => installer.release(f), /file list/);
  assert.equal(fs.existsSync(path.join(f.root, 'deploy-backups')), false);
});

test('restore old entry when copying a resource fails', (t) => {
  const f = fixture(t);
  fs.mkdirSync(path.join(f.destination, 'assets/new.js'));
  assert.throws(() => installer.release(f), /previous frontend restored/);
  assert.equal(fs.readFileSync(path.join(f.destination, 'index.html'), 'utf8'), 'previous page');
  assert.equal(fs.readFileSync(path.join(f.destination, 'assets/old.js'), 'utf8'), 'previous script');
});
