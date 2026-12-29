<template>
  <main class="admin-main">
    <div
      v-if="checking"
      class="empty-state"
    >
      <LoaderCircle
        class="spinning"
        :size="26"
      />
      <p>{{ $t('正在检查登录状态…') }}</p>
    </div>
    <section
      v-else-if="!authenticated"
      class="login-layout"
    >
      <div class="login-intro">
        <span class="green-kicker">GRXPLORE / ASSET WORKSPACE</span>
        <h1>{{ $t('每一份素材，') }}<br />{{ $t('都有条理。') }}</h1>
        <p>{{ $t('上传、整理与发布，') }}<br />{{ $t('让好内容从这里出发。') }}</p>
        <span class="intro-decor">+</span>
      </div>
      <form
        class="login-form"
        @submit.prevent="login"
      >
        <span class="login-icon"><LockKeyhole :size="24" /></span>
        <h2>{{ $t('登录素材管理') }}</h2>
        <p>{{ $t('使用管理员账号进入工作台') }}</p>
        <label
          >{{ $t('账号')
          }}<input
            v-model="username"
            autocomplete="username"
            required
            maxlength="100" /></label
        ><label
          >{{ $t('密码')
          }}<input
            v-model="password"
            autocomplete="current-password"
            type="password"
            required
        /></label>
        <div
          v-if="error"
          class="error-banner"
          role="alert"
        >
          {{ $t(error) }}
        </div>
        <button
          class="button primary"
          :disabled="loggingIn"
        >
          <LoaderCircle
            v-if="loggingIn"
            class="spinning"
            :size="17"
          />{{ loggingIn ? $t('正在登录…') : $t('进入工作台') }}<ArrowUpRight :size="17" /></button
        ><span class="login-help"
          >{{ $t('本地账号在首次设置时生成，保存在项目的 .env 中。') }}<br />{{
            $t('ERP 统一登录将在接入现有后台时配置。')
          }}</span
        >
      </form>
    </section>
    <template v-else>
      <div class="admin-heading">
        <div>
          <span class="green-kicker">ASSET WORKSPACE</span>
          <h1>{{ $t('素材管理') }}</h1>
          <p>{{ $t('管理每一份品牌素材，发布后同步展示。') }}</p>
        </div>
        <div class="admin-heading-actions">
          <RouterLink
            to="/library"
            class="button secondary"
            ><Eye :size="16" />{{ $t('查看展示站') }}</RouterLink
          ><button
            class="icon-button"
            :aria-label="$t('退出登录')"
            @click="logout"
          >
            <LogOut :size="19" />
          </button>
        </div>
      </div>
      <div class="stats-grid">
        <article>
          <Package :size="21" /><span>{{ $t('素材总数') }}</span
          ><strong>{{ stats.total }}</strong
          ><small>ALL ASSETS</small>
        </article>
        <article>
          <Globe :size="21" /><span>{{ $t('已发布') }}</span
          ><strong>{{ stats.published }}</strong
          ><small>LIVE ON LIBRARY</small>
        </article>
        <article>
          <FileClock :size="21" /><span>{{ $t('已下架') }}</span
          ><strong>{{ stats.drafts }}</strong
          ><small>NOT PUBLISHED</small>
        </article>
        <article>
          <HardDrive :size="21" /><span>{{ $t('文件总大小') }}</span
          ><strong>{{ stats.bytes ? fileSize(stats.bytes) : '0 MB' }}</strong
          ><small>ORIGINAL FILES</small>
        </article>
      </div>
      <div
        v-if="success"
        class="success-banner"
        role="status"
      >
        <Check :size="17" />{{ $t(success)
        }}<button
          class="icon-button"
          :aria-label="$t('关闭提示')"
          @click="success = ''"
        >
          <X :size="16" />
        </button>
      </div>
      <div
        v-if="error"
        class="error-banner"
        role="alert"
      >
        {{ $t(error)
        }}<button
          class="text-button"
          @click="load"
        >
          {{ $t('重试') }}
        </button>
      </div>
      <section class="admin-panel">
        <div class="admin-toolbar">
          <div class="admin-table-title">
            <h2>{{ $t('素材列表') }}</h2>
            <span>{{ data.total }} {{ $t('个素材') }}</span>
          </div>
          <div class="admin-filters">
            <div class="search-box">
              <Search :size="17" /><input
                v-model="search"
                :placeholder="$t('搜索名称、系列、型号或 SKU')"
                :aria-label="$t('搜索管理素材')"
              />
            </div>
            <select
              v-model="status"
              :aria-label="$t('筛选发布状态')"
            >
              <option value="">{{ $t('全部状态') }}</option>
              <option value="published">{{ $t('已发布') }}</option>
              <option value="draft">{{ $t('已下架') }}</option></select
            ><button
              class="button secondary"
              :disabled="!!busyId || publishingAll || loading"
              @click="publishAll"
            >
              {{ publishingAll ? $t('正在发布…') : $t('全部发布') }}</button
            ><button
              class="button primary"
              @click="openEditor()"
            >
              <Plus :size="18" />{{ $t('上传素材') }}
            </button>
          </div>
        </div>
        <div
          v-if="loading"
          class="empty-state"
        >
          <LoaderCircle
            class="spinning"
            :size="26"
          />
          <p>{{ $t('正在加载素材…') }}</p>
        </div>
        <div
          v-else-if="!data.items.length"
          class="empty-state"
        >
          <FolderOpen :size="32" />
          <h3>{{ $t('暂无素材') }}</h3>
          <p>{{ $t('上传第一份图片或视频，开始整理品牌素材。') }}</p>
          <button
            class="button primary"
            @click="openEditor()"
          >
            <Plus :size="17" />{{ $t('上传素材') }}
          </button>
        </div>
        <div
          v-else
          class="table-scroll"
        >
          <table class="asset-table">
            <thead>
              <tr>
                <th>{{ $t('素材') }}</th>
                <th>{{ $t('系列 / 型号') }}</th>
                <th>{{ $t('类型') }}</th>
                <th>{{ $t('状态') }}</th>
                <th>{{ $t('操作人') }}</th>
                <th>{{ $t('上传时间') }}</th>
                <th class="table-actions-heading">{{ $t('操作') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="asset in data.items"
                :key="asset.id"
              >
                <td>
                  <button
                    class="table-asset"
                    @click="selected = asset"
                  >
                    <img
                      v-if="asset.coverUrl"
                      :src="asset.coverUrl"
                      alt=""
                    /><span
                      v-else
                      class="table-thumb"
                      ><Film :size="20" /></span
                    ><span
                      ><strong>{{ asset.name }}</strong
                      ><small>{{
                        asset.demo
                          ? $t('DEMO · 演示素材')
                          : $t('{p0} · {p1}', {
                              p0: asset.kind === 'video' ? $t('视频') : $t('图片'),
                              p1: fileSize(asset.size),
                            })
                      }}</small></span
                    >
                  </button>
                </td>
                <td>
                  <span>{{ asset.seriesTags.join('、') }}</span
                  ><small class="table-sub">{{ asset.modelTags.join('、') }}</small>
                </td>
                <td>{{ asset.typeTags.join('、') }}</td>
                <td>
                  <span
                    class="status-tag"
                    :class="asset.status"
                    ><span></span
                    >{{ asset.status === 'published' ? $t('已发布') : $t('已下架') }}</span
                  >
                </td>
                <td>{{ asset.operatorName || '—' }}</td>
                <td class="date-cell">
                  {{ new Date(asset.createdAt).toLocaleDateString(locale) }}
                </td>
                <td>
                  <div class="table-actions">
                    <button
                      class="text-button"
                      :disabled="!!busyId || publishingAll"
                      @click="changeStatus(asset)"
                    >
                      {{ asset.status === 'published' ? $t('下架') : $t('发布') }}</button
                    ><button
                      class="icon-button"
                      :aria-label="$t('编辑 {p0}', { p0: asset.name })"
                      @click="openEditor(asset)"
                    >
                      <Pencil :size="16" /></button
                    ><button
                      class="icon-button danger"
                      :disabled="!!busyId || publishingAll"
                      :aria-label="$t('删除 {p0}', { p0: asset.name })"
                      @click="remove(asset)"
                    >
                      <Trash2 :size="16" />
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div class="pagination-row">
          <span>{{ $t('共') }} {{ data.total }} {{ $t('个素材') }}</span>
          <div class="pagination">
            <button
              :disabled="page <= 1 || loading"
              @click="
                page--;
                load();
              "
            >
              {{ $t('上一页') }}</button
            ><span>{{ page }} / {{ pageCount }}</span
            ><button
              :disabled="page >= pageCount || loading"
              @click="
                page++;
                load();
              "
            >
              {{ $t('下一页') }}
            </button>
          </div>
        </div>
      </section>
      <p class="integration-note">
        {{
          $t(
            '当前为独立素材工作台。接入现有 ERP 后，将沿用后台菜单与登录权限；产品关联需要对接 ERP 产品接口。',
          )
        }}
      </p>
    </template>
    <dialog
      ref="dialog"
      class="editor-dialog"
      @cancel="saving ? $event.preventDefault() : closeEditor()"
    >
      <form @submit.prevent="save">
        <header class="modal-header">
          <div>
            <span class="green-kicker">ASSET EDITOR</span>
            <h2>{{ editing ? $t('编辑素材') : $t('上传新素材') }}</h2>
          </div>
          <button
            type="button"
            class="icon-button"
            :disabled="saving"
            :aria-label="$t('关闭编辑')"
            @click="closeEditor"
          >
            <X :size="22" />
          </button>
        </header>
        <div class="editor-content">
          <div
            v-if="!editing"
            class="upload-area"
          >
            <label class="upload-drop"
              ><input
                type="file"
                accept="image/jpeg,image/png,image/gif,image/webp,video/mp4,video/quicktime,video/webm"
                :disabled="saving"
                @change="selectFile"
              /><img
                v-if="preview && form.kind === 'image'"
                :src="preview"
                :alt="$t('待上传图片预览')"
              /><video
                v-else-if="preview"
                :src="preview"
                controls
                playsinline
              /><template v-else
                ><UploadCloud :size="32" /><strong>{{ $t('选择图片或视频') }}</strong
                ><span>JPG / PNG / WebP / GIF / MP4 / MOV / WebM</span
                ><small>{{ $t('单文件默认最大 200MB，可在服务器配置中调整') }}</small></template
              ></label
            >
            <div
              v-if="uploadFile"
              class="selected-filename"
            >
              {{ uploadFile.name }} · {{ fileSize(uploadFile.size) }}
            </div>
          </div>
          <div class="editor-fields">
            <label class="full-width"
              >{{ $t('Product / 素材名称（自动生成） >')
              }}<input
                :value="generatedName"
                readonly
                :placeholder="$t('选择下方字段后自动生成')"
              /><small>{{
                $t('按字段顺序生成；空值跳过，多选用 + 连接。未填写字段时保留原名称。')
              }}</small></label
            >
            <div>
              <label for="asset-sourceType">{{ $t('Source Type / 来源类型') }}</label
              ><CategoryTags
                id="asset-sourceType"
                v-model="form.sourceTypeTags"
                :options="options.sourceType"
              />
            </div>
            <div>
              <label for="asset-type">{{ $t('Type / 内容类型') }}</label
              ><CategoryTags
                id="asset-type"
                v-model="form.typeTags"
                :options="options.type"
              />
            </div>
            <div>
              <label for="asset-series">{{ $t('系列') }}</label
              ><CategoryTags
                id="asset-series"
                v-model="form.seriesTags"
                :options="[...SERIES_OPTIONS]"
                :allow-create="false"
              />
            </div>
            <div>
              <label for="asset-model">{{ $t('Model / 型号') }}</label
              ><CategoryTags
                id="asset-model"
                v-model="form.modelTags"
                :options="options.model"
              />
            </div>
            <label
              >SKU<input
                v-model="form.sku"
                maxlength="100"
                :placeholder="$t('输入 SKU')"
            /></label>
            <label
              >{{ $t('Platform / 平台')
              }}<input
                v-model="form.platform"
                maxlength="100"
                :placeholder="$t('输入平台')"
            /></label>
            <div
              v-for="item in optionalFields.filter(
                (item) => !['sourceType', 'commercialUseStatus'].includes(item.field),
              )"
              :key="item.field"
            >
              <label :for="`asset-${item.field}`">{{ $t(item.label) }}</label
              ><CategoryTags
                :id="`asset-${item.field}`"
                v-model="form[item.key]"
                :options="options[item.field]"
              />
            </div>
            <label
              >{{ $t('Vehicle Brand Model / 车辆型号')
              }}<input
                v-model="form.vehicleBrandModel"
                maxlength="100"
                :placeholder="$t('输入车辆型号')"
            /></label>
            <div>
              <label for="asset-commercial">{{ $t('Commercial Use Status / 商用状态') }}</label
              ><CategoryTags
                id="asset-commercial"
                v-model="form.commercialUseStatusTags"
                :options="options.commercialUseStatus"
              />
            </div>
            <label
              >{{ $t('License Term / 授权期限')
              }}<input
                v-model="form.licenseTerm"
                maxlength="200"
                :placeholder="$t('输入授权期限')"
            /></label>
            <label
              >{{ $t('文件类型')
              }}<select
                v-model="form.kind"
                :disabled="!!editing || !!uploadFile"
              >
                <option value="image">{{ $t('图片 Image') }}</option>
                <option value="video">{{ $t('视频 Video') }}</option>
              </select></label
            >
            <label
              >{{ $t('发布状态')
              }}<select v-model="form.status">
                <option value="draft">{{ $t('已下架') }}</option>
                <option value="published">{{ $t('已发布') }}</option>
              </select></label
            >
          </div>
          <div
            v-if="formError"
            class="error-banner"
            role="alert"
          >
            {{ $t(formError) }}
          </div>
          <div
            v-if="saving && !editing"
            class="upload-progress"
          >
            <div>
              <span>{{ $t('上传进度') }}</span
              ><strong>{{ progress }}%</strong>
            </div>
            <progress
              :value="progress"
              max="100"
            ></progress
            ><small v-if="progress === 100">{{ $t('文件已传输，正在校验和保存…') }}</small>
          </div>
        </div>
        <footer class="editor-footer">
          <span>{{ $t('名称由已填写的字段自动生成') }}</span
          ><button
            type="button"
            class="button secondary"
            :disabled="saving"
            @click="closeEditor"
          >
            {{ $t('取消') }}</button
          ><button
            class="button primary"
            :disabled="saving"
          >
            <LoaderCircle
              v-if="saving"
              class="spinning"
              :size="16"
            /><Check
              v-else
              :size="16"
            />{{
              saving ? $t('正在保存…') : form.status === 'published' ? $t('保存并发布') : $t('保存')
            }}
          </button>
        </footer>
      </form>
    </dialog>
    <AssetDetail
      v-if="selected"
      :key="selected.id"
      :asset="selected"
      @close="selected = null"
    />
  </main>
</template>

<script setup lang="ts">
import { t, locale } from '../i18n';

import { computed, nextTick, onMounted, onUnmounted, reactive, ref, watch } from 'vue';
import {
  Plus,
  Search,
  ArrowUpRight,
  LogOut,
  UploadCloud,
  X,
  Image,
  Film,
  Pencil,
  Trash2,
  Check,
  LoaderCircle,
  FolderOpen,
  LockKeyhole,
  Package,
  Globe,
  FileClock,
  HardDrive,
  Eye,
} from 'lucide-vue-next';
import type { Asset, AssetPage, MetadataOptions } from '../../shared/types';
import { SERIES_OPTIONS } from '../../shared/types';
import { assetDisplayName, originalAssetStem } from '../../shared/asset-names';
import { api, fileSize, uploadAsset } from '../api';
import { localizeError } from '../i18n';
import AssetDetail from '../components/AssetDetail.vue';
import CategoryTags from '../components/CategoryTags.vue';
const checking = ref(true),
  authenticated = ref(false),
  username = ref('admin'),
  password = ref(''),
  loggingIn = ref(false);
const error = ref(''),
  success = ref(''),
  loading = ref(false),
  search = ref(''),
  status = ref(''),
  page = ref(1);
const data = ref<AssetPage>({ items: [], total: 0, page: 1, pageSize: 12 });
const stats = ref({ total: 0, published: 0, drafts: 0, bytes: 0 });
const dialog = ref<HTMLDialogElement>(),
  editing = ref<Asset | null>(null),
  selected = ref<Asset | null>(null);
const formError = ref(''),
  saving = ref(false),
  progress = ref(0),
  uploadFile = ref<File | null>(null),
  preview = ref('');
const optionalFields = [
  { field: 'sourceType', key: 'sourceTypeTags', label: 'Source Type / 来源类型' },
  { field: 'theme', key: 'themeTags', label: 'Theme / 主题' },
  { field: 'source', key: 'sourceTags', label: 'Source / 来源' },
  { field: 'aspectRatio', key: 'aspectRatioTags', label: 'Aspect ratio / 画幅比例' },
  { field: 'vehicleBrand', key: 'vehicleBrandTags', label: 'Vehicle Brand / 车辆品牌' },
  {
    field: 'commercialUseStatus',
    key: 'commercialUseStatusTags',
    label: 'Commercial Use Status / 商用状态',
  },
] as const;
const newMaterial = () => ({
  name: '',
  kind: 'image',
  typeTags: ['Lifestyle'],
  seriesTags: [] as string[],
  modelTags: [] as string[],
  sourceTypeTags: [] as string[],
  themeTags: [] as string[],
  sourceTags: [] as string[],
  aspectRatioTags: [] as string[],
  vehicleBrandTags: [] as string[],
  commercialUseStatusTags: [] as string[],
  sku: '',
  platform: '',
  vehicleBrandModel: '',
  licenseTerm: '',
  status: 'published',
});
const form = reactive(newMaterial());
const generatedName = computed(() =>
  assetDisplayName(
    form,
    editing.value?.name || (uploadFile.value ? originalAssetStem(uploadFile.value.name) : ''),
  ),
);
const options = ref<MetadataOptions>({
  type: [],
  series: [],
  model: [],
  sku: [],
  platform: [],
  creator: [],
  theme: [],
  source: [],
  sourceType: [],
  aspectRatio: [],
  vehicleBrand: [],
  commercialUseStatus: [],
});
const pageCount = computed(() => Math.max(1, Math.ceil(data.value.total / 12)));
let timer: ReturnType<typeof setTimeout>,
  loadId = 0;
async function session() {
  try {
    const result = await api<{ authenticated: boolean }>('/api/auth/session');
    authenticated.value = result.authenticated;
    if (authenticated.value) await load();
  } catch (e) {
    error.value = localizeError(e);
  } finally {
    checking.value = false;
  }
}
async function login() {
  loggingIn.value = true;
  error.value = '';
  try {
    await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username: username.value, password: password.value }),
    });
    authenticated.value = true;
    password.value = '';
    await load();
  } catch (e) {
    error.value = localizeError(e);
  } finally {
    loggingIn.value = false;
  }
}
async function logout() {
  try {
    await api('/api/auth/logout', { method: 'POST' });
    authenticated.value = false;
    success.value = '';
  } catch (e) {
    error.value = localizeError(e);
  }
}
async function load() {
  if (!authenticated.value) return;
  const id = ++loadId;
  loading.value = true;
  error.value = '';
  try {
    const params = new URLSearchParams({
      q: search.value,
      status: status.value,
      page: String(page.value),
    });
    const [assets, summary] = await Promise.all([
      api<AssetPage>(`/api/admin/assets?${params}`),
      api<typeof stats.value>('/api/admin/stats'),
    ]);
    if (id !== loadId) return;
    data.value = assets;
    stats.value = summary;
    if (page.value > 1 && !assets.items.length) {
      page.value--;
      load();
    }
  } catch (e) {
    if (id === loadId) error.value = localizeError(e);
  } finally {
    if (id === loadId) loading.value = false;
  }
}
watch(search, () => {
  clearTimeout(timer);
  timer = setTimeout(() => {
    page.value = 1;
    load();
  }, 350);
});
watch(status, () => {
  page.value = 1;
  load();
});
function releasePreview() {
  if (preview.value.startsWith('blob:')) URL.revokeObjectURL(preview.value);
  preview.value = '';
}
async function openEditor(asset: Asset | null = null) {
  editing.value = asset;
  uploadFile.value = null;
  formError.value = '';
  progress.value = 0;
  releasePreview();
  const values = asset || newMaterial();
  for (const key of Object.keys(form) as (keyof typeof form)[]) {
    const value = values[key];
    Object.assign(form, { [key]: Array.isArray(value) ? [...value] : value });
  }
  void api<MetadataOptions>('/api/admin/metadata-options').then(
    (result) => {
      options.value = result;
    },
    () => {},
  );
  await nextTick();
  dialog.value?.showModal();
}
function closeEditor() {
  if (!saving.value) {
    dialog.value?.close();
    releasePreview();
  }
}
function selectFile(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0];
  if (!file) return;
  releasePreview();
  uploadFile.value = file;
  form.kind = file.type.startsWith('video/') ? 'video' : 'image';
  preview.value = URL.createObjectURL(file);
}
async function save() {
  formError.value = '';
  if (!editing.value && !uploadFile.value) {
    formError.value = t('请先选择素材文件');
    return;
  }
  saving.value = true;
  const values = { ...form, name: generatedName.value };
  try {
    if (editing.value)
      await api(`/api/admin/assets/${editing.value.id}`, {
        method: 'PATCH',
        body: JSON.stringify(values),
      });
    else {
      const body = new FormData();
      for (const [key, value] of Object.entries(values))
        body.append(key, Array.isArray(value) ? JSON.stringify(value) : value);
      body.append('file', uploadFile.value!);
      await uploadAsset(body, (p) => (progress.value = p));
    }
    success.value =
      form.status === 'published'
        ? t('素材已发布，展示端刷新后即可看到。')
        : t('素材已保存，当前为已下架状态。');
    saving.value = false;
    closeEditor();
    await load();
  } catch (e) {
    formError.value = localizeError(e);
  } finally {
    saving.value = false;
  }
}
const busyId = ref('');
const publishingAll = ref(false);
async function publishAll() {
  if (busyId.value || publishingAll.value) return;
  publishingAll.value = true;
  error.value = '';
  try {
    const result = await api<{ published: number }>('/api/admin/assets/publish-all', {
      method: 'POST',
      body: '{}',
    });
    page.value = 1;
    search.value = '';
    status.value = 'published';
    success.value = result.published
      ? t('已发布 {p0} 条素材，展示端刷新后即可看到。', { p0: result.published })
      : t('全部素材均已发布。');
    await load();
  } catch (e) {
    error.value = localizeError(e);
  } finally {
    publishingAll.value = false;
  }
}
async function changeStatus(asset: Asset) {
  if (busyId.value || publishingAll.value) return;
  busyId.value = asset.id;
  error.value = '';
  try {
    const next = asset.status === 'published' ? 'draft' : 'published';
    await api(`/api/admin/assets/${asset.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: next }),
    });
    success.value =
      next === 'published'
        ? t('素材已发布，展示端刷新后即可看到。')
        : t('素材已下架，展示端将不再提供此素材。');
    await load();
  } catch (e) {
    error.value = localizeError(e);
  } finally {
    busyId.value = '';
  }
}
async function remove(asset: Asset) {
  if (busyId.value || publishingAll.value) return;
  const message = asset.importedFromOss
    ? t('确定删除「{p0}」的素材登记？OSS 原文件会保留。', { p0: asset.name })
    : t('确定删除「{p0}」及对应文件吗？此操作无法撤销。', { p0: asset.name });
  if (!window.confirm(message)) return;
  busyId.value = asset.id;
  try {
    await api(`/api/admin/assets/${asset.id}`, { method: 'DELETE' });
    success.value = t('素材已删除');
    await load();
  } catch (e) {
    error.value = localizeError(e);
  } finally {
    busyId.value = '';
  }
}
onMounted(session);
onUnmounted(() => {
  clearTimeout(timer);
  releasePreview();
});
</script>
