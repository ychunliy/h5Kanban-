import { createApp } from 'vue';
import { createRouter, createWebHistory, START_LOCATION } from 'vue-router';
import App from './App.vue';
import Library from './views/Library.vue';
import Admin from './views/Admin.vue';
import Login from './views/Login.vue';
import Accounts from './views/Accounts.vue';
import { api } from './api';
import { i18n } from './i18n';
import './style.css';
import './login.css';
import './reference.css';
const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', component: Library, meta: { viewer: true } },
    { path: '/login', component: Login },
    { path: '/register', component: Login },
    { path: '/forgot-password', component: Login },
    { path: '/bind-email', component: Login, meta: { viewer: true } },
    { path: '/admin', component: Admin },
    { path: '/admin/h5-accounts', component: Accounts },
    { path: '/materials', redirect: '/admin' },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
});
router.beforeEach(async (to, from) => {
  if (!to.meta.viewer) return;
  // Opening or reloading the library starts at Home; browsing within it keeps filters.
  if (to.path === '/' && to.fullPath !== '/' && (from === START_LOCATION || from.path !== to.path))
    return { path: '/', replace: true };
  try {
    const session = await api<{ authenticated: boolean }>('/api/viewer/session');
    if (!session.authenticated) return { path: '/login', query: { redirect: to.fullPath } };
  } catch {
    return { path: '/login', query: { redirect: to.fullPath } };
  }
});
createApp(App).use(i18n).use(router).mount('#app');
