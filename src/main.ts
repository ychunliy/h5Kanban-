import { createApp } from 'vue';
import { createRouter, createWebHistory } from 'vue-router';
import App from './App.vue';
import Library from './views/Library.vue';
import Admin from './views/Admin.vue';
import Login from './views/Login.vue';
import Accounts from './views/Accounts.vue';
import { api } from './api';
import './style.css';
import './login.css';
import './reference.css';
const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', component: Library, meta: { viewer: true } },
    { path: '/login', component: Login },
    { path: '/register', component: Login },
    { path: '/admin', component: Admin },
    { path: '/admin/h5-accounts', component: Accounts },
    { path: '/materials', redirect: '/admin' },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
});
router.beforeEach(async (to) => {
  if (!to.meta.viewer) return;
  try {
    const session = await api<{ authenticated: boolean }>('/api/viewer/session');
    if (!session.authenticated) return { path: '/login', query: { redirect: to.fullPath } };
  } catch {
    return { path: '/login', query: { redirect: to.fullPath } };
  }
});
createApp(App).use(router).mount('#app');
