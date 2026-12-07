<template>
  <header
    v-if="showChrome"
    class="site-header"
  >
    <RouterLink
      to="/"
      class="brand"
      :aria-label='$t("GRXPLORE 首页")'
      >GR<span class="brand-x">X</span>PLORE<span class="brand-dot">®</span></RouterLink
    >
    <div class="brand-divider"></div>
    <span class="header-label">MEDIA LIBRARY</span>
    <nav class="main-nav">
      <RouterLink to="/">{{ $t("素材库") }}</RouterLink
      ><RouterLink
        v-if="$route.path.startsWith('/admin')"
        to="/admin"
        :class="{ selected: $route.path === '/admin' }"
        >{{ $t("素材管理") }}</RouterLink
      ><RouterLink
        v-if="$route.path.startsWith('/admin')"
        to="/admin/h5-accounts"
        :class="{ selected: $route.path === '/admin/h5-accounts' }"
        >{{ $t("H5登录信息") }} <ArrowUpRight :size="14"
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
const showChrome = computed(
  () => !['/', '/login', '/register', '/forgot-password', '/bind-email'].includes(route.path),
);
</script>
