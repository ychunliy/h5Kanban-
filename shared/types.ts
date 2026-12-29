export type MediaKind = 'image' | 'video';
export type AssetStatus = 'draft' | 'published';
export const SERIES_OPTIONS = [
  'GR-Pro',
  'GR-Ultra',
  'GR-Air',
  'Accessory',
  'Phone Case',
  'Car Mount',
] as const;
export interface Asset {
  id: string;
  name: string;
  kind: MediaKind;
  type: string;
  series: string;
  model: string;
  typeTags: string[];
  seriesTags: string[];
  modelTags: string[];
  sourceTypeTags: string[];
  themeTags: string[];
  sourceTags: string[];
  aspectRatioTags: string[];
  vehicleBrandTags: string[];
  sourceType: string;
  aspectRatio: string;
  vehicleBrand: string;
  vehicleBrandModel: string;
  commercialUseStatus: string;
  commercialUseStatusTags: string[];
  licenseTerm: string;
  operatorName: string;
  theme: string;
  creator: string;
  sku: string;
  source: string;
  platform: string;
  status: AssetStatus;
  filename: string | null;
  coverFilename: string | null;
  originalName: string;
  downloadName?: string;
  mime: string;
  size: number;
  createdAt: string;
  updatedAt: string;
  demo: boolean;
  url: string;
  coverUrl: string;
  previewUrl?: string;
  importedFromOss: boolean;
}
export interface AssetPage {
  items: Asset[];
  total: number;
  page: number;
  pageSize: number;
}
export interface CatalogGroup {
  name: string;
  count: number;
}
export interface Catalog {
  total: number;
  images: number;
  videos: number;
  types: CatalogGroup[];
  series: CatalogGroup[];
  models: CatalogGroup[];
  demo: boolean;
}
export interface H5Account {
  email: string | null;
  emailVerified: boolean;
  passwordAvailable: boolean;
  id: string;
  username: string;
  displayName: string;
  enabled: boolean;
  remark: string;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}
export type MetadataField =
  | 'type'
  | 'series'
  | 'model'
  | 'sku'
  | 'platform'
  | 'creator'
  | 'theme'
  | 'source'
  | 'sourceType'
  | 'aspectRatio'
  | 'vehicleBrand'
  | 'commercialUseStatus';
export type MetadataOptions = Record<MetadataField, string[]>;

export interface ProductCard {
  model: string;
  series: string[];
  count: number;
  photos: { thumb: string; image: string }[];
}
