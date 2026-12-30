<template>
  <div
    v-if="environment"
    class="environment"
    :class="{ local: environment.startsWith('本地') }"
  >
    {{ environment }}
  </div>
  <header
    v-if="showChrome"
    class="site-header"
  >
    <RouterLink
      to="/"
      class="brand"
      :aria-label="$t('GRXPLORE 首页')"
      >GR<span class="brand-x">X</span>PLORE<span class="brand-dot">®</span></RouterLink
    >
    <div class="brand-divider"></div>
    <span class="header-label">MEDIA LIBRARY</span>
    <nav class="main-nav">
      <RouterLink to="/library">{{ $t('素材库') }}</RouterLink
      ><RouterLink
        v-if="$route.path.startsWith('/admin')"
        to="/admin"
        :class="{ selected: $route.path === '/admin' }"
        >{{ $t('素材管理') }}</RouterLink
      ><RouterLink
        v-if="$route.path.startsWith('/admin')"
        to="/admin/h5-accounts"
        :class="{ selected: $route.path === '/admin/h5-accounts' }"
        >{{ $t('H5登录信息') }} <ArrowUpRight :size="14"
      /></RouterLink>
    </nav>
  </header>
  <RouterView />
  <footer
    v-if="showChrome"
    class="site-footer"
  >
    <span>© {{ new Date().getFullYear() }} GRXPLORE</span
    ><span>BUILT FOR YOUR NEXT ADVENTURE <span class="footer-cross">↗</span></span>
  </footer>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import { ArrowUpRight } from 'lucide-vue-next';
const route = useRoute();
const environment =
  import.meta.env.HUB_DATA_MODE === 'staging'
    ? '本地开发 · 连接测试数据'
    : import.meta.env.HUB_DATA_MODE === 'local'
      ? '本地开发 · 独立数据'
      : location.hostname === 'h5kanban-test.geeksdom.com.cn'
        ? '测试环境 · 非正式业务数据'
        : '';
const showChrome = computed(
  () =>
    ![
      '/',
      '/library',
      '/products',
      '/login',
      '/register',
      '/forgot-password',
      '/bind-email',
    ].includes(route.path),
);
</script>

<style scoped>
.environment {
  padding: 5px 12px;
  text-align: center;
  font: 12px/18px system-ui;
  background: #e5f2ff;
  color: #164f85;
}
.environment.local {
  background: #fff1d6;
  color: #844408;
}
.environment:has(~ .products) {
  background: #e4e4e7;
  color: #414148;
}
.environment ~ :is(.hub, .reference-library, .auth-page, .products) {
  min-height: calc(100dvh - 28px);
}
</style>
