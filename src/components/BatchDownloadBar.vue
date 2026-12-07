<template>
  <section
    v-show="assets.length"
    ref="bar"
    class="batch-bar"
    :aria-label="$t('library.downloadSelected')"
  >
    <div class="batch-controls">
      <strong>{{ $t('library.selected', { count: assets.length }) }}</strong>
      <button
        class="batch-clear"
        @click="clear"
      >
        {{ $t('library.clearSelection') }}
      </button>
      <button
        class="batch-download"
        :disabled="!current || current.state === 'preparing'"
        :aria-busy="current?.state === 'preparing'"
        @click="downloadNext"
      >
        <LoaderCircle
          v-if="current?.state === 'preparing'"
          :size="17"
          class="spinning"
        />
        <Download
          v-else
          :size="17"
        />{{ primaryLabel }}
      </button>
    </div>
    <div class="queue-options">
      <label
        ><input
          v-model="automatic"
          type="checkbox"
        />{{ $t('library.autoContinue') }}</label
      >
      <span
        v-if="started"
        role="status"
        >{{ $t('library.queueProgress', { count: submitted, total: rows.length }) }}</span
      >
      <button
        v-if="started"
        class="queue-toggle"
        @click="expanded = !expanded"
      >
        {{ $t(expanded ? 'library.hideQueue' : 'library.showQueue') }}
      </button>
    </div>
    <p class="batch-hint">{{ $t('library.queueHint', { count: MAX_BATCH_FILES }) }}</p>
    <p
      v-if="started"
      class="batch-hint"
    >
      {{ $t('library.queueHelp') }}
    </p>
    <ol
      :hidden="!started || !expanded"
      class="download-queue"
      :aria-label="$t('library.queueTitle')"
    >
      <li
        v-for="(item, index) in rows"
        :key="item.id"
        :data-state="item.state"
      >
        <div class="queue-file">
          <span
            class="queue-name"
            :title="item.name"
            >{{ index + 1 }}. {{ item.name }}</span
          >
          <span
            class="queue-state"
            :class="{ failed: item.state === 'failed' }"
            >{{ $t(`library.queueStates.${item.state}`) }}</span
          >
          <p
            v-if="item.error"
            class="queue-error"
            role="alert"
          >
            {{ localizeError(item.error) }}
          </p>
        </div>
        <a
          :ref="(element) => rememberLink(item.id, element)"
          class="queue-action"
          :href="item.url || undefined"
          :target="item.frameName"
          referrerpolicy="no-referrer"
          role="button"
          :tabindex="item.url ? undefined : 0"
          :aria-disabled="item.state === 'preparing'"
          :aria-label="$t('library.queueFileAction', { action: rowLabel(item), name: item.name })"
          @click="handoff(item, $event)"
          @keydown.space.prevent="($event.currentTarget as HTMLAnchorElement).click()"
          @keydown.enter="activate(item, $event)"
          >{{ rowLabel(item) }}</a
        >
      </li>
    </ol>
  </section>
  <iframe
    v-for="item in frames"
    :key="item.frameName"
    :name="item.frameName"
    :title="$t('library.queueFrame', { name: item.name })"
    class="batch-frame"
    aria-hidden="true"
    tabindex="-1"
    @load="checkFrame(item, $event)"
  />
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch, type ComponentPublicInstance } from 'vue';
import { useI18n } from 'vue-i18n';
import { Download, LoaderCircle } from 'lucide-vue-next';
import { MAX_BATCH_FILES } from '../../shared/downloads';
import type { Asset } from '../../shared/types';
import { assetDownloadName } from '../../shared/asset-names';
import { localizeError } from '../i18n';

type State = 'pending' | 'preparing' | 'ready' | 'submitted' | 'failed';
interface QueueItem {
  id: string;
  asset: Asset;
  name: string;
  state: State;
  url: string;
  expiresAt: number;
  frameName: string;
  requested: boolean;
  error?: Error;
}
const props = defineProps<{ assets: Asset[] }>();
const emit = defineEmits<{
  clear: [];
  restore: [asset: Asset];
  lock: [value: boolean];
  resize: [height: number];
}>();
const { t } = useI18n();
const bar = ref<HTMLElement>();
const rows = ref<QueueItem[]>([]);
// Keep requested frames mounted when selection clears, including across subsequent batches.
const frames = ref<QueueItem[]>([]);
const started = ref(false),
  expanded = ref(true);
// Continue on every device by default; keep manual actions for browser permission prompts.
const automatic = ref(true);
const submitted = computed(() => rows.value.filter((item) => item.state === 'submitted').length);
const current = computed(
  () =>
    rows.value.find((item) => ['pending', 'preparing', 'ready'].includes(item.state)) ||
    rows.value.find((item) => item.state === 'failed'),
);
const locked = computed(
  () =>
    started.value &&
    rows.value.some((item) => ['pending', 'preparing', 'ready'].includes(item.state)),
);
const primaryLabel = computed(() => {
  if (current.value?.state === 'preparing') return t('library.preparingFile');
  if (current.value?.state === 'failed') return t('library.retryFile');
  if (!current.value) return t('library.queueAllSubmitted');
  if (!started.value) return t('library.downloadSelected');
  return t('library.downloadNext', {
    index: rows.value.indexOf(current.value) + 1,
    total: rows.value.length,
  });
});
const links = new Map<string, HTMLAnchorElement>();
let disposed = false,
  revision = 0,
  lastHandoff = 0;
let controller: AbortController | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;
let completionTimer: ReturnType<typeof setTimeout> | undefined;
let observer: ResizeObserver | undefined;
function rememberLink(id: string, element: Element | ComponentPublicInstance | null) {
  if (element instanceof HTMLAnchorElement) links.set(id, element);
  else links.delete(id);
}
function rowLabel(item: QueueItem) {
  if (item.state === 'preparing') return t('library.preparingFile');
  if (item.state === 'failed') return t('library.retryFile');
  if (item.state === 'submitted') return t('library.downloadAgain');
  return t('library.downloadFile');
}
watch(locked, (value) => emit('lock', value), { immediate: true, flush: 'sync' });
watch(
  () => props.assets.map((asset) => asset.id).join(','),
  () => {
    const previous = new Map(rows.value.map((item) => [item.id, item]));
    const wasStarted = started.value;
    revision++;
    controller?.abort();
    controller = undefined;
    clearTimeout(timer);
    clearTimeout(completionTimer);
    if (!previous.size) automatic.value = true;
    rows.value = props.assets.map((asset, index) => {
      const existing =
        previous.get(asset.id) ||
        [...frames.value].reverse().find((item) => item.id === asset.id && item.state === 'failed');
      if (existing) {
        if (existing.state === 'preparing') existing.state = 'pending';
        return existing;
      }
      return {
        id: asset.id,
        asset,
        name: asset.downloadName || assetDownloadName(asset),
        state: 'pending',
        url: '',
        expiresAt: 0,
        frameName: `queue-${Math.random().toString(36).slice(2)}-${index}`,
        requested: false,
      };
    });
    started.value =
      (wasStarted && previous.size > 0 && rows.value.length > 0) ||
      rows.value.some((item) => item.requested && item.state === 'failed');
    if (rows.value.some((item) => item.state === 'failed')) automatic.value = false;
    frames.value = frames.value.filter((item) => item.requested || rows.value.includes(item));
    for (const item of rows.value) if (!frames.value.includes(item)) frames.value.push(item);
    // Prepare only metadata, never buffer the original file in browser memory.
    timer = setTimeout(() => {
      if (current.value?.state === 'pending') void prepareItem(current.value);
      else schedule();
    }, 200);
  },
  { immediate: true },
);
watch(
  () =>
    started.value &&
    rows.value.length > 0 &&
    rows.value.every((item) => item.state === 'submitted'),
  (allSubmitted) => {
    clearTimeout(completionTimer);
    if (!allSubmitted) return;
    const version = revision;
    // Allow native link navigation and immediate attachment errors before dismissing the UI.
    completionTimer = setTimeout(() => {
      if (
        !disposed &&
        version === revision &&
        rows.value.every((item) => item.state === 'submitted')
      )
        clear();
    }, 2000);
  },
);
watch(automatic, schedule);
function schedule() {
  // Changing the option before starting must preserve the initial link preparation timer.
  if (!started.value) return;
  clearTimeout(timer);
  if (disposed || !automatic.value || !submitted.value || document.hidden) return;
  const item = current.value;
  if (!item || item.state !== 'ready') return;
  timer = setTimeout(
    () => {
      if (!disposed && !document.hidden && automatic.value && current.value === item)
        links.get(item.id)?.click();
    },
    Math.max(0, 2000 - (Date.now() - lastHandoff)),
  );
}
async function prepareItem(item: QueueItem) {
  if (disposed || controller || !['pending', 'failed', 'ready', 'submitted'].includes(item.state))
    return;
  clearTimeout(timer);
  const version = revision;
  const request = new AbortController();
  controller = request;
  item.state = 'preparing';
  item.error = undefined;
  item.url = '';
  const timeout = setTimeout(() => request.abort(), 15000);
  try {
    const response = await fetch(`/api/assets/${encodeURIComponent(item.id)}/download-link`, {
      credentials: 'same-origin',
      headers: { 'X-Requested-With': 'GRXMedia' },
      signal: request.signal,
    });
    const data = await response.json().catch(() => null);
    if (!response.ok)
      throw new Error(
        response.status === 401 ? '请先登录素材库' : data?.message || '服务器响应异常',
      );
    if (typeof data?.url !== 'string') throw new Error('服务器响应异常');
    const url = new URL(data.url, location.origin);
    if (
      (url.protocol !== 'https:' && url.origin !== location.origin) ||
      url.username ||
      url.password
    )
      throw new Error('服务器响应异常');
    if (disposed || version !== revision) return;
    item.url = url.href;
    if (typeof data.filename === 'string' && data.filename) item.name = data.filename;
    const lifetime = Number(data.refreshAfterSeconds);
    item.expiresAt =
      Date.now() +
      (Number.isFinite(lifetime) && lifetime > 0 ? Math.min(lifetime, 300) : 300) * 1000;
    item.state = 'ready';
  } catch (error) {
    if (disposed || version !== revision) return;
    item.error = error instanceof Error ? error : new Error('服务器响应异常');
    item.state = 'failed';
    automatic.value = false;
  } finally {
    clearTimeout(timeout);
    if (version === revision) {
      controller = undefined;
      schedule();
    }
  }
}
function downloadNext() {
  const item = current.value;
  if (!item || item.state === 'preparing') return;
  started.value = true;
  expanded.value = true;
  // The native link is already mounted to retain this user gesture for the first file.
  links.get(item.id)?.click();
}
function handoff(item: QueueItem, event: MouseEvent) {
  if (controller || item.state === 'preparing') {
    event.preventDefault();
    return;
  }
  started.value = true;
  if (!item.url || item.expiresAt <= Date.now() || item.state === 'failed') {
    event.preventDefault();
    void prepareItem(item);
    return;
  }
  // Separate frames prevent the next navigation from cancelling a previous attachment.
  item.requested = true;
  item.state = 'submitted';
  item.error = undefined;
  lastHandoff = Date.now();
  clearTimeout(timer);
  const next = current.value;
  if (next && next !== item && next.state === 'pending') void prepareItem(next);
  else schedule();
}
function activate(item: QueueItem, event: KeyboardEvent) {
  if (!item.url) {
    event.preventDefault();
    (event.currentTarget as HTMLAnchorElement).click();
  }
}
function checkFrame(item: QueueItem, event: Event) {
  if (disposed || item.state !== 'submitted') return;
  try {
    const doc = (event.target as HTMLIFrameElement).contentDocument;
    if (!doc || doc.URL === 'about:blank') return;
    const result = JSON.parse(doc.body.textContent || '');
    if (typeof result.message === 'string') {
      item.error = new Error(result.message);
      item.state = 'failed';
      item.url = '';
      automatic.value = false;
      // A delayed server error after dismissal restores this file's selection and retry action.
      if (!rows.value.includes(item)) emit('restore', item.asset);
    }
  } catch {
    // Cross-origin transfers expose no completion. A handoff does not mean the file was saved.
  }
}
function clear() {
  revision++;
  controller?.abort();
  controller = undefined;
  clearTimeout(timer);
  clearTimeout(completionTimer);
  started.value = false;
  rows.value = [];
  emit('lock', false);
  emit('clear');
}
onMounted(() => {
  observer = new ResizeObserver(() => {
    if (bar.value) emit('resize', Math.ceil(bar.value.getBoundingClientRect().height));
  });
  if (bar.value) observer.observe(bar.value);
  document.addEventListener('visibilitychange', schedule);
});
onUnmounted(() => {
  disposed = true;
  revision++;
  clearTimeout(timer);
  clearTimeout(completionTimer);
  controller?.abort();
  observer?.disconnect();
  document.removeEventListener('visibilitychange', schedule);
  emit('lock', false);
  emit('resize', 0);
});
</script>

<style scoped>
.batch-bar {
  position: fixed;
  z-index: 60;
  bottom: 0;
  left: 0;
  right: 0;
  max-height: 70dvh;
  overflow-y: auto;
  padding: 14px max(24px, env(safe-area-inset-right)) calc(12px + env(safe-area-inset-bottom));
  border-top: 1px solid #ddd;
  background: #fffffff5;
  box-shadow: 0 -3px 14px #00000009;
  font-size: 14px;
}
.batch-controls {
  display: flex;
  align-items: center;
  gap: 22px;
  max-width: 1100px;
  margin: auto;
}
.batch-controls strong {
  font-weight: 500;
  white-space: nowrap;
}
.batch-clear {
  color: #666;
  text-decoration: underline;
  padding: 10px 0;
}
.batch-download {
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  border-radius: 5px;
  padding: 12px 20px;
  min-height: 44px;
  background: #181818;
  color: #fff;
  cursor: pointer;
  text-align: center;
}
.batch-download:disabled {
  opacity: 0.65;
  cursor: default;
}
.queue-options {
  max-width: 1100px;
  margin: 8px auto 0;
  display: flex;
  gap: 14px;
  align-items: center;
  flex-wrap: wrap;
  color: #555;
  font-size: 13px;
}
.queue-options label {
  display: flex;
  gap: 6px;
  align-items: center;
  min-height: 32px;
  cursor: pointer;
}
.queue-options input {
  width: 16px;
  height: 16px;
  accent-color: #181818;
}
.queue-toggle {
  margin-left: auto;
  text-decoration: underline;
  padding: 8px 0;
}
.batch-hint {
  max-width: 1100px;
  margin: 6px auto 0;
  font-size: 12px;
  line-height: 1.5;
  color: #666;
  overflow-wrap: anywhere;
}
.download-queue {
  max-width: 1100px;
  max-height: 170px;
  overflow-y: auto;
  overscroll-behavior: contain;
  list-style: none;
  margin: 10px auto 0;
  padding: 0;
  border-top: 1px solid #ddd;
}
.download-queue li {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 9px 0;
  border-bottom: 1px solid #eee;
}
.queue-file {
  min-width: 0;
  flex: 1;
}
.queue-name {
  display: block;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.queue-state {
  display: block;
  color: #666;
  font-size: 12px;
  margin-top: 3px;
}
li[data-state='submitted'] .queue-state {
  color: #166534;
}
.queue-state.failed,
.queue-error {
  color: #b91c1c;
}
.queue-error {
  font-size: 12px;
  line-height: 1.5;
  margin: 4px 0 0;
  overflow-wrap: anywhere;
}
.queue-action {
  flex-shrink: 0;
  font-size: 13px;
  color: #222;
  text-decoration: underline;
  padding: 12px 0;
  cursor: pointer;
}
.queue-action[aria-disabled='true'] {
  color: #888;
  cursor: wait;
}
.batch-frame {
  display: none;
}
@media (max-width: 767px) {
  .batch-bar {
    padding: 12px 16px calc(12px + env(safe-area-inset-bottom));
  }
  .batch-controls {
    gap: 10px;
    flex-wrap: wrap;
  }
  .batch-clear {
    margin-left: auto;
  }
  .batch-download {
    width: 100%;
    margin: 0;
    font-size: 16px;
  }
  .batch-hint,
  .queue-state,
  .queue-error {
    font-size: 13px;
  }
  .queue-options,
  .queue-action {
    font-size: 14px;
  }
  .download-queue {
    max-height: 145px;
  }
}
</style>
