<template>
  <main class="admin-main">
    <div class="admin-heading">
      <div>
        <span class="green-kicker">ACCESS MANAGEMENT</span>
        <h1>{{ $t("H5登录信息") }}</h1>
        <p>{{ $t("统一管理 PC／H5 素材库的访问账号。") }}</p>
      </div>
      <RouterLink
        to="/admin"
        class="button secondary"
        ><ArrowLeft :size="16" />{{ $t("素材管理") }}</RouterLink
      >
    </div>
    <div
      v-if="checking"
      class="empty-state"
    >
      <LoaderCircle class="spinning" />
    </div>
    <section
      v-else-if="!authenticated"
      class="empty-state"
    >
      <LockKeyhole :size="32" />
      <h3>{{ $t("请先登录管理员工作台") }}</h3>
      <RouterLink
        to="/admin"
        class="button primary"
        >{{ $t("管理员登录") }}</RouterLink
      >
    </section>
    <template v-else>
      <div
        v-if="success"
        class="success-banner"
      >
        {{ $t(success) }}
      </div>
      <div
        v-if="error"
        class="error-banner"
      >
        {{ $t(error) }}
      </div>
      <section class="admin-panel">
        <div class="admin-toolbar">
          <div class="admin-table-title">
            <h2>{{ $t("访问账号") }}</h2>
            <span>{{ total }} {{ $t("个账号") }}</span>
          </div>
          <form
            class="admin-filters"
            @submit.prevent="
              page = 1;
              load();
            "
          >
            <div class="search-box">
              <Search :size="17" /><input
                v-model="q"
                :placeholder='$t("搜索登录名或邮箱，回车查询")'
                :aria-label='$t("搜索H5账号")'
              />
            </div>
            <button
              type="button"
              class="button primary"
              @click="open()"
            >
              <Plus :size="16" />{{ $t("新增账号") }}
            </button>
          </form>
        </div>
        <div
          v-if="loading"
          class="empty-state"
        >
          <LoaderCircle class="spinning" />
        </div>
        <div
          v-else-if="!items.length"
          class="empty-state"
        >
          <Users :size="32" />
          <h3>{{ $t("暂无登录账号") }}</h3>
          <p>{{ $t("新增账号后，用户即可登录素材库。") }}</p>
          <button
            class="button primary"
            @click="open()"
          >
            {{ $t("新增账号") }}
          </button>
        </div>
        <div
          v-else
          class="table-scroll"
        >
          <table class="asset-table">
            <thead>
              <tr>
                <th>{{ $t("登录名") }}</th>
                <th>{{ $t("邮箱") }}</th>
                <th>{{ $t("密码") }}</th>
                <th>{{ $t("状态") }}</th>
                <th>{{ $t("最近登录") }}</th>
                <th>{{ $t("备注") }}</th>
                <th>{{ $t("操作") }}</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="account in items"
                :key="account.id"
              >
                <td>{{ account.username }}</td>
                <td>{{ account.email || $t("未绑定") }}</td>
                <td>
                  <span>{{ account.passwordAvailable ? '••••••' : $t("尚未记录") }}</span
                  ><button
                    class="text-button"
                    :disabled="passwordBusy === account.id"
                    @click="showPassword(account)"
                  >
                    {{ passwordBusy === account.id ? $t("正在读取…") : $t("查看密码") }}
                  </button>
                </td>
                <td>
                  <span
                    class="status-tag"
                    :class="account.enabled ? 'published' : 'draft'"
                    >{{ account.enabled ? $t("启用") : $t("停用") }}</span
                  >
                </td>
                <td>
                  {{
                    account.lastLoginAt
                      ? new Date(account.lastLoginAt).toLocaleString(locale)
                      : $t("尚未登录")
                  }}
                </td>
                <td class="account-remark">{{ account.remark || '—' }}</td>
                <td>
                  <div class="table-actions">
                    <button
                      class="text-button"
                      @click="toggle(account)"
                    >
                      {{ account.enabled ? $t("停用") : $t("启用") }}</button
                    ><button
                      class="icon-button"
                      :aria-label="$t('编辑账号 ') + account.username"
                      @click="open(account)"
                    >
                      <Pencil :size="16" />
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div class="pagination-row">
          <span>{{ $t("点击“查看密码”可查看该账号密码。") }}</span>
          <div class="pagination">
            <button
              :disabled="page <= 1"
              @click="
                page--;
                load();
              "
            >
              {{ $t("上一页") }}</button
            ><span>{{ page }}</span
            ><button
              :disabled="page * 12 >= total"
              @click="
                page++;
                load();
              "
            >
              {{ $t("下一页") }}
            </button>
          </div>
        </div>
      </section>
    </template>
    <dialog
      ref="editor"
      class="editor-dialog"
      aria-labelledby="account-editor-title"
      @close="form.password = ''"
      @cancel="busy && $event.preventDefault()"
    >
      <form @submit.prevent="save">
        <header class="modal-header">
          <h2 id="account-editor-title">{{ editing ? $t("编辑登录信息") : $t("新增H5账号") }}</h2>
          <button
            type="button"
            class="icon-button"
            :disabled="busy"
            :aria-label='$t("关闭")'
            @click="editor?.close()"
          >
            <X :size="21" />
          </button>
        </header>
        <div class="editor-content">
          <div class="editor-fields">
            <label class="full-width"
              >{{ $t("登录名 *") }}<input
                v-model="form.username"
                required
                minlength="3"
                maxlength="80"
                pattern="[a-zA-Z0-9_.@\-]+"
                :placeholder='$t("字母、数字、_、.、@、-")'
            /></label>
            <label class="full-width"
              >{{ editing ? $t("重置密码（留空则不修改）") : $t("密码 *")
              }}<input
                v-model="form.password"
                :required="!editing"
                type="password"
                minlength="6"
                maxlength="128"
                autocomplete="new-password"
                :placeholder='$t("至少6位")'
              /><small>{{ $t("重置密码后，账号原有的登录会立即失效。") }}</small></label
            >
            <label
              >{{ $t("账号状态") }}<select v-model="form.enabled">
                <option :value="true">{{ $t("启用") }}</option>
                <option :value="false">{{ $t("停用") }}</option>
              </select></label
            ><label
              >{{ $t("备注") }}<input
                v-model="form.remark"
                maxlength="500"
            /></label>
          </div>
          <div
            v-if="formError"
            class="error-banner"
          >
            {{ $t(formError) }}
          </div>
        </div>
        <footer class="editor-footer">
          <button
            type="button"
            class="button secondary"
            :disabled="busy"
            @click="editor?.close()"
          >
            {{ $t("取消") }}</button
          ><button
            class="button primary"
            :disabled="busy"
          >
            {{ busy ? $t("正在保存…") : $t("保存账号") }}
          </button>
        </footer>
      </form>
    </dialog>
    <dialog
      ref="passwordDialog"
      class="editor-dialog password-dialog"
      aria-labelledby="password-title"
      @close="clearPassword"
    >
      <header class="modal-header">
        <h2 id="password-title">{{ $t("查看密码") }}</h2>
        <button
          class="icon-button"
          :aria-label='$t("关闭密码")'
          @click="clearPassword"
        >
          <X :size="21" />
        </button>
      </header>
      <div class="editor-content">
        <label
          >{{ $t("登录名") }}<input
            :value="passwordUsername"
            readonly /></label
        ><label class="password-value"
          >{{ $t("密码") }}<input
            :value="passwordValue"
            readonly
            autocomplete="off"
        /></label>
      </div>
      <footer class="editor-footer">
        <button
          class="button secondary"
          @click="clearPassword"
        >
          {{ $t("关闭") }}
        </button>
      </footer>
    </dialog>
  </main>
</template>

<script setup lang="ts">
import { t, locale } from '../i18n';

import { onMounted, onUnmounted, ref, reactive } from 'vue';
import {
  Plus,
  Search,
  Pencil,
  X,
  LockKeyhole,
  Users,
  ArrowLeft,
  LoaderCircle,
} from 'lucide-vue-next';
import type { H5Account } from '../../shared/types';
import { api } from '../api';
import { localizeError } from '../i18n';
const authenticated = ref(false),
  checking = ref(true),
  error = ref(''),
  success = ref(''),
  busy = ref(false),
  loading = ref(false);
const q = ref(''),
  page = ref(1),
  total = ref(0),
  items = ref<H5Account[]>([]),
  editor = ref<HTMLDialogElement>();
const editing = ref<H5Account | null>(null),
  formError = ref('');
const form = reactive({ username: '', password: '', enabled: true, remark: '' });
const passwordDialog = ref<HTMLDialogElement>(),
  passwordValue = ref(''),
  passwordUsername = ref(''),
  passwordBusy = ref('');
let passwordRequest = 0;
function clearPassword() {
  passwordRequest++;
  passwordValue.value = '';
  passwordUsername.value = '';
  passwordBusy.value = '';
  passwordDialog.value?.close();
}
async function showPassword(account: H5Account) {
  clearPassword();
  if (!account.passwordAvailable) {
    error.value = t("旧密码尚未记录，用户重新登录一次或重置密码后即可查看");
    return;
  }
  const request = ++passwordRequest;
  passwordBusy.value = account.id;
  error.value = '';
  try {
    const result = await api<{ password: string }>(
      '/api/admin/h5-accounts/' + account.id + '/password',
      { method: 'POST', body: '{}' },
    );
    if (request !== passwordRequest) return;
    passwordValue.value = result.password;
    passwordUsername.value = account.username;
    passwordDialog.value?.showModal();
  } catch (e) {
    if (request === passwordRequest) error.value = localizeError(e);
  } finally {
    if (request === passwordRequest) passwordBusy.value = '';
  }
}
async function load() {
  clearPassword();
  loading.value = true;
  error.value = '';
  try {
    const result = await api<{ items: H5Account[]; total: number }>(
      '/api/admin/h5-accounts?q=' + encodeURIComponent(q.value) + '&page=' + page.value,
    );
    items.value = result.items;
    total.value = result.total;
  } catch (e) {
    error.value = localizeError(e);
  } finally {
    loading.value = false;
  }
}
function open(account: H5Account | null = null) {
  clearPassword();
  editing.value = account;
  formError.value = '';
  Object.assign(form, {
    username: account?.username || '',
    password: '',
    enabled: account?.enabled ?? true,
    remark: account?.remark || '',
  });
  editor.value?.showModal();
}
async function save() {
  busy.value = true;
  formError.value = '';
  try {
    await api('/api/admin/h5-accounts' + (editing.value ? '/' + editing.value.id : ''), {
      method: editing.value ? 'PATCH' : 'POST',
      body: JSON.stringify(form),
    });
    editor.value?.close();
    form.password = '';
    success.value = editing.value
      ? t("账号信息已更新；重置密码或停用账号会立即撤销原登录。")
      : t("账号已创建，可以用于登录 PC／H5 素材库。");
    await load();
  } catch (e) {
    formError.value = localizeError(e);
  } finally {
    busy.value = false;
  }
}
async function toggle(account: H5Account) {
  if (
    !confirm(t('确定{p0}账号「{p1}」？', { p0: account.enabled ? t('停用') : t('启用'), p1: account.username }))
  )
    return;
  clearPassword();
  try {
    await api('/api/admin/h5-accounts/' + account.id, {
      method: 'PATCH',
      body: JSON.stringify({ enabled: !account.enabled }),
    });
    await load();
  } catch (e) {
    error.value = localizeError(e);
  }
}
onMounted(async () => {
  try {
    const result = await api<{ authenticated: boolean }>('/api/auth/session');
    authenticated.value = result.authenticated;
    if (authenticated.value) await load();
  } catch (e) {
    error.value = localizeError(e);
  } finally {
    checking.value = false;
  }
});
onUnmounted(clearPassword);
</script>

<style scoped>
.password-dialog {
  max-width: 420px;
}
.password-value {
  margin-top: 20px;
}
.asset-table td > .text-button {
  margin-left: 12px;
}
</style>
