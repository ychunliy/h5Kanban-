<template>
  <article
    ref="card"
    class="ref-asset asset-card"
    :class="{ 'is-selected': selected }"
  >
    <button
      class="asset-open"
      @click="$emit('open', asset)"
    >
      <div class="ref-cover">
        <img
          v-if="coverUrl && !coverFailed"
          :src="coverUrl"
          :alt="asset.name"
          loading="lazy"
          decoding="async"
          @error="coverFailed = true"
        />
        <video
          v-else-if="
            asset.kind === 'video' &&
            !asset.demo &&
            !asset.importedFromOss &&
            asset.url &&
            visible &&
            !previewFailed
          "
          :src="`${asset.url}#t=0.1`"
          muted
          playsinline
          preload="metadata"
          aria-hidden="true"
          @loadeddata="previewReady = true"
          @error="previewFailed = true"
        />
        <div
          v-if="(!coverUrl || coverFailed) && !previewReady"
          class="ref-cover-fallback"
        >
          <Play :size="32" />
          <span v-if="coverFailed">{{ t('library.previewUnavailable') }}</span>
        </div>
        <span class="ref-media-chip">{{ t(`common.${asset.kind}`) }}</span
        ><span
          v-if="asset.demo"
          class="ref-demo-chip"
          >{{ t('common.demo') }}</span
        >
      </div>
      <div class="ref-caption">
        <h3 :title="asset.name">{{ asset.name }}</h3>
        <div class="ref-tags">
          <span
            v-for="tag in [
              ...new Set([...asset.seriesTags, ...asset.modelTags, ...asset.typeTags]),
            ]"
            :key="tag"
            >{{ tag }}</span
          >
        </div>
      </div>
    </button>
    <label
      v-if="!asset.demo"
      class="asset-selection"
    >
      <input
        type="checkbox"
        :checked="selected"
        :disabled="selectionDisabled"
        :aria-label="
          t(selected ? 'library.deselectAsset' : 'library.selectAsset', { name: asset.name })
        "
        @change="toggleSelection"
      />
      <span aria-hidden="true"
        ><Check
          v-if="selected"
          :size="16"
          :stroke-width="3"
      /></span>
    </label>
  </article>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue';
import { Check, Play } from 'lucide-vue-next';
import { useI18n } from 'vue-i18n';
import type { Asset } from '../../shared/types';
const props = defineProps<{ asset: Asset; selected?: boolean; selectionDisabled?: boolean }>();
const emit = defineEmits<{ open: [asset: Asset]; toggle: [asset: Asset] }>();
const { t } = useI18n();
async function toggleSelection(event: Event) {
  emit('toggle', props.asset);
  await nextTick();
  // Restore the native checkbox when the parent rejects a selection at the batch limit.
  (event.target as HTMLInputElement).checked = !!props.selected;
}
const coverUrl = computed(
  () =>
    props.asset.coverUrl ||
    (props.asset.kind === 'video' && props.asset.importedFromOss
      ? `/api/assets/${props.asset.id}/cover`
      : ''),
);
const coverFailed = ref(false),
  previewFailed = ref(false),
  previewReady = ref(false);
const visible = ref(false),
  card = ref<HTMLElement>();
let observer: IntersectionObserver | undefined;
onMounted(() => {
  if (!card.value || !('IntersectionObserver' in window)) {
    visible.value = true;
    return;
  }
  observer = new IntersectionObserver(
    ([entry]) => {
      if (entry?.isIntersecting) {
        visible.value = true;
        observer?.disconnect();
      }
    },
    { rootMargin: '150px' },
  );
  observer.observe(card.value);
});
onUnmounted(() => observer?.disconnect());
</script>

<style scoped>
.asset-card {
  position: relative;
}
.asset-card.is-selected {
  border-color: #111;
  box-shadow: 0 0 0 1px #111;
}
.asset-open {
  display: block;
  padding: 0;
  width: 100%;
  text-align: left;
}
.asset-selection {
  position: absolute;
  top: 1px;
  left: 1px;
  width: 44px;
  height: 44px;
  display: grid;
  place-items: center;
  cursor: pointer;
}
.asset-selection input {
  position: absolute;
  inset: 0;
  width: 44px;
  height: 44px;
  margin: 0;
  opacity: 0;
  cursor: pointer;
}
.asset-selection > span {
  width: 24px;
  height: 24px;
  display: grid;
  place-items: center;
  border: 1.5px solid #999;
  border-radius: 50%;
  background: #fff;
  color: #fff;
  pointer-events: none;
}
.asset-selection input:checked + span {
  background: #171717;
  border-color: #fff;
}
.asset-selection input:focus-visible + span {
  outline: 3px solid #2563eb;
  outline-offset: 2px;
}
.asset-selection input:disabled + span {
  opacity: 0.55;
}
.ref-cover > video {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  pointer-events: none;
}
.ref-cover-fallback {
  position: absolute;
  inset: 0;
  flex-direction: column;
  gap: 8px;
}
.ref-cover-fallback span {
  font-size: 12px;
}
</style>
