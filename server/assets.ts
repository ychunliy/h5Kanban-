import { z } from 'zod';
import type { Asset, MetadataField } from '../shared/types.js';
import { SERIES_OPTIONS } from '../shared/types.js';
import { assetDisplayName, assetDownloadName } from '../shared/asset-names.js';
import type { Row } from './database.js';
import { config } from './config.js';
const text = z.string().trim().max(100).default('');
const maxTagValues = 50;
export const categoryFields = ['type', 'series', 'model'] as const;
export type CategoryField = (typeof categoryFields)[number];
export const tagFields = [
  ...categoryFields,
  'sourceType',
  'theme',
  'source',
  'aspectRatio',
  'vehicleBrand',
  'commercialUseStatus',
] as const;
export type TagField = (typeof tagFields)[number];
export const metadataOptions: Partial<Record<MetadataField, string[]>> = {
  type: ['Product', 'Lifestyle', 'B-Roll'],
  series: [...SERIES_OPTIONS],
  model: [
    'GR-MT6-L',
    'GR-MT7',
    'GR-MT8',
    'GR-MT9',
    'GR-MT11',
    'GR-MT13',
    'GR-MT13-M6',
    'GR-MT13-M8',
    'GR-MT13-M10',
    'GR-MT16',
    'GR-MT71',
    'GR-MT90-L',
    'GR-MW60-L',
    'GR-MW61',
    'GR-MW62',
    'GR-MW63',
    'GR-MW65',
    'GR-MW66-M6',
    'GR-MW66-M8',
    'GR-MW67',
    'GR-MW71',
    'GR-MW90-L',
    'MS60',
    'MS61',
    'MS62',
    'MS63',
    'MS65-M6',
    'MS65-M8',
    'MS65-M10',
    'MS66-L',
    'MS67',
    'MS68-L',
    'PP08',
    'PP20',
  ],
  sourceType: ['OFF', 'CTR', 'CTR-EDIT', 'CTR-MIX', 'BRAND-MIX', 'RAW', 'ADS'],
  theme: [
    'PRODUCT',
    'FEATURE',
    'RIDING',
    'EXHBITION',
    'MIXED',
    'CLOSE-UP SHOT',
    'INSTALLATION',
    'EXHIBITION',
    'REVIEW',
    'QUICK_RELEASE',
    'BRAND',
    'LIFESTYLE',
    'DAMPING',
    'UNSORTED',
  ],
  source: ['MIXED', 'RAW', 'OFF'],
  aspectRatio: ['9:16', '16:9'],
  vehicleBrand: ['BMW', 'KTM'],
  commercialUseStatus: ['Permitted', 'Social Media Only'],
};

const tagList = (maxLength = 100) =>
  z.preprocess(
    (value) => {
      // Multipart forms send JSON text; PATCH requests can send arrays directly.
      if (typeof value !== 'string') return value;
      try {
        return JSON.parse(value);
      } catch {
        return value;
      }
    },
    z
      .array(z.string().trim().min(1).max(maxLength))
      .max(maxTagValues)
      .transform((values) => [
        ...new Map(values.map((value) => [value.toLowerCase(), value])).values(),
      ]),
  );
export const metadataSchema = z.object({
  name: z.string().trim().max(200_000).default(''),
  kind: z.enum(['image', 'video']),
  typeTags: tagList(),
  seriesTags: tagList(),
  modelTags: tagList(),
  sourceTypeTags: tagList(),
  themeTags: tagList(200),
  sourceTags: tagList(),
  aspectRatioTags: tagList(),
  vehicleBrandTags: tagList(),
  vehicleBrandModel: text,
  commercialUseStatusTags: tagList(),
  licenseTerm: z.string().trim().max(200).default(''),
  creator: text,
  sku: text,
  platform: text,
  status: z.enum(['draft', 'published']).default('draft'),
});
export function tagValues(row: Row, field: TagField): string[] {
  const stored = row[`${field}Tags`];
  if (typeof stored === 'string') {
    try {
      const values: unknown = JSON.parse(stored);
      if (Array.isArray(values))
        return values.filter(
          (value): value is string => typeof value === 'string' && !!value.trim(),
        );
    } catch {
      /* Fall back to the legacy scalar column. */
    }
  }
  return row[field] ? [String(row[field])] : [];
}
const metadataInput = z.object({}).passthrough();
export function assetMetadata(body: unknown, existing: Row = {}) {
  const input = metadataInput.parse(body);
  const tags = Object.fromEntries(
    tagFields.map((field) => {
      const key = `${field}Tags`;
      const value = Object.hasOwn(input, key)
        ? input[key]
        : Object.hasOwn(input, field)
          ? input[field] === ''
            ? []
            : [input[field]]
          : tagValues(existing, field);
      return [key, value];
    }),
  );
  const metadata = metadataSchema.parse({
    ...existing,
    ...input,
    ...tags,
    vehicleBrandModel: input.vehicleBrandModel ?? existing.vehicleBrandModel ?? '',
    licenseTerm: input.licenseTerm ?? existing.licenseTerm ?? '',
  });
  const previousSeries = tagValues(existing, 'series');
  if (
    metadata.seriesTags.some(
      (value) =>
        !SERIES_OPTIONS.includes(value as (typeof SERIES_OPTIONS)[number]) &&
        !previousSeries.includes(value),
    )
  ) {
    throw new z.ZodError([{ code: 'custom', path: ['seriesTags'], message: '请选择预设的系列' }]);
  }
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(metadata))
    result[key] = Array.isArray(value) ? JSON.stringify(value) : value;
  // Keep scalar fields for older clients while preserving all selections in JSON columns.
  for (const field of tagFields) result[field] = metadata[`${field}Tags`][0] || '';
  result.name = assetDisplayName(metadata, existing.name || metadata.name || '');
  return result;
}
export function toAsset(row: Row): Asset {
  const {
    ossBucket,
    ossKey,
    ossCoverKey,
    ossImportIdentity,
    previewSet,
    previewBucket,
    previewAttempt,
    legacyName,
    ...fields
  } = row;
  const demo = !!Number(row.demo);
  const rendition =
    !demo && previewSet && previewBucket && previewBucket === process.env.OSS_BUCKET
      ? '/api/assets/' + row.id + '/rendition/'
      : '';
  const tags = Object.fromEntries(
    tagFields.map((field) => [`${field}Tags`, tagValues(row, field)]),
  );
  const scalars = Object.fromEntries(
    tagFields.map((field) => [field, tagValues(row, field)[0] || '']),
  );
  return {
    ...fields,
    ...scalars,
    ...tags,
    name: demo ? row.name : assetDisplayName(row, row.name || row.originalName || 'asset'),
    downloadName: assetDownloadName(row),
    vehicleBrandModel: row.vehicleBrandModel || '',
    licenseTerm: row.licenseTerm || '',
    operatorName: row.operatorName || '',
    size: Number(row.size),
    demo,
    importedFromOss: !!ossImportIdentity,
    url: demo ? (row.kind === 'image' ? `/demo/${row.id}.svg` : '') : `/media/${row.filename}`,
    previewUrl: rendition
      ? rendition + (row.kind === 'video' ? 'video' : 'detail')
      : !demo && row.kind === 'image' && ossKey
        ? `/api/assets/${row.id}/preview?size=detail`
        : '',
    coverUrl: demo
      ? `/demo/${row.id}.svg`
      : rendition
        ? rendition + 'card'
        : row.coverFilename
          ? `/media/${row.coverFilename}`
          : row.kind === 'image'
            ? ossKey
              ? `/api/assets/${row.id}/preview?size=card`
              : `/media/${row.filename}`
            : ossKey
              ? `/api/assets/${row.id}/cover`
              : '',
  } as Asset;
}
export function tagSql(field: TagField, alias: string) {
  const json = `COALESCE(assets.${field}Tags, JSON_ARRAY(assets.${field}))`;
  if (config.dbClient !== 'mysql')
    return { table: `json_each(${json}) AS ${alias}`, value: `${alias}.value` };
  // Enumerate the same maximum accepted by validation using functions available in MySQL 5.7.
  const indexes = Array.from(
    { length: maxTagValues },
    (_, index) => `SELECT ${index} AS tagIndex`,
  ).join(' UNION ALL ');
  const extracted = `JSON_EXTRACT(${json}, CONCAT('$[', ${alias}.tagIndex, ']'))`;
  return {
    table: `(${indexes}) AS ${alias}`,
    value: `(CASE WHEN JSON_TYPE(${extracted}) = 'STRING' THEN JSON_UNQUOTE(${extracted}) END)`,
  };
}
export function filters(values: Record<string, unknown>, admin = false) {
  const clauses: string[] = admin ? [] : ["status = 'published'"];
  const params: (string | number)[] = [];
  for (const key of ['kind', ...(admin ? ['status'] : [])]) {
    if (typeof values[key] === 'string' && values[key]) {
      clauses.push(`${key} = ?`);
      params.push(String(values[key]));
    }
  }
  for (const field of categoryFields) {
    const value = values[field];
    if (typeof value === 'string' && value) {
      const tag = tagSql(field, 'selected_tag');
      clauses.push(`EXISTS (SELECT 1 FROM ${tag.table} WHERE ${tag.value} = ?)`);
      params.push(value);
    }
  }
  if (typeof values.q === 'string' && values.q.trim()) {
    clauses.push(
      `(LOWER(name) LIKE ? OR LOWER(sku) LIKE ? OR ${categoryFields
        .map((field) => {
          const tag = tagSql(field, 'search_tag');
          return `EXISTS (SELECT 1 FROM ${tag.table} WHERE LOWER(${tag.value}) LIKE ?)`;
        })
        .join(' OR ')})`,
    );
    const q = `%${values.q.trim().toLowerCase().slice(0, 200)}%`;
    params.push(q, q, ...categoryFields.map(() => q));
  }
  return { where: clauses.length ? ` WHERE ${clauses.join(' AND ')}` : '', params };
}
export function detectMedia(
  bytes: Buffer,
): { mime: string; extension: string; kind: 'image' | 'video' } | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)
    return { mime: 'image/jpeg', extension: '.jpg', kind: 'image' };
  if (bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])))
    return { mime: 'image/png', extension: '.png', kind: 'image' };
  if (/^GIF8[79]a/.test(bytes.subarray(0, 6).toString()))
    return { mime: 'image/gif', extension: '.gif', kind: 'image' };
  if (bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP')
    return { mime: 'image/webp', extension: '.webp', kind: 'image' };
  if (bytes.toString('ascii', 4, 8) === 'ftyp') {
    const brand = bytes.toString('ascii', 8, 12);
    if (!['isom', 'iso2', 'mp41', 'mp42', 'avc1', 'M4V ', 'qt  '].includes(brand)) return null;
    const quicktime = brand === 'qt  ';
    return {
      mime: quicktime ? 'video/quicktime' : 'video/mp4',
      extension: quicktime ? '.mov' : '.mp4',
      kind: 'video',
    };
  }
  if (
    bytes.subarray(0, 4).equals(Buffer.from([26, 69, 223, 163])) &&
    bytes.includes(Buffer.from('webm'))
  )
    return { mime: 'video/webm', extension: '.webm', kind: 'video' };
  return null;
}
