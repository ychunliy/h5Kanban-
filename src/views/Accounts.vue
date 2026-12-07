<template>
  <main class="admin-main">
    <div class="admin-heading">
      <div>
        <span class="green-kicker">ACCESS MANAGEMENT</span>
        <h1>H5登录信息</h1>
        <p>统一管理 PC／H5 素材库的访问账号。</p>
      </div>
      <RouterLink
        to="/admin"
        class="button secondary"
        ><ArrowLeft :size="16" />素材管理</RouterLink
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
      <h3>请先登录管理员工作台</h3>
      <RouterLink
        to="/admin"
        class="button primary"
        >管理员登录</RouterLink
      >
    </section>
    <template v-else>
      <div
        v-if="success"
        class="success-banner"
      >
        {{ success }}
      </div>
      <div
        v-if="error"
        class="error-banner"
      >
        {{ error }}
      </div>
      <section class="admin-panel">
        <div class="admin-toolbar">
          <div class="admin-table-title">
            <h2>访问账号</h2>
            <span>{{ total }} 个账号</span>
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
                placeholder="搜索登录名或邮箱，回车查询"
                aria-label="搜索H5账号"
              />
            </div>
            <button
              type="button"
              class="button primary"
              @click="open()"
            >
              <Plus :size="16" />新增账号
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
          <h3>暂无登录账号</h3>
          <p>新增账号后，用户即可登录素材库。</p>
          <button
            class="button primary"
            @click="open()"
          >
            新增账号
          </button>
        </div>
        <div
          v-else
          class="table-scroll"
        >
          <table class="asset-table">
            <thead>
              <tr>
                <th>登录名</th>
                <th>邮箱</th>
                <th>密码</th>
                <th>状态</th>
                <th>最近登录</th>
                <th>备注</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="account in items"
                :key="account.id"
              >
                <td>{{ account.username }}</td>
                <td>{{ account.email || '未绑定' }}</td>
                <td>
                  <span>{{ account.passwordAvailable ? '••••••' : '尚未记录' }}</span
                  ><button
                    class="text-button"
                    :disabled="passwordBusy === account.id"
                    @click="showPassword(account)"
                  >
                    {{ passwordBusy === account.id ? '正在读取…' : '查看密码' }}
                  </button>
                </td>
                <td>
                  <span
                    class="status-tag"
                    :class="account.enabled ? 'published' : 'draft'"
                    >{{ account.enabled ? '启用' : '停用' }}</span
                  >
                </td>
                <td>
                  {{
                    account.lastLoginAt
                      ? new Date(account.lastLoginAt).toLocaleString('zh-CN')
                      : '尚未登录'
                  }}
                </td>
                <td class="account-remark">{{ account.remark || '—' }}</td>
                <td>
                  <div class="table-actions">
                    <button
                      class="text-button"
                      @click="toggle(account)"
                    >
                      {{ account.enabled ? '停用' : '启用' }}</button
                    ><button
                      class="icon-button"
                      :aria-label="'编辑账号 ' + account.username"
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
          <span>点击“查看密码”可查看该账号密码。</span>
          <div class="pagination">
            <button
              :disabled="page <= 1"
              @click="
                page--;
                load();
              "
            >
              上一页</button
            ><span>{{ page }}</span
            ><button
              :disabled="page * 12 >= total"
              @click="
                page++;
                load();
              "
            >
              下一页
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
          <h2 id="account-editor-title">{{ editing ? '编辑登录信息' : '新增H5账号' }}</h2>
          <button
            type="button"
            class="icon-button"
            :disabled="busy"
            aria-label="关闭"
            @click="editor?.close()"
          >
            <X :size="21" />
          </button>
        </header>
        <div class="editor-content">
          <div class="editor-fields">
            <label class="full-width"
              >登录名 *<input
                v-model="form.username"
                required
                minlength="3"
                maxlength="80"
                pattern="[a-zA-Z0-9_.@\-]+"
                placeholder="字母、数字、_、.、@、-"
            /></label>
            <label class="full-width"
              >{{ editing ? '重置密码（留空则不修改）' : '密码 *'
              }}<input
                v-model="form.password"
                :required="!editing"
                type="password"
                minlength="6"
                maxlength="128"
                autocomplete="new-password"
                placeholder="至少6位"
              /><small>重置密码后，账号原有的登录会立即失效。</small></label
            >
            <label
              >账号状态<select v-model="form.enabled">
                <option :value="true">启用</option>
                <option :value="false">停用</option>
              </select></label
            ><label
              >备注<input
                v-model="form.remark"
                maxlength="500"
            /></label>
          </div>
          <div
            v-if="formError"
            class="error-banner"
          >
            {{ formError }}
          </div>
        </div>
        <footer class="editor-footer">
          <button
            type="button"
            class="button secondary"
            :disabled="busy"
            @click="editor?.close()"
          >
            取消</button
          ><button
            class="button primary"
            :disabled="busy"
          >
            {{ busy ? '正在保存…' : '保存账号' }}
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
        <h2 id="password-title">查看密码</h2>
        <button
          class="icon-button"
          aria-label="关闭密码"
          @click="clearPassword"
        >
          <X :size="21" />
        </button>
      </header>
      <div class="editor-content">
        <label
          >登录名<input
            :value="passwordUsername"
            readonly /></label
        ><label class="password-value"
          >密码<input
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
          关闭
        </button>
      </footer>
    </dialog>
  </main>
</template>

<script setup lang="ts">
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
    error.value = '旧密码尚未记录，用户重新登录一次或重置密码后即可查看';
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
    if (request === passwordRequest) error.value = (e as Error).message;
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
    error.value = (e as Error).message;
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
      ? '账号信息已更新；重置密码或停用账号会立即撤销原登录。'
      : '账号已创建，可以用于登录 PC／H5 素材库。';
    await load();
  } catch (e) {
    formError.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}
async function toggle(account: H5Account) {
  if (
    !confirm('确定' + (account.enabled ? '停用' : '启用') + '账号「' + account.username + '」吗？')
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
    error.value = (e as Error).message;
  }
}
onMounted(async () => {
  try {
    const result = await api<{ authenticated: boolean }>('/api/auth/session');
    authenticated.value = result.authenticated;
    if (authenticated.value) await load();
  } catch (e) {
    error.value = (e as Error).message;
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
