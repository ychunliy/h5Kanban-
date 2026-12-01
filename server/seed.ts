import { execute, query } from './database.js';
export async function seedDemo() {
  const [row] = await query('SELECT COUNT(*) AS count FROM assets');
  if (Number(row.count)) return;
  const entries = [
    ['demo-01', 'Into the open road', 'image', 'Lifestyle', 'GR-Pro', 'GR-MT11', 'Adventure'],
    ['demo-02', 'Made for the long way', 'video', 'Lifestyle', 'GR-Pro', 'GR-MT11', 'On the road'],
    ['demo-03', 'Every detail matters', 'image', 'Product', 'GR-Pro', 'GR-MT13', 'Studio'],
    ['demo-04', 'Find your own horizon', 'image', 'Lifestyle', 'GR-Ultra', 'GR-MW61', 'Adventure'],
    ['demo-05', 'A closer connection', 'image', 'Product', 'GR-Pro', 'GR-MT7', 'Detail'],
    [
      'demo-06',
      'Ready. Set. Explore.',
      'video',
      'Installation',
      'GR-Pro',
      'GR-MT11',
      'Installation',
    ],
    [
      'demo-07',
      'Less ordinary, more outside',
      'image',
      'Lifestyle',
      'GR-Ultra',
      'GR-MW65',
      'Adventure',
    ],
    ['demo-08', 'Designed to go further', 'image', 'Product', 'GR-Pro', 'GR-MT13', 'Studio'],
    ['demo-09', 'The weekend starts here', 'image', 'Lifestyle', 'GR-Pro', 'GR-MT7', 'On the road'],
    ['demo-10', 'Built around your ride', 'video', 'Product', 'GR-Ultra', 'GR-MW61', 'Detail'],
    ['demo-11', 'Meet your next adventure', 'image', 'Lifestyle', 'GR-Pro', 'GR-MT11', 'Adventure'],
    ['demo-12', 'Make it yours', 'image', 'Installation', 'GR-Pro', 'GR-MT7', 'Installation'],
  ];
  for (const [id, name, kind, type, series, model, theme] of entries) {
    const now = new Date().toISOString();
    await execute(
      `INSERT INTO assets (id,name,kind,type,series,model,theme,creator,sku,source,platform,status,filename,coverFilename,originalName,mime,size,demo,createdAt,updatedAt) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [
        id!,
        name!,
        kind!,
        type!,
        series!,
        model!,
        theme!,
        'GRXPLORE',
        'DEMO',
        'Demo',
        'Brand',
        'published',
        null,
        null,
        `${id}.svg`,
        kind === 'image' ? 'image/svg+xml' : 'video/mp4',
        0,
        1,
        now,
        now,
      ],
    );
  }
}
