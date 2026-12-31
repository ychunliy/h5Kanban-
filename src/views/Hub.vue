<template>
  <div class="hub">
    <header>
      <div class="bar">
        <img
          src="/brand/grxplore-logo.png"
          alt="GRXPLORE"
        /><span>{{ hub.header }}</span><HubActions />
      </div>
    </header>
    <main>
      <div class="intro">
        <p>{{ hub.welcome }}</p>
        <h1>{{ hub.title }}</h1>
      </div>
      <section class="centers">
        <RouterLink
          v-for="item in entries"
          :key="item.to"
          :to="item.to"
          class="entry"
          :class="{ product: item.product }"
        >
          <div
            class="art"
            aria-hidden="true"
          >
            <img
              v-if="item.cover"
              :src="item.cover"
              alt=""
              @error="covers[item.to] = ''"
            />
          </div>
          <div class="copy">
            <h2>{{ item.title }}</h2>
            <ArrowUpRight
              :size="22"
              aria-hidden="true"
            />
          </div>
        </RouterLink>
      </section>
    </main>
    <footer>© {{ new Date().getFullYear() }} GRXPLORE</footer>
  </div>
</template>
<script setup lang="ts">
import { computed, reactive, onMounted } from 'vue';
import { api } from '../api';
import { catalogData } from '../productCatalog';
import type { AssetPage } from '../../shared/types';
import { ArrowUpRight } from 'lucide-vue-next';
import HubActions from '../components/HubActions.vue';
import { hub } from '../hub';
const covers = reactive<Record<string, string>>({});
onMounted(async () => {
  await Promise.allSettled([
    api<AssetPage>('/api/assets?pageSize=1&page=1').then(({ items }) => {
      covers['/library'] = items[0]?.coverUrl || '';
    }),
    catalogData(true).then(({ items }) => {
      covers['/products'] = items[0]?.photos[0]?.thumb || '';
    }),
  ]);
});
const entries = computed(() => [
  {
    to: '/library',
    cover: covers['/library'],
    title: hub.value.media,
    product: false,
  },
  {
    to: '/products',
    cover: covers['/products'],
    title: hub.value.products,
    product: true,
  },
]);
</script>
<style scoped>
.hub {
  display: flex;
  min-height: 100dvh;
  flex-direction: column;
  background: #fafafa;
  color: #151a1b;
}
header {
  border-bottom: 1px solid #e7e8e8;
  background: white;
}
.bar,
main {
  width: min(930px, 90%);
  margin: auto;
}
.bar {
  display: flex;
  align-items: center;
  height: 78px;
}
.bar img {
  width: 155px;
  height: auto;
}
.bar span {
  margin: 0 auto 0 14px;
  padding-left: 14px;
  border-left: 1px solid #c5caca;
  font-size: 14px;
  letter-spacing: 2px;
  font-weight: 600;
}
main {
  padding: 55px 0 80px;
}
.intro p {
  color: #616767;
  margin: 0 0 10px;
  font-size: 16px;
  overflow-wrap: anywhere;
}
h1 {
  font-size: clamp(27px, 4vw, 39px);
  font-weight: 600;
  margin: 0 0 35px;
  letter-spacing: -0.6px;
}
.centers {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 24px;
}
.entry {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  border-radius: 18px;
  background: #233e59;
  color: white;
  text-decoration: none;
}
.entry.product {
  background: #23483f;
}
.art,
.art::after {
  position: absolute;
  inset: 0;
}
.art {
  z-index: -1;
}
.art img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  filter: blur(5px);
  transform: scale(1.12);
}
.art::after {
  content: '';
  background: linear-gradient(105deg, #0c213bdf, #112f526e);
}
.product .art::after {
  background: linear-gradient(105deg, #0b3029df, #16483c73);
}
.copy {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 32px;
  box-sizing: border-box;
  min-height: 220px;
}
.copy svg {
  flex: none;
  padding: 9px;
  box-sizing: content-box;
  border-radius: 50%;
  border: 1px solid #ffffff70;
  background: #0002;
}
h2 {
  margin: 0;
  font-size: clamp(24px, 3vw, 32px);
  font-weight: 600;
  line-height: 1.3;
  overflow-wrap: anywhere;
  text-shadow: 0 1px 6px #0005;
}
.entry:hover .copy svg,
.entry:focus-visible .copy svg {
  background: white;
  color: #183534;
}
footer {
  text-align: center;
  letter-spacing: 1.5px;
  color: #727875;
  font-size: 11px;
  padding: 24px;
}
@media (max-width: 700px) {
  .bar {
    height: 64px;
  }
  .bar img {
    width: 116px;
  }
  .bar span {
    font-size: 11px;
    letter-spacing: 1px;
    padding-left: 8px;
    margin-left: 8px;
  }
  .centers {
    grid-template-columns: 1fr;
    gap: 18px;
  }
  .copy {
    min-height: clamp(130px, 19dvh, 170px);
    padding: 24px;
  }
  main {
    padding: 32px 0 12px;
  }
  .intro p {
    font-size: 14px;
    margin-bottom: 6px;
  }
  h1 {
    margin-bottom: 23px;
  }
  .entry {
    border-radius: 14px;
  }
}
@media (max-width: 640px) {
  .bar {
    display: grid;
    grid-template-columns: 1fr auto;
    height: auto;
    padding: 10px 0;
    row-gap: 4px;
  }
  .bar span {
    grid-column: 1;
    margin: 0;
    padding: 0;
    border: 0;
    letter-spacing: 0.3px;
  }
  .bar :deep(.hub-actions) {
    grid-column: 2;
    grid-row: 1 / 3;
  }
}
</style>
