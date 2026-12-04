// Run only after copying the referenced objects to the production bucket at the same keys.
// Default mode checks destination files without changing the database.
import { createHash } from 'node:crypto';
import OSS from 'ali-oss';
import mysql from 'mysql2/promise';

const apply = process.argv.includes('--apply');
const sourceBucket = 'h5kanban-media-test';
const targetBucket = 'grx-media-lib';
if (
  process.env.APP_ENV !== 'production' ||
  process.env.DB_CLIENT !== 'mysql' ||
  process.env.MYSQL_DATABASE !== 'grxplore_assets' ||
  process.env.OSS_BUCKET !== targetBucket
)
  throw new Error('仅可使用正式 .env.production 和 grxplore_assets 数据库运行。');

function importIdentity(bucket, key) {
  return createHash('sha256').update(bucket).update('\0').update(key).digest('hex');
}

function migrationPlan(row) {
  const imported = row.ossImportIdentity !== null;
  const key = row.ossKey;
  const allowedKey =
    typeof key === 'string' && (imported ? /^(Images|Videos)\/.+/.test(key) : /^ERP\/.+/.test(key));
  if (
    !allowedKey ||
    (row.ossCoverKey && !row.ossCoverKey.startsWith('ERP/')) ||
    !Number.isSafeInteger(Number(row.size)) ||
    Number(row.size) <= 0 ||
    (imported && row.ossImportIdentity !== importIdentity(sourceBucket, key))
  ) {
    throw new Error(`素材来源或路径不符合迁移条件：${row.id} (${key})。数据库未修改。`);
  }
  return { row, identity: imported ? importIdentity(targetBucket, key) : null };
}

async function rejectConflict(db, plan, locked = false) {
  const [matches] = await db.query(
    `SELECT id FROM assets WHERE id<>? AND ((ossBucket=? AND BINARY ossKey=BINARY ?) OR ossImportIdentity=?) LIMIT 1${locked ? ' FOR UPDATE' : ''}`,
    [plan.row.id, targetBucket, plan.row.ossKey, plan.identity],
  );
  if (matches.length) {
    throw new Error(
      `正式库已有同一文件的素材：${plan.row.ossKey} (${matches[0].id})。请先核对重复记录，本次未提交修改。`,
    );
  }
}

for (const key of ['MYSQL_USER', 'MYSQL_PASSWORD', 'OSS_ACCESS_KEY_ID', 'OSS_ACCESS_KEY_SECRET']) {
  if (!process.env[key]) throw new Error(`缺少配置：${key}`);
}

const db = await mysql.createConnection({
  host: process.env.MYSQL_HOST || '127.0.0.1',
  port: Number(process.env.MYSQL_PORT || 3306),
  user: process.env.MYSQL_USER,
  password: process.env.MYSQL_PASSWORD,
  database: process.env.MYSQL_DATABASE,
});
try {
  const [rows] = await db.query(
    'SELECT id, ossKey, ossCoverKey, ossImportIdentity, size FROM assets WHERE ossBucket=?',
    [sourceBucket],
  );
  if (!rows.length) {
    console.log('没有引用测试桶的素材，无需修改。');
  } else {
    const plans = rows.map(migrationPlan);
    const keys = new Set();
    for (const plan of plans) {
      if (keys.has(plan.row.ossKey)) {
        throw new Error(`测试桶中同一文件有重复素材：${plan.row.ossKey}。数据库未修改。`);
      }
      keys.add(plan.row.ossKey);
      await rejectConflict(db, plan);
      console.log(`待核对目标文件：${plan.row.ossKey}`);
    }
    const oss = new OSS({
      bucket: process.env.OSS_BUCKET,
      region: process.env.OSS_REGION || 'oss-cn-guangzhou',
      endpoint: process.env.OSS_ENDPOINT || undefined,
      cname: process.env.OSS_CNAME === 'true',
      accessKeyId: process.env.OSS_ACCESS_KEY_ID,
      accessKeySecret: process.env.OSS_ACCESS_KEY_SECRET,
      secure: true,
      authorizationV4: true,
    });
    let checked = 0;
    for (const row of rows) {
      for (const [key, expectedSize] of [
        [row.ossKey, Number(row.size)],
        [row.ossCoverKey, null],
      ]) {
        if (!key) continue;
        try {
          const result = await oss.head(key);
          const size = Number(result.res?.headers?.['content-length']);
          if (
            !Number.isFinite(size) ||
            size <= 0 ||
            (expectedSize !== null && size !== expectedSize)
          ) {
            throw new Error('File size mismatch');
          }
          checked++;
        } catch {
          throw new Error(`目标文件缺失、大小不符或无读取权限：${key}。数据库未修改。`);
        }
      }
    }
    console.log(`已核对 ${rows.length} 条素材的 ${checked} 个目标文件，文件存在且大小检查通过。`);
    if (!apply) {
      console.log('仅检查，数据库未修改。确认已完成原件复制后，加 --apply 更新正式库中的桶名。');
    } else {
      await db.beginTransaction();
      try {
        for (const plan of plans) {
          const { row, identity } = plan;
          await rejectConflict(db, plan, true);
          const [result] = await db.execute(
            'UPDATE assets SET ossBucket=?, ossImportIdentity=? WHERE id=? AND ossBucket=? AND BINARY ossKey=BINARY ? AND BINARY ossCoverKey <=> BINARY ? AND ossImportIdentity <=> ? AND size=?',
            [
              targetBucket,
              identity,
              row.id,
              sourceBucket,
              row.ossKey,
              row.ossCoverKey,
              row.ossImportIdentity,
              row.size,
            ],
          );
          if (result.affectedRows !== 1)
            throw new Error('素材在检查期间发生变化，本次修改已回滚。');
        }
        await db.commit();
      } catch (error) {
        await db.rollback();
        throw error;
      }
      console.log(
        `已更新正式库中 ${rows.length} 条素材的 OSS 桶名及导入标识，素材 ID、业务字段和文件路径保持原值。`,
      );
    }
  }
} finally {
  await db.end();
}
