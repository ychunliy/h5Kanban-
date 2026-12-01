<template>
  <main class="reference-library">
    <header class="ref-header">
      <div class="ref-topbar">
        <button
          class="ref-title"
          @click="reset"
        >
          Social Media Assets
        </button>
        <form
          class="ref-search"
          @submit.prevent="applySearch"
        >
          <Search :size="16" /><input
            ref="searchInput"
            v-model="search"
            placeholder="Search by series, model, or file name"
            aria-label="搜索素材"
          /><button
            v-if="search"
            type="button"
            aria-label="清空搜索"
            @click="search = ''"
          >
            <X :size="15" />
          </button>
        </form>
        <button
          class="ref-icon ref-refresh"
          :disabled="loading"
          aria-label="刷新素材"
          @click="load"
        >
          <RefreshCw
            :size="15"
            :class="{ spinning: loading }"
          />
        </button>
        <button
          class="ref-icon ref-logout"
          aria-label="退出素材库"
          @click="logout"
        >
          <LogOut :size="16" />
        </button>
      </div>
      <nav
        class="ref-breadcrumb"
        aria-label="素材导航"
      >
        <button @click="reset">Home</button>
        <template v-if="kind"
          ><ChevronRight :size="11" /><button @click="goTo('kind')">
            {{ kindLabel }}
          </button></template
        >
        <template v-if="route.query.type"
          ><ChevronRight :size="11" /><button @click="goTo('type')">
            {{ route.query.type }}
          </button></template
        >
        <template v-if="route.query.series"
          ><ChevronRight :size="11" /><button @click="goTo('series')">
            {{ route.query.series }}
          </button></template
        >
        <template v-if="route.query.model"
          ><ChevronRight :size="11" /><span>{{ route.query.model }}</span></template
        >
        <template v-if="route.query.q"
          ><ChevronRight :size="11" /><span>Search: {{ route.query.q }}</span></template
        >
      </nav>
    </header>

    <section
      class="ref-content"
      :class="{ 'ref-home': home, 'ref-browse': !!stage, 'ref-results': !home && !stage }"
    >
      <div
        v-if="error"
        class="ref-empty"
        role="alert"
      >
        <FolderOpen :size="28" />
        <h2>Unable to load assets</h2>
        <p>{{ error }}</p>
        <button
          class="ref-action"
          @click="load"
        >
          Retry
        </button>
      </div>
      <div
        v-else-if="loading"
        class="ref-empty"
        aria-busy="true"
      >
        <RefreshCw
          :size="21"
          class="spinning"
        />
        <p>Loading assets…</p>
      </div>
      <div
        v-else-if="home"
        class="ref-home-grid"
      >
        <button
          class="ref-home-card category-card"
          @click="chooseKind('video')"
        >
          <span class="ref-square"><Video :size="22" /></span
          ><ChevronRight
            :size="18"
            class="ref-card-arrow"
          />
          <h2>Videos</h2>
          <p>{{ catalog.videos }} assets</p>
        </button>
        <button
          class="ref-home-card category-card"
          @click="chooseKind('image')"
        >
          <span class="ref-square"><Image :size="22" /></span
          ><ChevronRight
            :size="18"
            class="ref-card-arrow"
          />
          <h2>Images</h2>
          <p>{{ catalog.images }} assets</p>
        </button>
      </div>
      <template v-else>
        <button
          class="ref-back"
          @click="back"
        >
          <ArrowLeft :size="12" />Back
        </button>
        <div class="ref-section-label">
          <h1>{{ stageLabel }}</h1>
          <span v-if="!stage">{{ data.total }} items</span>
        </div>
        <template v-if="stage">
          <p
            v-if="stage === 'model' && route.query.series"
            class="ref-model-label"
          >
            {{ route.query.series }}
          </p>
          <div
            class="ref-group-grid"
            :class="`ref-stage-${stage}`"
          >
            <button
              v-for="item in groups"
              :key="item.name"
              class="ref-group-card browse-card"
              @click="chooseGroup(item.name)"
            >
              <span
                v-if="stage !== 'model'"
                class="ref-square"
                ><Camera
                  v-if="stage === 'type'"
                  :size="18"
                /><span v-else>{{ item.name.charAt(0) }}</span></span
              >
              <span class="ref-count">{{ item.count }}</span>
              <h2>{{ item.name }}</h2>
            </button>
          </div>
          <div
            v-if="!groups.length"
            class="ref-empty"
          >
            <FolderOpen :size="28" />
            <h2>No assets yet</h2>
            <p>There are no published assets in this category.</p>
          </div>
        </template>
        <template v-else>
          <div
            v-if="!data.items.length"
            class="ref-empty"
          >
            <Search :size="28" />
            <h2>No matching assets</h2>
            <p>Try another search or return to Home.</p>
            <button
              class="ref-action"
              @click="reset"
            >
              Home
            </button>
          </div>
          <div
            v-else
            class="ref-assets"
          >
            <AssetCard
              v-for="asset in data.items"
              :key="asset.id"
              :asset="asset"
              @open="selected = $event"
            />
          </div>
          <div
            v-if="data.total"
            class="ref-pagination"
          >
            <div>
              <button
                aria-label="上一页"
                :disabled="page <= 1"
                @click="setQuery({ page: String(page - 1) })"
              >
                <ChevronLeft :size="13" /></button
              ><span>{{ page }}</span
              ><button
                aria-label="下一页"
                :disabled="page >= pageCount"
                @click="setQuery({ page: String(page + 1) })"
              >
                <ChevronRight :size="13" />
              </button>
            </div>
            <p>Page {{ page }} / {{ pageCount }} · {{ data.total }} assets</p>
          </div>
        </template>
      </template>
    </section>
    <AssetDetail
      v-if="selected"
      :key="selected.id"
      :asset="selected"
      @close="selected = null"
    />
  </main>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
  Search,
  ArrowLeft,
  ChevronRight,
  ChevronLeft,
  RefreshCw,
  Image,
  Video,
  Camera,
  X,
  FolderOpen,
  LogOut,
} from 'lucide-vue-next';
import type { Asset, AssetPage, Catalog } from '../../shared/types';
import { api } from '../api';
import AssetCard from '../components/AssetCard.vue';
import AssetDetail from '../components/AssetDetail.vue';

const route = useRoute(),
  router = useRouter();
const search = ref(String(route.query.q || '')),
  loading = ref(true),
  error = ref('');
const data = ref<AssetPage>({ items: [], total: 0, page: 1, pageSize: 12 });
const catalog = ref<Catalog>({
  total: 0,
  images: 0,
  videos: 0,
  types: [],
  series: [],
  models: [],
  demo: false,
});
const selected = ref<Asset | null>(null),
  searchInput = ref<HTMLInputElement>();
const kind = computed(() => String(route.query.kind || ''));
const stage = computed(() => String(route.query.stage || ''));
const home = computed(
  () =>
    !kind.value &&
    !route.query.q &&
    !stage.value &&
    !route.query.type &&
    !route.query.series &&
    !route.query.model,
);
const page = computed(() => Math.max(1, Number(route.query.page) || 1));
const pageCount = computed(() => Math.max(1, Math.ceil(data.value.total / data.value.pageSize)));
const groups = computed(() =>
  stage.value === 'type'
    ? catalog.value.types
    : stage.value === 'series'
      ? catalog.value.series
      : catalog.value.models,
);
const stageLabel = computed(
  () =>
    ({ type: 'SELECT TYPE', series: 'SELECT SERIES', model: 'SELECT MODEL' })[stage.value] ||
    'ALL ASSETS',
);
const kindLabel = computed(() =>
  kind.value === 'video' ? 'Videos' : kind.value === 'image' ? 'Images' : 'All assets',
);
let requestId = 0,
  searchTimer: ReturnType<typeof setTimeout> | undefined;

async function load() {
  const id = ++requestId;
  loading.value = true;
  error.value = '';
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(route.query))
    if (value && key !== 'stage') params.set(key, String(value));
  params.set('pageSize', '12');
  const catalogParams = new URLSearchParams(params);
  catalogParams.delete('page');
  catalogParams.delete('pageSize');
  try {
    const [assets, counts] = await Promise.all([
      api<AssetPage>(`/api/assets?${params}`),
      api<Catalog>(`/api/catalog?${catalogParams}`),
    ]);
    if (id !== requestId) return;
    data.value = assets;
    catalog.value = counts;
    const last = Math.max(1, Math.ceil(assets.total / assets.pageSize));
    if (page.value > last) setQuery({ page: String(last) });
  } catch (e) {
    if (id === requestId) error.value = (e as Error).message;
  } finally {
    if (id === requestId) loading.value = false;
  }
}
function setQuery(values: Record<string, string | undefined>) {
  router.push({ path: '/', query: { ...route.query, page: undefined, ...values } });
}
function reset() {
  clearTimeout(searchTimer);
  search.value = '';
  router.push('/');
}
function chooseKind(value: string) {
  clearTimeout(searchTimer);
  search.value = '';
  router.push({ path: '/', query: { kind: value, stage: 'type' } });
}
function chooseGroup(name: string) {
  if (stage.value === 'type') setQuery({ type: name, stage: 'series' });
  else if (stage.value === 'series') setQuery({ series: name, stage: 'model' });
  else setQuery({ model: name, stage: undefined });
}
function goTo(level: 'kind' | 'type' | 'series') {
  if (level === 'kind')
    setQuery({ type: undefined, series: undefined, model: undefined, q: undefined, stage: 'type' });
  else if (level === 'type')
    setQuery({ series: undefined, model: undefined, q: undefined, stage: 'series' });
  else setQuery({ model: undefined, q: undefined, stage: 'model' });
}
function back() {
  if (route.query.q) {
    setQuery({
      q: undefined,
      stage: route.query.model
        ? undefined
        : route.query.series
          ? 'model'
          : route.query.type
            ? 'series'
            : kind.value
              ? 'type'
              : undefined,
    });
    return;
  }
  if (!stage.value && route.query.model) goTo('series');
  else if (stage.value === 'model') goTo('type');
  else if (stage.value === 'series') goTo('kind');
  else reset();
}
function applySearch() {
  clearTimeout(searchTimer);
  const q = search.value.trim();
  if (q === String(route.query.q || '')) return;
  setQuery({
    q: q || undefined,
    stage: q
      ? undefined
      : route.query.model
        ? undefined
        : route.query.series
          ? 'model'
          : route.query.type
            ? 'series'
            : kind.value
              ? 'type'
              : undefined,
  });
}
watch(search, () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(applySearch, 350);
});
watch(
  () => route.query,
  () => {
    clearTimeout(searchTimer);
    search.value = String(route.query.q || '');
    load();
  },
);
function focusSearch(event: KeyboardEvent) {
  if (
    event.key !== '/' ||
    event.ctrlKey ||
    event.metaKey ||
    event.altKey ||
    /INPUT|TEXTAREA|SELECT/.test((event.target as HTMLElement)?.tagName)
  )
    return;
  event.preventDefault();
  searchInput.value?.focus();
}
async function logout() {
  try {
    await api('/api/viewer/logout', { method: 'POST' });
    await router.push('/login');
  } catch (e) {
    error.value = (e as Error).message;
  }
}
onMounted(() => {
  load();
  document.addEventListener('keydown', focusSearch);
});
onUnmounted(() => {
  clearTimeout(searchTimer);
  requestId++;
  document.removeEventListener('keydown', focusSearch);
});
</script>
