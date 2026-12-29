import { tagValues, toAsset } from './assets.js';
import { query } from './database.js';
import type { ProductCard } from '../shared/types.js';

// A public model index, not a price list. Do not expose OSS keys or internal asset notes.
export async function productCards() {
  const rows = await query(`SELECT id, kind, series, seriesTags, model, modelTags, demo, filename,
    coverFilename, ossKey, previewBucket, previewSet FROM assets
    WHERE status='published' ORDER BY kind ASC, createdAt DESC, id`);
  const models = new Map<string, ProductCard>();
  const series = new Set<string>();
  for (const row of rows) {
    const tags = tagValues(row, 'series');
    tags.forEach((name) => series.add(name));
    const names = new Set(tagValues(row, 'model'));
    if (!names.size) continue;
    const asset = toAsset(row);
    for (const model of names) {
      const item: ProductCard = models.get(model) ?? { model, series: [], count: 0, photos: [] };
      models.set(model, item);
      item.series = [...new Set([...item.series, ...tags])];
      item.count++;
      if (asset.coverUrl && item.photos.length < 6)
        item.photos.push({
          thumb: asset.coverUrl,
          image: row.kind === 'image' ? asset.previewUrl || asset.coverUrl : asset.coverUrl,
        });
    }
  }
  return {
    series: [...series].sort(),
    items: [...models.values()].sort((a, b) =>
      a.model.localeCompare(b.model, 'en', { numeric: true }),
    ),
  };
}
