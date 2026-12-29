<template>
  <div
    class="hub-actions"
    @keydown.esc="open = false"
    @focusout="leave"
  >
    <button
      class="user"
      :aria-label="$t('auth.username')"
      :aria-expanded="open"
      @click="open = !open"
    >
      <UserRound :size="18" />
    </button>
    <div
      v-if="open"
      class="menu"
    >
      <strong>{{ viewer?.displayName || viewer?.username }}</strong>
      <RouterLink
        v-if="viewer && !viewer.emailVerified"
        to="/bind-email"
        ><Mail :size="15" />{{ $t('auth.bindEmail') }}</RouterLink
      >
      <button @click="logout"><LogOut :size="15" />{{ $t('common.logout') }}</button
      ><span
        v-if="error"
        role="alert"
        >{{ localizeError(error) }}</span
      >
    </div>
  </div>
</template>
<script setup lang="ts">
import { ref } from 'vue';
import { useRouter } from 'vue-router';
import { LogOut, Mail, UserRound } from 'lucide-vue-next';
import { localizeError } from '../i18n';
import { viewer } from '../hub';
import { api } from '../api';
const router = useRouter(),
  open = ref(false),
  error = ref<unknown>();
function leave(event: FocusEvent) {
  if (!(event.currentTarget as HTMLElement).contains(event.relatedTarget as Node | null))
    open.value = false;
}
async function logout() {
  try {
    await api('/api/viewer/logout', { method: 'POST' });
    viewer.value = null;
    await router.replace('/login');
  } catch (e) {
    error.value = e;
  }
}
</script>
<style scoped>
.hub-actions,
.user,
.menu a,
.menu button {
  display: flex;
  align-items: center;
  gap: 8px;
}
.hub-actions {
  position: relative;
  font-size: 13px;
  color: #25292a;
}
.user {
  width: 36px;
  height: 36px;
  justify-content: center;
  border: 1px solid #dedfe0;
  border-radius: 50%;
  background: white;
}
.menu {
  position: absolute;
  top: calc(100% + 8px);
  right: 0;
  min-width: 180px;
  max-width: 260px;
  background: white;
  padding: 8px;
  border: 1px solid #ddd;
  border-radius: 12px;
  box-shadow: 0 6px 30px #0001;
  z-index: 10;
  overflow-wrap: anywhere;
}
.menu strong,
.menu a,
.menu button {
  display: flex;
  padding: 10px;
  width: 100%;
  text-align: left;
}
.menu strong {
  display: block;
  border-bottom: 1px solid #eee;
}
.menu a:hover,
.menu button:hover {
  background: #f2f4f4;
}
</style>
