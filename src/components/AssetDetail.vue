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
            :title="asset.originalName || asset.name"
          >
            {{ asset.originalName || asset.name }}
          </h2>
          <button
            ref="closeButton"
            class="ref-icon"
            aria-label="关闭详情"
            @click="$emit('close')"
          >
            <X :size="18" />
          </button>
        </header>
        <div class="ref-detail-scroll">
          <div class="ref-preview">
            <video
              v-if="asset.kind === 'video' && !asset.demo"
              :src="asset.url"
              :poster="asset.coverUrl"
              controls
              playsinline
              preload="metadata"
              @error="mediaError = true"
            /><template v-else
              ><img
                :src="asset.coverUrl || asset.url"
                :alt="asset.name"
              /><span
                v-if="asset.kind === 'video'"
                class="ref-demo-video"
                ><Play :size="20" />演示封面 · 上传真实视频后可播放</span
              ></template
            >
          </div>
          <p
            v-if="mediaError"
            class="error-banner"
          >
            视频无法播放，请下载原文件或上传浏览器支持的 MP4 文件。
          </p>
          <p
            v-if="asset.demo"
            class="ref-demo-notice"
          >
            演示素材，不包含真实原文件。
          </p>
          <dl class="ref-detail-fields">
            <div
              v-for="[label, value] in fields"
              :key="label"
            >
              <dt>{{ label }}</dt>
              <dd :title="value">
                <a
                  v-if="['VIDEO', 'IMAGE'].includes(label) && !asset.demo"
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
            aria-label="原文件下载"
          >
            <h3>ORIGINAL LINK</h3>
            <template v-if="!asset.demo && asset.url"
              ><a
                class="ref-original-link"
                :href="originalLink"
                :title="originalLink"
                target="_blank"
                rel="noopener noreferrer"
                >{{ originalLink }}</a
              ><button
                type="button"
                class="ref-download"
                :disabled="downloading"
                :aria-busy="downloading"
                @click="downloadOriginal"
              >
                <LoaderCircle
                  v-if="downloading"
                  class="spinning"
                  :size="15"
                /><Download
                  v-else
                  :size="15"
                />{{ downloading ? 'Downloading…' : 'Download original' }}
              </button></template
            ><template v-else
              ><p class="ref-download-note">演示素材没有可下载的原文件，上传真实素材后即可下载。</p>
              <button
                class="ref-download"
                disabled
              >
                <Download :size="15" />Download original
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
      /><span>{{ downloadNotice }}</span
      ><button
        type="button"
        aria-label="关闭下载提示"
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
import type { Asset } from '../../shared/types';
const props = defineProps<{ asset: Asset }>();
const emit = defineEmits<{ close: [] }>();
const closeButton = ref<HTMLButtonElement>();
const mediaError = ref(false);
const downloading = ref(false),
  downloadNotice = ref(''),
  downloadFailed = ref(false);
let downloadController: AbortController | undefined;
let noticeTimer: ReturnType<typeof setTimeout> | undefined;
const pendingDownloads = new Map<string, ReturnType<typeof setTimeout>>();
async function downloadOriginal() {
  if (downloading.value || props.asset.demo) return;
  downloading.value = true;
  downloadNotice.value = '';
  clearTimeout(noticeTimer);
  downloadController = new AbortController();
  try {
    const response = await fetch(`/api/assets/${props.asset.id}/download`, {
      credentials: 'same-origin',
      signal: downloadController.signal,
    });
    if (!response.ok) {
      const data = await response.json().catch(() => null);
      throw new Error(
        response.status === 401
          ? '登录已失效，请重新登录后下载'
          : data?.message || '下载失败，请重试',
      );
    }
    const file = await response.blob();
    if (downloadController.signal.aborted) return;
    const url = URL.createObjectURL(file),
      link = document.createElement('a');
    link.href = url;
    link.download = props.asset.originalName || props.asset.name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    // Give the browser time to start saving before releasing the object URL.
    pendingDownloads.set(
      url,
      setTimeout(() => {
        URL.revokeObjectURL(url);
        pendingDownloads.delete(url);
      }, 60_000),
    );
    downloadFailed.value = false;
    downloadNotice.value = `Downloaded: ${link.download}`;
    noticeTimer = setTimeout(() => {
      downloadNotice.value = '';
    }, 5000);
  } catch (error) {
    if (downloadController.signal.aborted) return;
    downloadFailed.value = true;
    downloadNotice.value = error instanceof Error ? error.message : '下载失败，请重试';
  } finally {
    downloading.value = false;
  }
}
const originalLink = computed(() =>
  props.asset.url ? new URL(props.asset.url, location.origin).href : '',
);
const fields = computed(() => [
  ['PRODUCT', props.asset.name],
  ['SOURCE TYPE', props.asset.sourceTypeTags.join('、')],
  ['TYPE', props.asset.typeTags.join('、')],
  ['SERIES', props.asset.seriesTags.join('、')],
  ['MODEL', props.asset.modelTags.join('、')],
  ['SKU', props.asset.sku],
  [props.asset.kind === 'video' ? 'VIDEO' : 'IMAGE', props.asset.originalName || props.asset.name],
  ['PLATFORM', props.asset.platform],
  ['THEME', props.asset.themeTags.join('、')],
  ['SOURCE', props.asset.sourceTags.join('、')],
  ['ASPECT RATIO', props.asset.aspectRatioTags.join('、')],
  ['VEHICLE BRAND', props.asset.vehicleBrandTags.join('、')],
  ['VEHICLE BRAND MODEL', props.asset.vehicleBrandModel],
  ['COMMERCIAL USE STATUS', props.asset.commercialUseStatusTags.join('、')],
  ['LICENSE TERM', props.asset.licenseTerm],
]);
let previous: Element | null = null;
function onKey(event: KeyboardEvent) {
  if (event.key === 'Escape') emit('close');
  if (event.key === 'Tab') {
    const items = Array.from(
      document.querySelectorAll<HTMLElement>(
        '.ref-detail button:not(:disabled), .ref-detail a[href], .ref-detail video, .download-notice button',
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
});
onUnmounted(() => {
  document.body.style.overflow = '';
  document.removeEventListener('keydown', onKey);
  (previous as HTMLElement)?.focus();
  downloadController?.abort();
  clearTimeout(noticeTimer);
  for (const [url, timer] of pendingDownloads) {
    clearTimeout(timer);
    URL.revokeObjectURL(url);
  }
  pendingDownloads.clear();
});
</script>

<style scoped>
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
  .download-notice {
    top: 16px;
    font-size: 15px;
  }
}
</style>
