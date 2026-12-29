import { createApp } from 'vue';
import { createRouter, createWebHistory } from 'vue-router';
import App from './App.vue';
import { viewer } from './hub';
import Hub from './views/Hub.vue';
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
  scrollBehavior(to, from, saved) {
    return saved || (to.path !== from.path ? { top: 0 } : false);
  },
  routes: [
    { path: '/', component: Hub, meta: { viewer: true } },
    { path: '/library', component: () => import('./views/Library.vue'), meta: { viewer: true } },
    { path: '/products', component: () => import('./views/Products.vue'), meta: { viewer: true } },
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
router.beforeEach(async (to) => {
  if (!to.meta.viewer) return;
  if (
    to.path === '/' &&
    ['kind', 'stage', 'series', 'model', 'type', 'q', 'page'].some((key) => key in to.query)
  )
    return { path: '/library', query: to.query, replace: true };
  try {
    const session = await api<{ authenticated: boolean; user: typeof viewer.value }>(
      '/api/viewer/session',
    );
    viewer.value = session.user;
    if (!session.authenticated) return { path: '/login', query: { redirect: to.fullPath } };
  } catch {
    return { path: '/login', query: { redirect: to.fullPath } };
  }
});
createApp(App).use(i18n).use(router).mount('#app');
