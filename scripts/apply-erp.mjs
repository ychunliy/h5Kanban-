import { readFileSync, writeFileSync, copyFileSync, mkdirSync, existsSync } from 'node:fs';
import path from 'node:path';
const target = process.argv[2];
if (
  !target ||
  !existsSync(path.join(target, 'backend/app.js')) ||
  !existsSync(path.join(target, 'frontend/src/router/index.ts'))
)
  throw new Error('Pass the existing ERP repository root');
const files = [
  'backend/config/load-env.js',
  'backend/routes/media-admin.routes.js',
  'frontend/src/api/media.ts',
  'frontend/src/utils/asset-names.ts',
  'frontend/src/views/materials/index.vue',
  'frontend/src/views/h5Accounts/index.vue',
];
for (const file of files) {
  const dest = path.join(target, file);
  mkdirSync(path.dirname(dest), { recursive: true });
  copyFileSync(path.join('integration/erp', file), dest);
}
function edit(file, update) {
  const dest = path.join(target, file);
  const source = readFileSync(dest, 'utf8');
  const result = update(source);
  if (result !== source) writeFileSync(dest, result);
}
edit('backend/app.js', (source) =>
  source.includes("require('./routes/media-admin.routes')")
    ? source
    : source.replace(
        '// 健康检查',
        "// 素材与 H5 账号管理：沿用 ERP JWT 和全局管理员权限\napp.use('/api/media-admin', require('./routes/media-admin.routes'));\n\n// 健康检查",
      ),
);
edit('backend/app.js', (source) =>
  source.includes("require('./config/load-env')")
    ? source
    : `require('./config/load-env');\n${source}`,
);
edit('frontend/vite.config.ts', (source) =>
  source.includes('strictPort: true')
    ? source
    : source
        .replace(
          '  server: {',
          "  server: {\n    host: '127.0.0.1',\n    port: 5174,\n    strictPort: true,",
        )
        .replace("target: 'http://localhost:3000'", "target: 'http://127.0.0.1:3000'"),
);
edit('frontend/src/router/index.ts', (source) => {
  if (!source.includes("name: 'Materials'"))
    source = source.replace(
      "      {\n        path: 'departments',",
      "      {\n        path: 'materials', name: 'Materials', component: () => import('../views/materials/index.vue'),\n        meta: { title: '素材管理', requiresAuth: true }\n      },\n      {\n        path: 'h5-login-info', name: 'H5LoginInfo', component: () => import('../views/h5Accounts/index.vue'),\n        meta: { title: 'H5登录信息', requiresAuth: true }\n      },\n      {\n        path: 'departments',",
    );
  // Handle CRLF sources without converting unrelated files.
  if (!source.includes("name: 'Materials'"))
    source = source.replace(
      "        path: 'departments',",
      "        path: 'materials', name: 'Materials', component: () => import('../views/materials/index.vue'),\n        meta: { title: '素材管理', requiresAuth: true }\n      },\n      {\n        path: 'h5-login-info', name: 'H5LoginInfo', component: () => import('../views/h5Accounts/index.vue'),\n        meta: { title: 'H5登录信息', requiresAuth: true }\n      },\n      {\n        path: 'departments',",
    );
  if (!source.includes('素材与 H5 账号管理仅限'))
    source = source.replace(
      '  const currentRole = currentUser?.role',
      "  const currentRole = currentUser?.role\n\n  // 素材与 H5 账号管理仅限超级管理员和管理员\n  if (['/materials', '/h5-login-info'].includes(to.path) && !['super_admin', 'admin'].includes(currentRole || '')) {\n    next('/homeView')\n    return\n  }",
    );
  return source.replace("title: 'H5登录信息'", "title: '登录信息'");
});
edit('frontend/src/layout/index.vue', (source) => {
  const mediaMenu = [
    '        <el-sub-menu v-if="canManageMedia" index="media-management">',
    '          <template #title>素材管理</template>',
    '          <el-menu-item index="/materials">素材管理</el-menu-item>',
    '          <el-menu-item index="/h5-login-info">登录信息</el-menu-item>',
    '        </el-sub-menu>',
  ].join(source.includes('\r\n') ? '\r\n' : '\n');
  if (!source.includes('index="/materials"'))
    source = source.replace(
      '        <!-- <el-menu-item index="/inventory">',
      `${mediaMenu}\n        <!-- <el-menu-item index="/inventory">`,
    );
  else if (!source.includes('index="media-management"'))
    source = source.replace(
      /^[ \t]*<el-menu-item v-if="canManageMedia" index="\/materials">素材管理<\/el-menu-item>\r?\n[ \t]*<el-menu-item v-if="canManageMedia" index="\/h5-login-info">(?:H5)?登录信息<\/el-menu-item>/m,
      mediaMenu,
    );
  if (!source.includes('const canManageMedia'))
    source = source.replace(
      'const canManageOrg = computed',
      "const canManageMedia = computed(() => ['super_admin', 'admin'].includes(userInfo.value.role))\n\nconst canManageOrg = computed",
    );
  if (!source.includes("'/h5-login-info':"))
    source = source.replace(
      "  '/departments': { name: '部门管理', path: '/departments' }",
      "  '/materials': { name: '素材管理', path: '/materials' },\n  '/h5-login-info': { name: '素材管理', path: '/materials' },\n  '/departments': { name: '部门管理', path: '/departments' }",
    );
  return source;
});
console.log(
  'ERP integration applied. Configure MEDIA_SERVICE_URL and MEDIA_SERVICE_KEY in the ERP backend environment.',
);
