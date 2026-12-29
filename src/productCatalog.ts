import { api, ApiError } from './api';
import type { ProductCard, AssetPage } from '../shared/types';

// A staging server may still be running the pre-catalog release.
export async function catalogData(coverOnly = false) {
  try {
    return await api<{ series: string[]; items: ProductCard[] }>('/api/catalog/products');
  } catch (e) {
    if (!(e instanceof ApiError) || e.status !== 404) throw e;
  }
  const groups = new Set<string>();
  const models = new Map<string, ProductCard>();
  const seen = new Set<string>();
  for (let page = 1; ; page++) {
    const data = await api<AssetPage>('/api/assets?pageSize=50&page=' + page);
    for (const asset of data.items) {
      if (seen.has(asset.id)) continue;
      seen.add(asset.id);
      const tags = asset.seriesTags || [asset.series].filter(Boolean);
      tags.forEach((tag) => groups.add(tag));
      for (const model of new Set(asset.modelTags || [asset.model].filter(Boolean))) {
        const item: ProductCard = models.get(model) || { model, series: [], photos: [], count: 0 };
        item.count++;
        item.series = [...new Set([...item.series, ...tags])];
        if (asset.coverUrl && item.photos.length < 6)
          item.photos.push({
            thumb: asset.coverUrl,
            image: asset.previewUrl && asset.kind === 'image' ? asset.previewUrl : asset.coverUrl,
          });
        models.set(model, item);
      }
    }
    // On older servers the first model follows asset order. Stop once its cover is known.
    if (coverOnly && models.values().next().value?.photos.length) break;
    if (!data.items.length || page * data.pageSize >= data.total) break;
  }
  return { series: [...groups].sort(), items: [...models.values()] };
}
