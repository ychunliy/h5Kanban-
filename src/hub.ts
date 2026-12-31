import { computed, shallowRef } from 'vue';
import { locale, type Locale } from './i18n';
export const viewer = shallowRef<{
  id: string;
  username: string;
  displayName: string;
  emailVerified: boolean;
} | null>(null);
const copy: Record<
  Locale,
  [string, string, string, string, string, string, string, string, string, string, string]
> = {
  'zh-CN': [
    '合作伙伴中心',
    '全球合作伙伴中心',
    '尊敬的合作伙伴，欢迎回来',
    '素材中心',
    '浏览和下载产品图片、视频及宣传资料',
    'GR 商城',
    '按系列和型号查找产品，查看相关素材',
    '全部系列',
    '搜索系列或型号',
    '暂无匹配的产品',
    '目前可浏览已发布素材关联的产品，在线订货尚未开放。',
  ],
  en: [
    'Partner Hub',
    'Global Partner HUB',
    'Welcome back, our valued partner',
    'Media Center',
    'Browse and download product photos, videos and marketing materials.',
    'GR Depot',
    'Find products by series or model and explore related media.',
    'All series',
    'Search series or models',
    'No matching products',
    'Browse products with published media. Online ordering is not open yet.',
  ],
  fr: [
    'Espace partenaires',
    'Portail mondial des partenaires',
    'Chers partenaires, heureux de vous retrouver !',
    'Médiathèque',
    'Consultez et téléchargez photos, vidéos et supports marketing.',
    'Boutique GR',
    'Retrouvez les produits par série ou modèle et leurs médias.',
    'Toutes les séries',
    'Rechercher une série ou un modèle',
    'Aucun résultat',
    'Produits avec médias publiés. Commande en ligne non disponible.',
  ],
  it: [
    'Area partner',
    'Portale globale dei partner',
    'Gentile partner, bentornato!',
    'Multimedia',
    'Sfoglia e scarica foto, video e materiali promozionali.',
    'Negozio GR',
    'Cerca per serie o modello e consulta i contenuti correlati.',
    'Tutte le serie',
    'Cerca serie o modello',
    'Nessun risultato',
    'Prodotti con contenuti pubblicati. Ordini online non ancora disponibili.',
  ],
  de: [
    'Partnerportal',
    'Globales Partnerportal',
    'Willkommen zurück, geschätzter Partner!',
    'Medien',
    'Produktfotos, Videos und Werbematerial ansehen und herunterladen.',
    'GR-Shop',
    'Produkte und Medien nach Serie oder Modell finden.',
    'Alle Serien',
    'Serie oder Modell suchen',
    'Keine Treffer',
    'Produkte mit veröffentlichten Medien. Online-Bestellungen sind noch nicht möglich.',
  ],
  es: [
    'Portal de socios',
    'Portal global de socios',
    '¡Qué alegría tenerte de vuelta, estimado socio!',
    'Multimedia',
    'Consulta y descarga fotos, vídeos y material promocional.',
    'Tienda GR',
    'Busca por serie o modelo y consulta el material relacionado.',
    'Todas las series',
    'Buscar serie o modelo',
    'Sin resultados',
    'Productos con contenido publicado. Pedidos en línea aún no disponibles.',
  ],
  ja: [
    'パートナーセンター',
    'グローバルパートナーセンター',
    'パートナーの皆様、おかえりなさい',
    '素材センター',
    '製品画像や動画、販促資料を閲覧・ダウンロード',
    'GR ストア',
    'シリーズや型番から製品と関連素材を検索',
    '全シリーズ',
    'シリーズ・型番を検索',
    '該当する製品はありません',
    '公開素材に関連する製品を掲載しています。オンライン注文は準備中です。',
  ],
};
export const hub = computed(() => {
  const [title, header, welcome, media, mediaText, products, productText, all, search, empty, note] =
    copy[locale.value];
  return { title, header, welcome, media, mediaText, products, productText, all, search, empty, note };
});
