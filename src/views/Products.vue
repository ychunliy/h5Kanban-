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
    <div
      class="points-summary"
      role="status"
    >
      <div class="points-main">
        <Coins
          :size="18"
          aria-hidden="true"
        />
        <span>{{ labels.balance }}</span>
        <strong>{{
          !walletFailed && wallet?.bound
            ? formatPoints(wallet.balance)
            : walletFailed || wallet
              ? '—'
              : '…'
        }}</strong>
      </div>
      <button
        v-if="walletFailed"
        type="button"
        @click="refreshPoints"
      >
        {{ labels.retryWallet }}
      </button>
      <template v-else-if="wallet">
        <small v-if="!wallet.bound">{{ labels.unbound }}</small>
        <template v-else>
          <small v-if="wallet.frozen">{{ labels.frozen }}</small>
          <small v-if="wallet.pending"
            >{{ labels.waiting }} {{ formatPoints(wallet.pending) }}</small
          >
          <small v-if="wallet.soon"
            >{{ labels.soon }} {{ formatPoints(wallet.soon) }} ({{
              new Date(wallet.nextExpiry).toLocaleDateString(locale)
            }})</small
          >
        </template>
      </template>
    </div>
    <details class="mall-rules">
      <summary>{{ labels.rules }}</summary>
      <p>{{ labels.rates }}</p>
      <p>{{ labels.terms }}</p>
      <p>{{ labels.displayOffer }}</p>
    </details>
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
        {{ name ? categoryLabel(name) : labels.all }}
      </button>
    </nav>
    <div class="heading">
      <h2>
        {{ active ? categoryLabel(active) : shop.catalog }}
        <small>{{ matches.length }}</small>
      </h2>
      <button
        class="suggest-btn"
        @click="showPlan"
      >
        <Sparkles :size="15" />{{ labels.suggest }}
      </button>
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
    <button
      v-if="catalogFailed"
      @click="refreshPoints"
    >
      {{ labels.retryCatalog }}
    </button>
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
            loading="lazy"
            :src="item.image || placeholder"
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
            <div
              v-if="typeof item.points === 'number'"
              class="prices"
            >
              {{ cardPrice(item) }}
            </div>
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
    </section>
    <div
      v-if="!matches.length && !catalogFailed"
      class="state"
    >
      <Package :size="36" />
      <p>{{ hub.empty }}</p>
    </div>
    <dialog
      ref="planner"
      aria-labelledby="plan-title"
      @click.self="planner?.close()"
    >
      <div class="panel">
        <div class="heading">
          <h2 id="plan-title">{{ labels.suggest }}</h2>
          <button
            :aria-label="$t('common.close')"
            @click="planner?.close()"
          >
            <X :size="20" />
          </button>
        </div>
        <p
          v-if="loadingPlan"
          role="status"
        >
          {{ $t('common.loading') }}
        </p>
        <template v-else>
          <p
            v-if="planProblem"
            role="alert"
          >
            {{ planProblem }}
          </p>
          <template v-else>
            <div class="plan-tally">
              <span
                >{{ labels.suggestBudget }} <b>{{ formatPoints(budget) }}</b></span
              ><span
                >{{ labels.suggest }} <b>{{ formatPoints(planCost) }}</b></span
              >
            </div>
            <div class="plan-tip">{{ labels.suggestHint }}</div>
            <div
              v-for="item in planRows"
              :key="item.model"
              class="cart-row"
            >
              <img
                class="cover"
                :src="item.image || placeholder"
                alt=""
              />
              <div class="cart-copy">
                <strong>{{ title(item) }}</strong
                ><small
                  >{{ cost(item) }} ·
                  {{ formatPoints(Number(item.points) * plan.get(item.model)!) }}
                  {{ labels.points }}</small
                >
                <Quantity
                  :model-value="plan.get(item.model)!"
                  @update:model-value="plan.set(item.model, $event)"
                />
              </div>
              <button
                :aria-label="shop.remove + ' ' + title(item)"
                @click="plan.delete(item.model)"
              >
                <Trash2 :size="17" />
              </button>
            </div>
            <div
              class="plan-bottom"
              aria-live="polite"
            >
              <strong>{{ planWarning || remaining(due + planCost) }}</strong>
              <button
                class="primary"
                :disabled="!!planWarning"
                @click="applyPlan"
              >
                <ShoppingBag :size="18" />{{ labels.suggestAdd }}
              </button>
            </div>
          </template>
          <button
            class="continue"
            @click="showPlan"
          >
            {{ labels.recalc }}
          </button>
        </template>
      </div>
    </dialog>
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
            :src="current.image || placeholder"
            alt=""
          />
          <div class="meta">
            <span>{{ category(current) }}</span
            ><code>{{ current.model }}</code>
          </div>
          <h3>{{ title(current) }}</h3>
          <small>{{ zh ? current.en : current.name }}</small>
          <div class="cost">{{ cost(current) }}</div>
          <div class="offer-info">
            <div v-if="current.usd != null || current.cny != null">{{ price(current) }}</div>
            <div v-if="supportOf(current) === 'display'">
              {{ labels.displayOffer
              }}<strong v-if="current.usd != null">
                USD {{ (Math.round(Math.round(current.usd * 100) * 0.8) / 100).toFixed(2) }}</strong
              >
            </div>
            <div v-if="wallet?.cash && current.cashCents !== undefined">
              {{ labels.cash }} · {{ cashPrice(current) }}
            </div>
            <div>{{ labels.stock }} · {{ current.stock ?? labels.pendingStock }}</div>
            <strong v-if="canEstimate && typeof current.points === 'number'">{{
              remaining(current.points * quantity)
            }}</strong>
          </div>
          <details
            :key="current.model"
            :open="specification(current).length <= 40"
          >
            <summary>{{ labels.spec }}</summary>
            <p>{{ specification(current) }}</p>
          </details>
          <details>
            <summary>{{ labels.rules }}</summary>
            <p>{{ labels.terms }}</p>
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
        <template v-else
          ><div
            v-if="wallet?.cash && rows.length"
            style="display: flex; gap: 15px; padding: 14px 0; flex-wrap: wrap"
          >
            <label
              ><input
                type="radio"
                v-model="cash"
                :value="false"
              />
              {{ wallet.enabled ? labels.pointsMode : action[0] }}</label
            ><label
              ><input
                type="radio"
                v-model="cash"
                :value="true"
              />
              {{ labels.cash }}</label
            ><small v-if="cash">{{ labels.offline }}</small>
          </div>
          <div
            v-if="receipt"
            class="state"
            role="status"
          >
            <CheckCircle2
              :size="42"
              color="#000"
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
              :src="item.image || placeholder"
              alt=""
            />
            <div class="cart-copy">
              <strong>{{ title(item) }}</strong
              ><small
                >{{ item.model }} · {{ cash ? cashPrice(item) : cost(item) }} · {{ labels.stock }}
                {{ item.stock ?? labels.pendingStock }}</small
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
          <div
            v-if="(wallet?.enabled || cash) && rows.length"
            aria-live="polite"
          >
            <strong v-if="cash">{{ labels.cash }}: {{ cashTotal }}</strong
            ><strong v-else
              >{{ labels.balance }}:
              {{ !walletFailed && wallet?.bound ? formatPoints(wallet.balance) : '—' }}</strong
            >
            <p
              v-if="blocked"
              role="alert"
            >
              {{ blocked }}
            </p>
            <p v-else-if="!cash">
              {{ labels.redeem }}: {{ formatPoints(due) }} · {{ remaining(due) }}
            </p>
          </div>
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
            :disabled="submitting || !!blocked"
            @click="requestSubmit"
          >
            <Send :size="17" />{{
              submitting ? $t('common.loading') : cash ? labels.cash : action[0]
            }}
            · {{ total }}
          </button>
          <button
            class="continue"
            @click="modal?.close()"
          >
            {{ shop.browse }}
          </button>
          <button
            v-if="rows.length"
            class="continue"
            @click="download"
          >
            <Download :size="17" />{{ shop.download }} · {{ total }}
          </button>
        </template>
      </div>
    </dialog>
    <dialog
      ref="review"
      class="order-review"
      aria-labelledby="order-review-title"
      @click.self="review?.close()"
    >
      <div class="review-body">
        <h2 id="order-review-title">{{ cash ? labels.cash : labels.redeem }}</h2>
        <strong>{{ cash ? cashTotal : formatPoints(due) }}</strong>
        <p v-if="cash">{{ labels.offline }}</p>
        <p v-else-if="wallet">
          {{ labels.balance }} · {{ formatPoints(wallet.balance) }}<br />{{ remaining(due) }}
        </p>
        <div class="review-actions">
          <button
            autofocus
            @click="review?.close()"
          >
            {{ labels.cancelOrderPrompt }}
          </button>
          <button
            class="primary"
            :disabled="submitting || !!blocked"
            @click="
              review?.close();
              submit();
            "
          >
            {{ labels.confirmOrderPrompt }}
          </button>
        </div>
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
import { ref, reactive, computed, onUnmounted } from 'vue';
import {
  Sparkles,
  ArrowLeft,
  Coins,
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
import { recommend, allowance } from '../../shared/recommend';
import { api, ApiError } from '../api';
import { locale } from '../i18n';
import { hub, viewer } from '../hub';
import { shop } from '../shop';
import HubActions from '../components/HubActions.vue';
import Quantity from '../components/Quantity.vue';
import { supportOf, type Material } from '../../shared/mall';
import { labels, units, categoryNames, specification } from '../i18n/mall';
const materials = reactive<Material[]>([]);
const cash = ref(false);
const cashPrice = (p: Material) =>
  p.cashCents === undefined
    ? '—'
    : p.cashCents === null
      ? labels.value.quote
      : 'USD ' + (p.cashCents / 100).toFixed(2) + (p.discount ? ' (−20%)' : '');
const cashTotal = computed(() =>
  rows.value.some((p) => p.cashCents == null)
    ? labels.value.quote
    : 'USD ' +
      (
        rows.value.reduce((sum, p) => sum + p.cashCents! * cart.value.get(p.model)!, 0) / 100
      ).toFixed(2),
);
type Wallet = {
  cash: boolean;
  frozen: boolean;
  pending: number;
  soon: number;
  nextExpiry: string;
  enabled: boolean;
  bound: boolean;
  balance: number;
};
const wallet = ref<Wallet>();
const walletFailed = ref(false);
const formatPoints = (amount: number) =>
  amount.toLocaleString(locale.value, { maximumFractionDigits: 6 });
const due = computed(() =>
  rows.value.reduce(
    (sum, m) => sum + (typeof m.points === 'number' ? m.points * cart.value.get(m.model)! : 0),
    0,
  ),
);
const blocked = computed(() =>
  (cash.value || wallet.value?.enabled) &&
  rows.value.some(
    (p) =>
      p.stock == null ||
      p.stock < cart.value.get(p.model)! ||
      (cash.value && p.cashCents === undefined),
  )
    ? labels.value.unavailable
    : cash.value
      ? ''
      : wallet.value?.frozen && wallet.value.enabled
        ? labels.value.frozen
        : !wallet.value?.enabled
          ? ''
          : !wallet.value.bound
            ? labels.value.unbound
            : rows.value.some((m) => typeof m.points !== 'number')
              ? labels.value.customOnly
              : due.value > wallet.value.balance
                ? labels.value.insufficient
                : '',
);
const catalogFailed = ref(false);
let requestVersion = 0;
async function refreshPoints() {
  const version = ++requestVersion;
  const walletRequest = api<Wallet>('/api/catalog/wallet', { signal: AbortSignal.timeout(10000) })
    .then((w) => {
      if (version === requestVersion) {
        walletFailed.value = false;
        wallet.value = w;
        if (!w.cash) cash.value = false;
      }
    })
    .catch(() => {
      if (version === requestVersion) walletFailed.value = true;
    });
  try {
    const next = await api<Material[]>('/api/catalog/mall-products', {
      signal: AbortSignal.timeout(10000),
    });
    if (version !== requestVersion) return;
    materials.splice(0, materials.length, ...next);
    if (active.value && !categories.value.includes(active.value)) active.value = '';
    if (current.value) {
      current.value = materials.find((p) => p.model === current.value?.model);
      if (!current.value) modal.value?.close();
    }
    catalogFailed.value = false;
  } catch {
    if (version === requestVersion) catalogFailed.value = true;
  } finally {
    await walletRequest;
  }
}
window.addEventListener('focus', refreshPoints);
onUnmounted(() => window.removeEventListener('focus', refreshPoints));
const placeholder = '/brand/mall-graphite.svg?v=black';
const zh = computed(() => locale.value === 'zh-CN');
const categories = computed(() => [...new Set(materials.map((m) => m.category))]);
const categoryLabel = (name: string) =>
  zh.value
    ? name
    : categoryNames.value[name] || materials.find((m) => m.category === name)?.categoryEn || name;
const title = (m: Material) => (zh.value ? m.name : m.en);
const category = (m: Material) => categoryLabel(m.category);
function cost(m: Material) {
  const amount =
    typeof m.points === 'number' ? m.points + ' ' + labels.value.points : labels.value.quote;
  return amount + ' / ' + (zh.value ? m.unit : (units.value[m.unit] ?? m.unit));
}
const canEstimate = computed(
  () => wallet.value?.bound && !walletFailed.value && !wallet.value.frozen,
);
function remaining(amount: number) {
  const rest = (wallet.value?.balance ?? 0) - amount;
  return rest < 0 ? labels.value.insufficient : labels.value.after + ' · ' + formatPoints(rest);
}
function cardPrice(m: Material) {
  if (supportOf(m) === 'quote') return labels.value.quote;
  if (wallet.value?.cash && m.discount) return cashPrice(m);
  return 'MSRP $' + m.usd!.toFixed(2);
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
  for (const model of saved.keys()) {
    const n = saved.get(model);
    if (n && Number.isInteger(n) && n > 0 && n <= 99999) cart.value.set(model, n);
  }
} catch {
  saveError.value = true;
}
const planner = ref<HTMLDialogElement>();
const plan = ref(new Map<string, number>());
const loadingPlan = ref(false);
const budget = computed(() => Math.max(0, (wallet.value?.balance ?? 0) - due.value));
const planRows = computed(() =>
  Array.from(plan.value.keys())
    .map((id) => materials.find((m) => m.model === id))
    .filter((m): m is Material => !!m),
);
const planCost = computed(() =>
  planRows.value.reduce(
    (n, m) => n + (typeof m.points === 'number' ? m.points : 0) * plan.value.get(m.model)!,
    0,
  ),
);
const planProblem = computed(() => {
  const w = wallet.value,
    l = labels.value;
  if (!w || walletFailed.value) return l.retryWallet;
  if (catalogFailed.value) return l.retryCatalog;
  if (!w.bound) return l.unbound;
  if (w.frozen) return l.frozen;
  if (cash.value) return l.pointsMode + ' · ' + l.unavailable;
  if (rows.value.some((m) => typeof m.points !== 'number')) return l.customOnly;
  if (rows.value.some((m) => (m.stock ?? (w.enabled ? 0 : 99999)) < cart.value.get(m.model)!))
    return l.unavailable;
  return budget.value < 1 ? l.insufficient : '';
});
const planWarning = computed(() => {
  if (!plan.value.size) return labels.value.suggestEmpty;
  if (
    planRows.value.length !== plan.value.size ||
    planRows.value.some(
      (m) =>
        typeof m.points !== 'number' ||
        m.points <= 0 ||
        plan.value.get(m.model)! > allowance(m, cart.value, !!wallet.value?.enabled),
    )
  )
    return labels.value.unavailable;
  return planCost.value > budget.value ? labels.value.insufficient : '';
});
async function showPlan() {
  if (loadingPlan.value) return;
  loadingPlan.value = true;
  if (!planner.value?.open) planner.value?.showModal();
  if (planner.value) planner.value.scrollTop = 0;
  await refreshPoints();
  plan.value = planProblem.value
    ? new Map()
    : recommend(materials, cart.value, budget.value, !!wallet.value?.enabled);
  loadingPlan.value = false;
}
function applyPlan() {
  if (
    submitting.value ||
    loadingPlan.value ||
    planProblem.value ||
    planWarning.value ||
    !planner.value?.open
  )
    return;
  for (const [id, n] of plan.value) cart.value.set(id, (cart.value.get(id) ?? 0) + n);
  persistCart();
  planner.value.close();
  open();
}
void refreshPoints();
function open(item?: Material) {
  receipt.value = '';
  submitError.value = '';
  current.value = item;
  void refreshPoints();
  quantity.value = 1;

  modal.value?.showModal();
  if (modal.value) modal.value.scrollTop = 0;
}
function set(model: string, n: number) {
  if (submitting.value) return;
  submitError.value = '';
  if (n) cart.value.set(model, Math.min(n, 99999));
  else cart.value.delete(model);
  persistCart();
}
function persistCart() {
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
const review = ref<HTMLDialogElement>();
function requestSubmit() {
  if (submitting.value || blocked.value || !rows.value.length) return;
  if (cash.value || wallet.value?.enabled) review.value?.showModal();
  else void submit();
}
async function submit() {
  if (submitting.value || blocked.value || !rows.value.length) return;
  const confirmRedemption = !cash.value && wallet.value?.enabled === true;
  submitting.value = true;
  submitError.value = '';
  const key = storageKey + '.pending';
  const selected = rows.value
    .map((p) => ({ model: p.model, quantity: cart.value.get(p.model)! }))
    .sort((a, b) => (a.model < b.model ? -1 : 1));
  const expectedPoints = Object.fromEntries(rows.value.map((m) => [m.model, m.points]));
  const payload = JSON.stringify(cash.value ? { selected, cash: true } : selected);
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
      body: JSON.stringify({
        requestId: pending.requestId,
        items: selected,
        expectedPoints,
        confirmRedemption,
        cash: cash.value,
        expectedCash: cash.value
          ? Object.fromEntries(rows.value.map((p) => [p.model, p.cashCents]))
          : undefined,
      }),
      signal: AbortSignal.timeout(25000),
    });
    if (!response.number) throw new Error();
    receipt.value = response.number;
    cash.value = false;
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
    void refreshPoints();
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
      'Cash request USD / unit',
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
      cash.value ? cashPrice(p) : '',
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
