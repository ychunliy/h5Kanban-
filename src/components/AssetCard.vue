<template>
  <button
    class="ref-asset asset-card"
    @click="$emit('open', asset)"
  >
    <div class="ref-cover">
      <img
        v-if="asset.coverUrl"
        :src="asset.coverUrl"
        :alt="asset.name"
        loading="lazy"
      />
      <div
        v-else
        class="ref-cover-fallback"
      >
        <Play :size="32" />
      </div>
      <span class="ref-media-chip">{{ asset.kind === 'video' ? 'VIDEO' : 'IMAGE' }}</span
      ><span
        v-if="asset.demo"
        class="ref-demo-chip"
        >DEMO</span
      >
    </div>
    <div class="ref-caption">
      <h3 :title="asset.name">{{ asset.name }}</h3>
      <div class="ref-tags">
        <span
          v-for="tag in [...new Set([...asset.seriesTags, ...asset.modelTags, ...asset.typeTags])]"
          :key="tag"
          >{{ tag }}</span
        >
      </div>
    </div>
  </button>
</template>

<script setup lang="ts">
import { Play } from 'lucide-vue-next';
import type { Asset } from '../../shared/types';
defineProps<{ asset: Asset }>();
defineEmits<{ open: [asset: Asset] }>();
</script>
