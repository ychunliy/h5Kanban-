<template>
  <Teleport to="body"
    ><div
      class="ref-overlay"
      @click.self="$emit('close')"
    >
      <section
        class="ref-detail"
        role="dialog"
        aria-modal="true"
        aria-labelledby="detail-title"
      >
        <header class="ref-detail-header">
          <span class="ref-square"
            ><Video
              v-if="asset.kind === 'video'"
              :size="14" /><Image
              v-else
              :size="14"
          /></span>
          <h2
            id="detail-title"
            :title="asset.name"
          >
            {{ asset.name }}
          </h2>
          <button
            ref="closeButton"
            class="ref-icon"
            :aria-label="t('detail.close')"
            @click="$emit('close')"
          >
            <X :size="18" />
          </button>
        </header>
        <div class="ref-detail-scroll">
          <div class="ref-preview">
            <video
              v-if="asset.kind === 'video' && !asset.demo"
              ref="videoElement"
              :src="asset.url"
              :poster="posterUrl"
              controls
              playsinline
              preload="metadata"
              @loadedmetadata="videoLoading = false"
              @playing="videoLoading = false"
              @error="
                videoLoading = false;
                mediaError = true;
              "
            /><span
              v-if="asset.kind === 'video' && !asset.demo && videoLoading && !mediaError"
              class="ref-image-loading"
              role="status"
              ><LoaderCircle
                class="spinning"
                :size="20"
              />{{ t('detail.loadingVideo') }}</span
            ><template v-if="asset.kind !== 'video' || asset.demo"
              ><img
                :src="asset.previewUrl || asset.coverUrl || asset.url"
                :alt="asset.name"
                :class="{ 'preview-loading': imageLoading || mediaError }"
                decoding="async"
                @load="imageLoading = false"
                @error="
                  imageLoading = false;
                  mediaError = true;
                "
              /><span
                v-if="imageLoading && !mediaError"
                class="ref-image-loading"
                role="status"
                ><LoaderCircle
                  class="spinning"
                  :size="20"
                />{{ t('detail.loadingPreview') }}</span
              ><span
                v-if="asset.kind === 'video'"
                class="ref-demo-video"
                ><Play :size="20" />{{ t('detail.demoCover') }}</span
              ></template
            >
          </div>
          <div
            v-if="mediaError"
            class="error-banner"
          >
            {{ t(asset.kind === 'image' ? 'detail.imageFailed' : 'detail.videoFailed') }}
            <button
              v-if="asset.kind === 'video'"
              type="button"
              class="ref-retry"
              @click="retryVideo"
            >
              {{ t('detail.retryVideo') }}
            </button>
          </div>
          <p
            v-if="asset.demo"
            class="ref-demo-notice"
          >
            {{ t('detail.demoNotice') }}
          </p>
          <dl class="ref-detail-fields">
            <div
              v-for="[label, value, file] in fields"
              :key="label"
            >
              <dt>{{ label }}</dt>
              <dd :title="value">
                <a
                  v-if="file && !asset.demo"
                  class="ref-file-link"
                  :href="originalLink"
                  target="_blank"
                  rel="noopener noreferrer"
                  >{{ value }}</a
                ><template v-else>{{ value || '—' }}</template>
              </dd>
            </div>
          </dl>
          <section
            class="ref-original"
            :aria-label="t('detail.originalDownload')"
          >
            <h3>{{ t('detail.originalLink') }}</h3>
            <template v-if="!asset.demo && asset.url"
              ><a
                class="ref-original-link"
                :href="originalLink"
                :title="originalLink"
                target="_blank"
                rel="noopener noreferrer"
                >{{ originalLink }}</a
              ><a
                class="ref-download"
                :href="downloadUrl || undefined"
                :target="downloadFrameName"
                referrerpolicy="no-referrer"
                :aria-disabled="downloadPreparing || downloading"
                :aria-busy="downloadPreparing || downloading"
                :tabindex="downloadUrl ? undefined : 0"
                role="button"
                @click="downloadOriginal"
                @keydown.space.prevent="($event.currentTarget as HTMLAnchorElement).click()"
                @keydown.enter="activateDownload"
              >
                <LoaderCircle
                  v-if="downloadPreparing || downloading"
                  class="spinning"
                  :size="15"
                /><Download
                  v-else
                  :size="15"
                />{{
                  t(
                    downloadPreparing
                      ? 'detail.preparing'
                      : downloading
                        ? 'detail.starting'
                        : downloadUrl
                          ? 'detail.download'
                          : 'detail.prepareAgain',
                  )
                }}
              </a>
              <p class="ref-download-help">
                {{ t('detail.saveHelp') }}
              </p>
              <div class="ref-download-fallbacks">
                <a
                  :href="originalLink"
                  target="_blank"
                  rel="noopener noreferrer"
                  >{{ t('detail.openOriginal') }}</a
                >
                <button
                  type="button"
                  @click="copyOriginalLink"
                >
                  {{ t('detail.copyOriginal') }}
                </button>
              </div>
              <p
                v-if="copyManually"
                class="ref-download-help"
              >
                {{ t('detail.manualCopy') }}
              </p>
              <iframe
                ref="downloadFrame"
                :name="downloadFrameName"
                :title="t('detail.frame')"
                class="ref-download-frame"
                aria-hidden="true"
                tabindex="-1"
                @load="checkDownloadResponse" /></template
            ><template v-else
              ><p class="ref-download-note">{{ t('detail.demoDownload') }}</p>
              <button
                class="ref-download"
                disabled
              >
                <Download :size="15" />{{ t('detail.download') }}
              </button></template
            >
          </section>
        </div>
      </section>
    </div>
    <div
      v-if="downloadNotice"
      class="download-notice"
      :class="{ failed: downloadFailed }"
      :role="downloadFailed ? 'alert' : 'status'"
    >
      <CircleAlert
        v-if="downloadFailed"
        :size="16"
      /><CircleCheck
        v-else
        :size="16"
      /><span>{{ noticeText }}</span
      ><button
        type="button"
        :aria-label="t('detail.closeNotice')"
        @click="downloadNotice = ''"
      >
        <X :size="15" />
      </button>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import {
  X,
  Download,
  Play,
  Video,
  Image,
  LoaderCircle,
  CircleCheck,
  CircleAlert,
} from 'lucide-vue-next';
import { useI18n } from 'vue-i18n';
import { localizeError } from '../i18n';
const { t } = useI18n();
import type { Asset } from '../../shared/types';
import { assetDownloadName } from '../../shared/asset-names';
const props = defineProps<{ asset: Asset }>();
const emit = defineEmits<{ close: [] }>();
const closeButton = ref<HTMLButtonElement>();
const mediaError = ref(false);
const imageLoading = ref(true);
const videoElement = ref<HTMLVideoElement>();
const videoLoading = ref(true);
function retryVideo() {
  mediaError.value = false;
  videoLoading.value = true;
  videoElement.value?.load();
}
const posterUrl = computed(
  () =>
    props.asset.coverUrl ||
    (props.asset.kind === 'video' && props.asset.importedFromOss
      ? `/api/assets/${props.asset.id}/cover`
      : ''),
);
const downloading = ref(false),
  downloadNotice = ref(''),
  downloadFailed = ref(false),
  downloadPreparing = ref(false),
  downloadUrl = ref(''),
  copyManually = ref(false);
const downloadFrame = ref<HTMLIFrameElement>();
const downloadFrameName = `asset-download-${props.asset.id}`;
let noticeTimer: ReturnType<typeof setTimeout> | undefined;
let downloadTimer: ReturnType<typeof setTimeout> | undefined;
let preparation: AbortController | undefined;
let downloadExpiresAt = 0;
let disposed = false;
let downloadStarted = false;
const noticeText = computed(() =>
  downloadNotice.value.startsWith('detail.')
    ? t(downloadNotice.value)
    : localizeError(downloadNotice.value),
);
function showDownloadNotice(message: string, failed = false) {
  clearTimeout(noticeTimer);
  downloadFailed.value = failed;
  downloadNotice.value = message;
  if (!failed)
    noticeTimer = setTimeout(() => {
      downloadNotice.value = '';
    }, 12000);
}
async function prepareDownload(showReadyNotice = false) {
  if (downloadPreparing.value || props.asset.demo) return;
  downloadPreparing.value = true;
  downloadUrl.value = '';
  const controller = new AbortController();
  preparation = controller;
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(
      `/api/assets/${encodeURIComponent(props.asset.id)}/download-link`,
      {
        credentials: 'same-origin',
        headers: { 'X-Requested-With': 'GRXMedia' },
        signal: controller.signal,
      },
    );
    const data = await response.json().catch(() => null);
    if (!response.ok) {
      if (response.status === 401) throw new Error('请先登录素材库');
      throw new Error(data?.message || 'detail.prepareFailed');
    }
    if (!data || typeof data.url !== 'string') throw new Error('detail.invalidLink');
    const url = new URL(data.url, location.origin);
    if (url.protocol !== 'https:' && url.origin !== location.origin)
      throw new Error('detail.invalidLink');
    if (disposed) return;
    downloadUrl.value = url.href;
    downloadExpiresAt = Date.now() + 300000;
    if (showReadyNotice) showDownloadNotice('detail.ready');
  } catch (error) {
    if (disposed) return;
    showDownloadNotice(
      error instanceof Error && error.name !== 'AbortError' && error.name !== 'TypeError'
        ? error.message
        : 'detail.networkFailed',
      true,
    );
  } finally {
    clearTimeout(timeout);
    if (!disposed) downloadPreparing.value = false;
  }
}
function activateDownload(event: KeyboardEvent) {
  // Links without href have no native Enter action while preparation is pending or failed.
  if (!downloadUrl.value) {
    event.preventDefault();
    (event.currentTarget as HTMLAnchorElement).click();
  }
}
function downloadOriginal(event: MouseEvent) {
  if (downloading.value || downloadPreparing.value || props.asset.demo) {
    event.preventDefault();
    return;
  }
  if (!downloadUrl.value || Date.now() >= downloadExpiresAt) {
    event.preventDefault();
    void prepareDownload(true);
    return;
  }
  // Use the prepared attachment URL in this user gesture, targeting an existing frame.
  // Neither redirects nor browser error/preview documents can replace the detail page.
  downloading.value = true;
  downloadStarted = true;
  clearTimeout(downloadTimer);
  showDownloadNotice('detail.started');
  downloadTimer = setTimeout(() => {
    downloading.value = false;
  }, 2000);
}
function checkDownloadResponse() {
  if (!downloadStarted) return;
  try {
    const document = downloadFrame.value?.contentDocument;
    if (!document || document.URL === 'about:blank') return;
    const body = document.body?.textContent || '';
    const data = JSON.parse(body);
    if (typeof data.message === 'string') {
      downloadUrl.value = '';
      downloading.value = false;
      showDownloadNotice(data.message, true);
    }
  } catch {
    // Cross-origin file transfers cannot report completion to this page.
    // The browser owns download status; keep the visible fallback actions available.
  }
}
async function copyOriginalLink() {
  try {
    await navigator.clipboard.writeText(originalLink.value);
    if (disposed) return;
    copyManually.value = false;
    showDownloadNotice('detail.copied');
  } catch {
    if (disposed) return;
    copyManually.value = true;
    showDownloadNotice('detail.copyDenied', true);
  }
}
const originalLink = computed(() =>
  props.asset.url ? new URL(props.asset.url, location.origin).href : '',
);
const fields = computed<[string, string, boolean?][]>(() => [
  [t('fields.product'), props.asset.name],
  [t('fields.sourceType'), props.asset.sourceTypeTags.join('、')],
  [t('fields.type'), props.asset.typeTags.join('、')],
  [t('fields.series'), props.asset.seriesTags.join('、')],
  [t('fields.model'), props.asset.modelTags.join('、')],
  [t('fields.sku'), props.asset.sku],
  [
    t(`common.${props.asset.kind}`),
    props.asset.downloadName || assetDownloadName(props.asset),
    true,
  ],
  [t('fields.platform'), props.asset.platform],
  [t('fields.theme'), props.asset.themeTags.join('、')],
  [t('fields.source'), props.asset.sourceTags.join('、')],
  [t('fields.aspectRatio'), props.asset.aspectRatioTags.join('、')],
  [t('fields.vehicleBrand'), props.asset.vehicleBrandTags.join('、')],
  [t('fields.vehicleBrandModel'), props.asset.vehicleBrandModel],
  [t('fields.commercialUseStatus'), props.asset.commercialUseStatusTags.join('、')],
  [t('fields.licenseTerm'), props.asset.licenseTerm],
]);
let previous: Element | null = null;
function onKey(event: KeyboardEvent) {
  if (event.key === 'Escape') emit('close');
  if (event.key === 'Tab') {
    const items = Array.from(
      document.querySelectorAll<HTMLElement>(
        '.ref-detail button:not(:disabled), .ref-detail a[href], .ref-detail a[role="button"], .ref-detail video, .download-notice button',
      ),
    );
    const first = items[0],
      last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first?.focus();
    }
  }
}
onMounted(() => {
  previous = document.activeElement;
  document.body.style.overflow = 'hidden';
  document.addEventListener('keydown', onKey);
  closeButton.value?.focus();
  if (!props.asset.demo && props.asset.url) void prepareDownload();
});
onUnmounted(() => {
  disposed = true;
  preparation?.abort();
  document.body.style.overflow = '';
  document.removeEventListener('keydown', onKey);
  (previous as HTMLElement)?.focus();
  clearTimeout(noticeTimer);
  clearTimeout(downloadTimer);
  videoElement.value?.pause();
});
</script>

<style scoped>
.preview-loading {
  opacity: 0;
}
.ref-image-loading {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  color: #fff;
  font-size: 14px;
  pointer-events: none;
}
.ref-retry {
  display: block;
  margin-top: 8px;
  text-decoration: underline;
}
.ref-download[aria-disabled='true'] {
  opacity: 0.65;
  cursor: wait;
}
.ref-download-frame {
  display: none;
}
.ref-download-help {
  margin: 12px 0 0;
  color: #6b7280;
  font-size: 13px;
  line-height: 1.7;
}
.ref-download-fallbacks {
  display: flex;
  flex-wrap: wrap;
  gap: 12px 18px;
  margin-top: 10px;
  font-size: 13px;
}
.ref-download-fallbacks a,
.ref-download-fallbacks button {
  padding: 4px 0;
  color: #2563eb;
  text-decoration: underline;
}
.download-notice {
  position: fixed;
  top: 20px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 140;
  display: flex;
  align-items: center;
  gap: 9px;
  width: max-content;
  max-width: min(440px, calc(100vw - 32px));
  padding: 13px 15px;
  border: 1px solid #b7ebcf;
  border-radius: 6px;
  background: #ecfff4;
  color: #15803d;
  box-shadow: 0 3px 12px #0002;
  font-size: 13px;
  line-height: 1.6;
}
.download-notice > svg {
  flex-shrink: 0;
}
.download-notice span {
  min-width: 0;
  overflow-wrap: anywhere;
}
.download-notice button {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 26px;
  height: 26px;
  color: inherit;
}
.download-notice.failed {
  border-color: #fecaca;
  background: #fff1f1;
  color: #b91c1c;
}
@media (max-width: 767px) {
  .ref-download-help,
  .ref-download-fallbacks {
    font-size: 15px;
  }
  .download-notice {
    top: 16px;
    font-size: 15px;
  }
}
</style>
