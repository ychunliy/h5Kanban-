<template>
  <main class="products">
    <header>
      <RouterLink
        to="/"
        :aria-label="hub.title"
        ><ArrowLeft :size="21"
      /></RouterLink>
      <h1>{{ hub.products }}</h1>
      <HubActions />
    </header>
    <div class="tools">
      <label
        ><Search :size="19" /><input
          v-model="term"
          type="search"
          :placeholder="labels.search"
          :aria-label="labels.search" /></label
      ><button
        class="bag"
        @click="open()"
        :aria-label="shop.cart"
      >
        <ShoppingBag :size="20" /><span>{{ shop.cart }}</span
        ><b>{{ total }}</b>
      </button>
    </div>
    <nav>
      <button
        v-for="name in ['', ...categories]"
        :key="name"
        :aria-pressed="active === name"
        @click="active = name"
      >
        {{ name ? categoryNames[name] : labels.all }}
      </button>
    </nav>
    <div class="heading">
      <h2>
        {{ active ? categoryNames[active] : shop.catalog }}
        <small>{{ matches.length }}{{ showPending ? ' ' + labels.count : '' }}</small>
      </h2>
      <button
        @click="list = !list"
        :aria-label="shop.catalog"
        :aria-pressed="list"
      >
        <LayoutGrid
          :size="17"
          :class="{ muted: list }"
        /><List
          :size="19"
          :class="{ muted: !list }"
        />
      </button>
    </div>
    <section :class="{ list }">
      <article
        v-for="item in matches"
        :key="item.model"
      >
        <button
          class="card"
          @click="open(item)"
        >
          <img
            class="cover"
            :src="placeholder"
            alt=""
          />
          <div class="name">
            <div class="meta">
              <span>{{ category(item) }}</span
              ><code>{{ item.model }}</code>
            </div>
            <strong>{{ title(item) }}</strong
            ><span class="subtitle">{{ zh ? item.en : item.name }}</span>
            <div class="cost">{{ cost(item) }}</div>
            <div class="prices">{{ price(item) }}</div>
          </div>
        </button>
        <button
          class="quick"
          :aria-label="shop.add + ' ' + item.model"
          @click="add(item, 1)"
        >
          <Plus :size="18" />
        </button>
      </article>
      <article
        v-if="showPending"
        class="pending"
      >
        <img
          class="cover"
          :src="placeholder"
          alt=""
        />
        <div class="name">
          <small>{{ labels.pending }}</small
          ><strong>{{ labels.flag }}</strong
          ><span class="subtitle">{{ labels.missing }}</span>
        </div>
      </article>
    </section>
    <div
      v-if="!matches.length && !showPending"
      class="state"
    >
      <Package :size="36" />
      <p>{{ hub.empty }}</p>
    </div>
    <dialog
      ref="modal"
      aria-labelledby="panel-title"
      @cancel="submitting && $event.preventDefault()"
      @click.self="!submitting && modal?.close()"
    >
      <div
        class="panel"
        :inert="submitting"
      >
        <div class="heading">
          <h2 id="panel-title">{{ current ? shop.details : shop.cart }}</h2>
          <button
            :aria-label="$t('common.close')"
            @click="modal?.close()"
          >
            <X :size="20" />
          </button>
        </div>
        <template v-if="current"
          ><img
            class="cover"
            :src="placeholder"
            alt=""
          />
          <div class="meta">
            <span>{{ category(current) }}</span
            ><code>{{ current.model }}</code>
          </div>
          <h3>{{ title(current) }}</h3>
          <small>{{ zh ? current.en : current.name }}</small>
          <div class="cost">{{ cost(current) }}</div>
          <div class="prices">{{ price(current) }}</div>
          <details
            :key="current.model"
            :open="specification(current).length <= 40"
          >
            <summary>{{ labels.spec }}</summary>
            <p>{{ specification(current) }}</p>
          </details>
          <div class="line">{{ shop.qty }}<Quantity v-model="quantity" /></div>
          <button
            class="primary"
            @click="
              add(current, quantity);
              open();
            "
          >
            <ShoppingBag :size="18" />{{ shop.add }}
          </button>
        </template>
        <template v-else>
          <div
            v-if="receipt"
            class="state"
            role="status"
          >
            <CheckCircle2
              :size="42"
              color="#204c3e"
            />
            <h3>{{ action[1] }}</h3>
            <p>{{ receipt }}</p>
          </div>
          <div
            v-else-if="!rows.length"
            class="state"
          >
            <ShoppingBag :size="35" />
            <p>{{ shop.empty }}</p>
          </div>
          <div
            v-for="item in rows"
            :key="item.model"
            class="line cart-row"
          >
            <img
              class="cover"
              :src="placeholder"
              alt=""
            />
            <div class="cart-copy">
              <strong>{{ title(item) }}</strong
              ><small>{{ item.model }} · {{ cost(item) }}</small
              ><Quantity
                :model-value="cart.get(item.model)!"
                @update:model-value="set(item.model, $event)"
              />
            </div>
            <button
              :aria-label="shop.remove + ' ' + item.model"
              @click="set(item.model, 0)"
            >
              <Trash2 :size="17" />
            </button>
          </div>
          <p
            v-if="!receipt && saveError"
            role="alert"
          >
            {{ shop.failed }}
          </p>
          <p
            v-if="submitError"
            role="alert"
            style="color: #a32b20"
          >
            {{ submitError }}
          </p>
          <button
            v-if="rows.length"
            class="primary"
            :disabled="submitting"
            @click="submit"
          >
            <Send :size="17" />{{ submitting ? $t('common.loading') : action[0] }} · {{ total }}
          </button>
          <button
            v-if="rows.length"
            class="continue"
            @click="download"
          >
            <Download :size="17" />{{ shop.download }} · {{ total }}
          </button>
          <button
            class="continue"
            @click="modal?.close()"
          >
            {{ shop.browse }}
          </button>
        </template>
      </div>
    </dialog>
    <div
      v-if="toast"
      class="toast"
      role="status"
    >
      {{ toast }}
    </div>
  </main>
</template>
<script setup lang="ts">
import { ref, computed, onUnmounted } from 'vue';
import {
  ArrowLeft,
  Search,
  Package,
  ShoppingBag,
  Plus,
  LayoutGrid,
  List,
  Trash2,
  CheckCircle2,
  Send,
  Download,
  X,
} from 'lucide-vue-next';
import { api, ApiError } from '../api';
import { locale } from '../i18n';
import { hub, viewer } from '../hub';
import { shop } from '../shop';
import HubActions from '../components/HubActions.vue';
import Quantity from '../components/Quantity.vue';
import { materials, type Material } from '../../shared/mall';
import { labels, units, categoryNames, specification } from '../i18n/mall';
const placeholder = '/brand/mall-default.svg';
const zh = computed(() => locale.value === 'zh-CN');
const categories = [...new Set(materials.map((m) => m.category))];
const title = (m: Material) => (zh.value ? m.name : m.en);
const category = (m: Material) => categoryNames.value[m.category] ?? m.categoryEn;
function cost(m: Material) {
  const amount =
    typeof m.points === 'number' ? m.points + ' ' + labels.value.points : labels.value.quote;
  return amount + ' / ' + (zh.value ? m.unit : (units.value[m.unit] ?? m.unit));
}
function price(m: Material) {
  const values = [
    m.cny != null ? '¥' + m.cny.toFixed(2) : '',
    m.usd != null ? '$' + m.usd.toFixed(2) : '',
  ].filter(Boolean);
  return labels.value.price + ' ' + (values.join(' · ') || '—');
}
const term = ref(''),
  active = ref(''),
  list = ref(false);
const keyword = computed(() => term.value.trim().toLowerCase());
const matches = computed(() =>
  materials.filter(
    (m) =>
      (!active.value || active.value === m.category) &&
      [m.name, m.en, m.category, m.categoryEn, category(m), m.model].some((v) =>
        v.toLowerCase().includes(keyword.value),
      ),
  ),
);
const showPending = computed(
  () =>
    !active.value &&
    ('水滴旗 teardrop flag ' + labels.value.flag.toLowerCase()).includes(keyword.value),
);
const modal = ref<HTMLDialogElement>(),
  current = ref<Material>(),
  quantity = ref(1),
  cart = ref(new Map<string, number>()),
  saveError = ref(false),
  toast = ref('');
const storageKey =
  'hub.mall.v1:' +
  (import.meta.env.HUB_DATA_MODE || 'site') +
  ':' +
  (viewer.value?.id || viewer.value?.username);
const rows = computed(() => materials.filter((p) => cart.value.has(p.model))),
  total = computed(() => rows.value.reduce((n, p) => n + cart.value.get(p.model)!, 0));
try {
  const saved = new Map<string, number>(JSON.parse(localStorage.getItem(storageKey) || '[]'));
  for (const { model } of materials) {
    const n = saved.get(model);
    if (n && Number.isInteger(n) && n > 0 && n <= 99999) cart.value.set(model, n);
  }
} catch {
  saveError.value = true;
}
function open(item?: Material) {
  receipt.value = '';
  submitError.value = '';
  current.value = item;
  quantity.value = 1;

  modal.value?.showModal();
  if (modal.value) modal.value.scrollTop = 0;
}
function set(model: string, n: number) {
  if (submitting.value) return;
  submitError.value = '';
  if (n) cart.value.set(model, Math.min(n, 99999));
  else cart.value.delete(model);
  try {
    localStorage.setItem(storageKey, JSON.stringify([...cart.value]));
    saveError.value = false;
  } catch {
    saveError.value = true;
  }
}
let timer: ReturnType<typeof setTimeout>;
function add(item: Material, n: number) {
  set(item.model, n + (cart.value.get(item.model) || 0));
  if (current.value && modal.value?.open) return;
  toast.value = saveError.value ? shop.value.failed : `${item.model} · ${shop.value.added}`;
  clearTimeout(timer);
  timer = setTimeout(() => (toast.value = ''), 1700);
}
onUnmounted(() => clearTimeout(timer));
const submitting = ref(false),
  receipt = ref(''),
  submitError = ref('');
const action = computed(
  () =>
    ({
      'zh-CN': [
        '提交选品',
        '已提交',
        '未确认提交成功，清单已保留，请重试。',
        '产品已变更，请刷新后重新选品。',
      ],
      en: [
        'Submit selection',
        'Submitted',
        'Submission not confirmed. Your list was kept. Please retry.',
        'Catalog changed. Refresh and try again.',
      ],
      fr: ['Envoyer', 'Envoyé', 'Envoi non confirmé. Réessayez.', 'Actualisez le catalogue.'],
      it: ['Invia', 'Inviato', 'Invio non confermato. Riprova.', 'Aggiorna il catalogo.'],
      de: [
        'Absenden',
        'Gesendet',
        'Nicht bestätigt. Bitte erneut versuchen.',
        'Katalog aktualisieren.',
      ],
      es: ['Enviar', 'Enviado', 'Envío no confirmado. Reintenta.', 'Actualiza el catálogo.'],
      ja: [
        '送信',
        '送信済み',
        '送信を確認できません。再試行してください。',
        'カタログを更新してください。',
      ],
    })[locale.value],
);
const unavailable = {
  'zh-CN': '当前站点尚未开通选品提交，清单已保留。请联系管理员更新服务。',
  en: 'Selection submission is unavailable on this site. Your list was kept. Contact the administrator.',
  fr: 'Envoi indisponible sur ce site. Liste conservée. Contactez l’administrateur.',
  it: 'Invio non disponibile. Elenco conservato. Contatta l’amministratore.',
  de: 'Versand nicht verfügbar. Ihre Liste bleibt erhalten. Bitte kontaktieren Sie die Administration.',
  es: 'Envío no disponible. Se conserva tu lista. Contacta con el administrador.',
  ja: 'このサイトでは現在送信できません。リストは保持されています。管理者にご連絡ください。',
};
let pending = { payload: '', requestId: '' };
async function submit() {
  if (submitting.value || !rows.value.length) return;
  submitting.value = true;
  submitError.value = '';
  const key = storageKey + '.pending';
  const selected = rows.value
    .map((p) => ({ model: p.model, quantity: cart.value.get(p.model)! }))
    .sort((a, b) => (a.model < b.model ? -1 : 1));
  const payload = JSON.stringify(selected);
  try {
    if (pending.payload !== payload) {
      try {
        const stored = JSON.parse(localStorage.getItem(key) || 'null');
        if (stored?.payload === payload && stored.requestId) pending = stored;
      } catch {}
      if (pending.payload !== payload) pending = { payload, requestId: crypto.randomUUID() };
      try {
        localStorage.setItem(key, JSON.stringify(pending));
      } catch {}
    }
    const response = await api<{ number: string }>('/api/selections', {
      method: 'POST',
      body: JSON.stringify({ requestId: pending.requestId, items: selected }),
      signal: AbortSignal.timeout(25000),
    });
    if (!response.number) throw new Error();
    receipt.value = response.number;
    selected.forEach((i) => cart.value.delete(i.model));
    pending = { payload: '', requestId: '' };
    try {
      localStorage.setItem(storageKey, JSON.stringify([...cart.value]));
      localStorage.removeItem(key);
    } catch {
      saveError.value = true;
    }
    if (modal.value) modal.value.scrollTop = 0;
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) location.assign('/login?redirect=/products');
    submitError.value =
      e instanceof ApiError && e.status === 404
        ? unavailable[locale.value]
        : action.value[e instanceof ApiError && e.status === 422 ? 3 : 2];
  } finally {
    submitting.value = false;
  }
}
function download() {
  const cell = (v: string) =>
    '"' + (/^[\s]*[=+@-]/.test(v) ? "'" : '') + v.replaceAll('"', '""') + '"';
  const lines = [
    [
      'Code',
      'Name (CN)',
      'Name (EN)',
      'Category',
      'Specifications',
      'Unit',
      'Points per unit',
      'MSRP CNY',
      'MSRP USD',
      'Quantity',
    ],
    ...rows.value.map((p) => [
      p.model,
      p.name,
      p.en,
      p.category,
      specification(p),
      p.unit,
      String(p.points),
      p.cny?.toFixed(2) ?? '',
      p.usd?.toFixed(2) ?? '',
      String(cart.value.get(p.model)),
    ]),
  ];
  const url = URL.createObjectURL(
    new Blob(['\uFEFF' + lines.map((row) => row.map(cell).join(',')).join('\r\n')], {
      type: 'text/csv;charset=utf-8',
    }),
  );
  const a = document.createElement('a');
  a.href = url;
  a.download = 'GRXPLORE-selection.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
</script>
<style scoped src="./products.css"></style>
