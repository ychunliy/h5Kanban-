export const MAX_BATCH_FILES = 50;
export const MAX_BATCH_BYTES = 2 * 1024 * 1024 * 1024;
export type BatchDownloadState = 'ready' | 'streaming' | 'sent' | 'failed';
export interface BatchDownload {
  id: string;
  url: string;
  filename: string;
  count: number;
  bytes: number;
  expiresAt: number;
  state: BatchDownloadState;
  message?: string;
}
