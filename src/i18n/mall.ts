import type { Locale } from './locale';
import { computed } from 'vue';
import { locale } from './index';
import type { Material } from '../../shared/mall';

const specs: Record<string, string> = {
  P0000001:
    'Illuminated display for featured products and hands-on demos on small counters and at checkouts.',
  P0000002:
    'Hanging display for GR products with a hands-on demo area. Designed for larger spaces such as aisles and showrooms.',
  P0000003:
    'Case and demo products for outreach, trade shows and in-store demonstrations. All contents are brand samples and must not be sold, resold, pledged as collateral or used for other purposes.',
  P0000030:
    'Four-piece kit: branded 210 × 260 mm mouse pad, A5 notepad, two-pack of gel pens and basic sticker set. For sales visits, store promotions or gifts with orders.',
  P0000004:
    'Two water- and scratch-resistant stickers: a GR logo and a GR EXPLORE strip. Sizes, quantities and combinations can be adjusted.',
  P0000005: 'One water- and scratch-resistant die-cut GR logo sticker for small surfaces.',
  P0000006:
    'Six water- and scratch-resistant stickers in assorted sizes, co-designed with a brand ambassador.',
  P0000007:
    'Custom logo or co-branded artwork. From CNY 6, depending on size, quantity, finish and sample requirements.',
  P0000008: 'Fits the CDU card slot. Printed with product price and key selling points.',
  P0000009: 'Hanging tag with cord highlighting key product features.',
  P0000010: 'A2 poster featuring a key product or campaign.',
  P0000011: 'Overview of the entire product range. Funding requires a separate application.',
  P0000012: 'Step-by-step product installation card.',
  P0000013:
    'Reusable magnetic set for existing store pegboards. Includes GR artwork, category labels for mounts, phone cases and accessories, and interchangeable feature information.',
  P0000014: 'One standard branded UV transfer vehicle decal, waterproof and weather-resistant.',
  P0000015:
    'Custom UV transfer vehicle decal with logo or artwork. From CNY 30, depending on size, quantity, finish and sample requirements.',
  P0000016: 'Quick-drying cotton sports towel with embroidered logo for cycling and events.',
  P0000017: 'Pure cotton short-sleeved T-shirt with chest print, available in multiple sizes.',
  P0000018: 'Adjustable canvas sun cap with embroidered logo.',
  P0000019: 'Windproof, water-repellent riding jacket with printed branding.',
  P0000029:
    'Fleece-lined hoodie with embroidered logo in multiple sizes. For store staff, rider events or branded gifts.',
  P0000021: 'Disposable nitrile gloves with printed logo. 100 gloves per box.',
  P0000022: 'One pair of hard-wearing, non-slip mechanic gloves with embroidered logo.',
  P0000031:
    '2600 × 1000 mm mat with waterproof TPU backing and a durable plush surface for workshop repairs, vehicle maintenance and floor protection.',
  P0000032:
    'Heavy-duty motorcycle webbing keychain with woven or embroidered branding and a locking metal clip.',
  P0000033:
    'Metallic-finish keychain with metal ring and clip. Can be printed with a logo for promotions, in-store activities or gifts with orders.',
  P0000034:
    'Stretchy, breathable sun protection sleeves with branding. For rides, in-store events and promotional giveaways.',
  P0000020: '3 × 3 m folding tent with branded canopy for trade shows and store events.',
  P0000023:
    'Double-sided printed feather flag with pole and base for storefronts, trade shows and events.',
  P0000024:
    'Paper carrier bag with optional GR logo and campaign graphics. Estimate based on standard sizes and one- or two-color printing.',
  P0000025:
    'Double-sided branded business cards. Estimate based on 100 cards per box, on standard coated or specialty paper.',
  P0000026:
    'PVC staff ID card with branding, space for employee information and a lanyard for in-store identification.',
  P0000027:
    'Clear holder with lanyard for staff IDs or temporary visitor passes at stores, shows and events.',
  P0000035:
    'Lightweight, durable, foldable shopping bag with branded print for shopping, exhibition materials and giveaways.',
};
export const specification = (item: Material) =>
  locale.value === 'zh-CN' ? item.spec : (specs[item.model] ?? item.spec);
function translate(
  zh: string,
  en: string,
  fr: string,
  it: string,
  de: string,
  es: string,
  ja: string,
) {
  const values: Record<Locale, string> = { 'zh-CN': zh, en, fr, it, de, es, ja };
  return values[locale.value];
}
export const labels = computed(() => ({
  search: translate(
    '搜索名称、物料编号或分类',
    'Search name, code or category',
    'Nom, référence ou catégorie',
    'Nome, codice o categoria',
    'Name, Code oder Kategorie',
    'Nombre, código o categoría',
    '商品名・品番・カテゴリーで検索',
  ),
  all: translate(
    '全部分类',
    'All categories',
    'Toutes les catégories',
    'Tutte le categorie',
    'Alle Kategorien',
    'Todas las categorías',
    'すべてのカテゴリー',
  ),
  spec: translate(
    '规格 / 说明',
    'Specifications',
    'Caractéristiques (anglais)',
    'Specifiche (inglese)',
    'Beschreibung (Englisch)',
    'Especificaciones (inglés)',
    '仕様・説明（英語）',
  ),
  pending: translate(
    '资料待补',
    'Coming soon',
    'À venir',
    'In arrivo',
    'Demnächst',
    'Próximamente',
    '準備中',
  ),
  flag: translate(
    '水滴旗',
    'Teardrop Flag',
    'Drapeau goutte',
    'Bandiera a goccia',
    'Tropfenflagge',
    'Bandera de gota',
    'しずく型フラッグ',
  ),
  missing: translate(
    '编号、规格和点数待补',
    'Code, specifications and points pending',
    'Référence, détails et points à préciser',
    'Codice, specifiche e punti da definire',
    'Code, Details und Punkte folgen',
    'Código, detalles y puntos pendientes',
    '品番・仕様・ポイントは未定です',
  ),
  count: translate(
    '可选 · 1 待补',
    'available · 1 pending',
    'disponibles · 1 à venir',
    'disponibili · 1 in arrivo',
    'verfügbar · 1 demnächst',
    'disponibles · 1 pendiente',
    '点選択可 · 1点準備中',
  ),
  quote: translate(
    '按定制报价',
    'Custom quote',
    'Sur devis',
    'Su preventivo',
    'Auf Anfrage',
    'A cotizar',
    '要見積もり',
  ),
  points: translate('点', 'pts', 'pts', 'pt', 'Pkt.', 'pts', 'ポイント'),
  price: translate(
    '建议零售价',
    'MSRP',
    'Prix conseillé',
    'Prezzo consigliato',
    'UVP',
    'PVP recomendado',
    '希望小売価格',
  ),
}));
export const categoryNames = computed<Record<string, string>>(() => ({
  陈列硬件: translate(
    '陈列硬件',
    'Display Hardware',
    'Présentoirs',
    'Espositori',
    'Displays',
    'Expositores',
    '展示什器',
  ),
  地推套装: translate(
    '地推套装',
    'Field Promotion Kit',
    'Kits promotionnels',
    'Kit promozionali',
    'Aktionssets',
    'Kits promocionales',
    '販促セット',
  ),
  POS消耗物料: translate(
    'POS消耗物料',
    'POS Consumables',
    'Consommables PLV',
    'Materiali POS',
    'POS-Verbrauchsmaterial',
    'Consumibles para tienda',
    '店頭販促用品',
  ),
  品牌穿戴: translate(
    '品牌穿戴',
    'Branded Apparel',
    'Vêtements de marque',
    'Abbigliamento di marca',
    'Markenbekleidung',
    'Ropa de marca',
    'ブランドウェア',
  ),
  维修与骑行周边: translate(
    '维修与骑行周边',
    'Repair & Ride Accessories',
    'Entretien et accessoires moto',
    'Accessori per officina e moto',
    'Werkstatt- und Motorradzubehör',
    'Accesorios de taller y moto',
    '整備・ライディング用品',
  ),
  门店与活动物料: translate(
    '门店与活动物料',
    'Store & Event Materials',
    'Boutiques et événements',
    'Negozi ed eventi',
    'Laden- und Eventbedarf',
    'Tiendas y eventos',
    '店舗・イベント用品',
  ),
}));
export const units = computed<Record<string, string>>(() => {
  const piece = translate('个', 'pc', 'pce', 'pz', 'Stk.', 'ud.', '個'),
    set = translate('套', 'set', 'lot', 'set', 'Set', 'set', 'セット'),
    pair = translate('双', 'pair', 'paire', 'paio', 'Paar', 'par', '組');
  return {
    个: piece,
    条: piece,
    件: piece,
    顶: piece,
    套: set,
    组: set,
    双: pair,
    副: pair,
    包: translate('包', 'pack', 'paquet', 'pacco', 'Packung', 'paquete', '袋'),
    张: translate('张', 'sheet', 'feuille', 'foglio', 'Blatt', 'hoja', '枚'),
    本: translate('本', 'copy', 'ex.', 'copia', 'Ex.', 'ejemplar', '冊'),
    盒: translate('盒', 'box', 'boîte', 'scatola', 'Box', 'caja', '箱'),
  };
});
