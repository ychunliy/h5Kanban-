<template>
  <main
    class="reference-library"
    :class="{ 'has-selection': checkedAssets.length }"
    :style="{ '--download-queue-height': `${batchHeight}px` }"
  >
    <header class="ref-header">
      <div class="ref-topbar">
        <button
          class="ref-title"
          @click="reset"
        >
          {{ $t('library.title') }}
        </button>
        <form
          class="ref-search"
          @submit.prevent="applySearch"
        >
          <Search :size="16" /><input
            ref="searchInput"
            v-model="search"
            :placeholder="$t('library.searchPlaceholder')"
            :aria-label="$t('common.searchAssets')"
          /><button
            v-if="search"
            type="button"
            :aria-label="$t('common.clearSearch')"
            @click="search = ''"
          >
            <X :size="15" />
          </button>
        </form>
        <button
          class="ref-icon ref-refresh"
          :disabled="loading"
          :aria-label="$t('common.refresh')"
          @click="reset"
        >
          <RefreshCw
            :size="15"
            :class="{ spinning: loading }"
          />
        </button>
        <div class="ref-account-actions">
          <RouterLink
            v-if="!emailVerified"
            class="ref-icon"
            to="/bind-email"
            :aria-label="$t('auth.bindEmail')"
            :title="$t('auth.bindEmail')"
            ><Mail :size="16"
          /></RouterLink>
          <button
            class="ref-icon ref-logout"
            :aria-label="$t('common.logout')"
            @click="logout"
          >
            <LogOut :size="16" />
          </button>
        </div>
      </div>
      <nav
        class="ref-breadcrumb"
        :aria-label="$t('library.navigation')"
      >
        <button @click="reset">{{ $t('common.home') }}</button>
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
          ><ChevronRight :size="11" /><span>{{
            $t('library.search', { query: route.query.q })
          }}</span></template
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
        <h2>{{ $t('library.unable') }}</h2>
        <p>{{ localizeError(error) }}</p>
        <button
          class="ref-action"
          @click="load"
        >
          {{ $t('common.retry') }}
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
        <p>{{ $t('library.loading') }}</p>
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
          <h2>{{ $t('common.videos') }}</h2>
          <p>{{ $t('library.assetCount', { count: catalog.videos }) }}</p>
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
          <h2>{{ $t('common.images') }}</h2>
          <p>{{ $t('library.assetCount', { count: catalog.images }) }}</p>
        </button>
      </div>
      <template v-else>
        <button
          class="ref-back"
          @click="back"
        >
          <ArrowLeft :size="12" />{{ $t('common.back') }}
        </button>
        <div class="ref-section-label">
          <h1>{{ stageLabel }}</h1>
          <span v-if="!stage">{{ $t('library.itemCount', { count: data.total }) }}</span>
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
              v-if="catalog.total"
              class="ref-group-card browse-card"
              @click="setQuery({ stage: undefined })"
            >
              <span
                v-if="stage !== 'model'"
                class="ref-square"
                ><FolderOpen :size="18"
              /></span>
              <span class="ref-count">{{ catalog.total }}</span>
              <h2>{{ $t('library.all') }}</h2>
            </button>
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
            v-if="!catalog.total"
            class="ref-empty"
          >
            <FolderOpen :size="28" />
            <h2>{{ $t('library.empty') }}</h2>
            <p>{{ $t('library.emptyDescription') }}</p>
          </div>
        </template>
        <template v-else>
          <div
            v-if="data.items.some((asset) => !asset.demo)"
            class="selection-tools"
          >
            <button
              :disabled="batchLocked"
              @click="togglePage"
            >
              {{ $t(allPageSelected ? 'library.deselectPage' : 'library.selectPage') }}
            </button>
          </div>
          <p
            v-if="selectionError"
            role="alert"
            class="selection-error"
          >
            {{ $t(selectionError, { count: MAX_BATCH_FILES }) }}
          </p>
          <div
            v-if="!data.items.length"
            class="ref-empty"
          >
            <Search :size="28" />
            <h2>{{ $t('library.noMatches') }}</h2>
            <p>{{ $t('library.noMatchesDescription') }}</p>
            <button
              class="ref-action"
              @click="reset"
            >
              {{ $t('common.home') }}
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
              :selected="checked.has(asset.id)"
              :selection-disabled="batchLocked"
              @toggle="toggleAsset"
              @open="selected = $event"
            />
          </div>
          <div
            v-if="data.total"
            class="ref-pagination"
          >
            <div>
              <button
                :aria-label="$t('common.previous')"
                :disabled="page <= 1"
                @click="setQuery({ page: String(page - 1) })"
              >
                <ChevronLeft :size="13" /></button
              ><span>{{ page }}</span
              ><button
                :aria-label="$t('common.next')"
                :disabled="page >= pageCount"
                @click="setQuery({ page: String(page + 1) })"
              >
                <ChevronRight :size="13" />
              </button>
            </div>
            <p>{{ $t('library.pagination', { page, pages: pageCount, count: data.total }) }}</p>
          </div>
        </template>
      </template>
    </section>
    <BatchDownloadBar
      :assets="checkedAssets"
      @clear="clearSelection"
      @restore="addAssets([$event])"
      @lock="batchLocked = $event"
      @resize="batchHeight = $event"
    />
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
import { useI18n } from 'vue-i18n';
import { localizeError } from '../i18n';
import { MAX_BATCH_FILES } from '../../shared/downloads';
import BatchDownloadBar from '../components/BatchDownloadBar.vue';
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
  Mail,
} from 'lucide-vue-next';
import type { Asset, AssetPage, Catalog } from '../../shared/types';
import { api } from '../api';
import AssetCard from '../components/AssetCard.vue';
import AssetDetail from '../components/AssetDetail.vue';

const { t } = useI18n();
const emailVerified = ref(true);
onMounted(async () => {
  try {
    emailVerified.value =
      (await api<{ user: { emailVerified: boolean } | null }>('/api/viewer/session')).user
        ?.emailVerified ?? true;
  } catch {
    /* The route guard handles authentication failures. */
  }
});
const route = useRoute(),
  router = useRouter();
const search = ref(String(route.query.q || '')),
  loading = ref(true),
  error = ref<unknown>('');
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
const stageLabel = computed(() =>
  t(
    { type: 'library.selectType', series: 'library.selectSeries', model: 'library.selectModel' }[
      stage.value
    ] || 'library.all',
  ),
);
const kindLabel = computed(() =>
  t(
    kind.value === 'video'
      ? 'common.videos'
      : kind.value === 'image'
        ? 'common.images'
        : 'library.all',
  ),
);
const checked = ref(new Map<string, Asset>());
const checkedAssets = computed(() => [...checked.value.values()]);
const batchLocked = ref(false),
  batchHeight = ref(240),
  selectionError = ref('');
const allPageSelected = computed(() => {
  const selectable = data.value.items.filter((asset) => !asset.demo);
  return selectable.length > 0 && selectable.every((asset) => checked.value.has(asset.id));
});
function addAssets(assets: Asset[]) {
  const next = new Map(checked.value);
  for (const asset of assets) if (!asset.demo) next.set(asset.id, asset);
  if (next.size > MAX_BATCH_FILES) {
    selectionError.value = 'library.limit';
    return;
  }
  checked.value = next;
  selectionError.value = '';
}
function toggleAsset(asset: Asset) {
  if (batchLocked.value || asset.demo) return;
  selectionError.value = '';
  if (checked.value.has(asset.id)) checked.value.delete(asset.id);
  else addAssets([asset]);
}
function togglePage() {
  if (batchLocked.value) return;
  selectionError.value = '';
  if (allPageSelected.value) for (const asset of data.value.items) checked.value.delete(asset.id);
  else addAssets(data.value.items);
}
function clearSelection() {
  if (!batchLocked.value) {
    checked.value.clear();
    selectionError.value = '';
  }
}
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
    if (!batchLocked.value)
      for (const asset of assets.items)
        if (checked.value.has(asset.id)) checked.value.set(asset.id, asset);
    catalog.value = counts;
    const last = Math.max(1, Math.ceil(assets.total / assets.pageSize));
    if (page.value > last) setQuery({ page: String(last) });
  } catch (e) {
    if (id === requestId) error.value = e;
  } finally {
    if (id === requestId) loading.value = false;
  }
}
function setQuery(values: Record<string, string | undefined>) {
  router.push({ path: '/', query: { ...route.query, page: undefined, ...values } });
}
async function reset() {
  clearTimeout(searchTimer);
  search.value = '';
  selected.value = null;
  batchLocked.value = false;
  checked.value.clear();
  selectionError.value = '';
  if (route.fullPath === '/') await load();
  else await router.replace('/');
  window.scrollTo(0, 0);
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
  else if (!stage.value && route.query.series) goTo('series');
  else if (!stage.value && route.query.type) goTo('type');
  else if (!stage.value && kind.value) goTo('kind');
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
function restorePage(event: PageTransitionEvent) {
  if (event.persisted) void reset();
}
async function logout() {
  try {
    await api('/api/viewer/logout', { method: 'POST' });
    await router.push('/login');
  } catch (e) {
    error.value = e;
  }
}
onMounted(() => {
  load();
  document.addEventListener('keydown', focusSearch);
  window.addEventListener('pageshow', restorePage);
});
onUnmounted(() => {
  clearTimeout(searchTimer);
  requestId++;
  document.removeEventListener('keydown', focusSearch);
  window.removeEventListener('pageshow', restorePage);
});
</script>

<style scoped>
.reference-library.has-selection {
  padding-bottom: calc(var(--download-queue-height, 240px) + 20px);
}
.selection-tools {
  display: flex;
  justify-content: flex-end;
  margin: -8px 0 14px;
}
.selection-tools button {
  font-size: 13px;
  border: 1px solid #ccc;
  padding: 8px 12px;
  background: #fff;
  border-radius: 4px;
  min-height: 40px;
}
.selection-error {
  color: #b91c1c;
  margin: 0 0 12px;
  font-size: 14px;
}
@media (min-width: 768px) and (max-width: 1000px) {
  .ref-topbar {
    flex-wrap: wrap;
    gap: 12px;
  }
  .ref-search {
    flex: 1;
    min-width: 180px;
  }
}
@media (max-width: 767px) {
  .selection-tools button {
    font-size: 15px;
  }
}
</style>
