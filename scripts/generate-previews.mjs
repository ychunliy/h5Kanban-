import { connectPreviewDatabase, closeDatabase } from '../dist-server/server/database.js';
import { backfillPreviews } from '../dist-server/server/preview-worker.js';
try {
  await connectPreviewDatabase();
  await backfillPreviews();
} finally {
  await closeDatabase();
}
