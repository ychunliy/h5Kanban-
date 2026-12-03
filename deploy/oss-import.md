# 将 Images、Videos 接入 ERP 和 H5

目标桶是截图中的 `grx-media-lib`，地域为华南3（广州）。只导入 `Images/`、`Videos/`，包含子目录；不会扫描 `EICMA-images/` 和 `EICMA-videos/`。

以下配置用于正式环境。当前测试站读取同一批原素材时，使用 [测试站读取原桶配置](oss-import-staging.md)：`OSS_IMPORT_BUCKET=grx-media-lib`，新上传仍用 `OSS_BUCKET=h5kanban-media-test`，素材登记写入 `grxplore_assets_test`。

## 1. 宝塔素材服务配置

Node.js 使用 24 LTS。多选筛选、分类统计和下拉值查询已改用 MySQL 5.7 提供的 JSON 函数，可沿用截图中的 5.7.40，无需升级现有 ERP 的数据库服务。上传包不含本地环境配置、数据库、上传文件或 Windows 依赖；解压到服务器后运行 `npm install --omit=dev` 和 `npm run setup:production`，再配置服务器 `.env.production`。包内已附带 Vite 前端和后端构建结果，启动命令为 `npm run start:production`。

在宝塔 MySQL 创建 `grxplore_assets` 数据库和专用账号，字符集为 utf8mb4。运行 `npm run setup:production`，编辑生成的 `.env.production`，保留自动生成的管理员密码、会话密钥、密码加密密钥和 ERP 服务密钥，填写正式域名并设置：

```dotenv
DB_CLIENT=mysql
MYSQL_HOST=127.0.0.1
MYSQL_PORT=3306
MYSQL_DATABASE=grxplore_assets
MYSQL_USER=grxplore_assets
MYSQL_PASSWORD=填写宝塔数据库密码
MEDIA_STORAGE=oss
OSS_BUCKET=grx-media-lib
OSS_REGION=oss-cn-guangzhou
OSS_ENDPOINT=https://oss-cn-guangzhou.aliyuncs.com
OSS_CNAME=false
OSS_ACCESS_KEY_ID=填写服务端专用RAM凭据
OSS_ACCESS_KEY_SECRET=填写服务端专用RAM凭据
SEED_DEMO=false
```

凭据只填在服务器环境中。RAM 权限：桶内 Images/、Videos/ 的 ListObjects 和 GetObject；新文件目录 ERP/* 的 PutObject、GetObject、DeleteObject。ListObjects 是桶级权限，可按前缀限制。若服务器和桶都在广州，可使用 `oss-cn-guangzhou-internal.aliyuncs.com` 内网地址；若默认公网地址被 OSS 限制，配置桶已绑定的 HTTPS 自定义域名并设置 `OSS_CNAME=true`。

配置完成后构建项目并重启素材服务；服务会自动建立数据库表。改成 MySQL 不会自动迁移本地 SQLite 里的记录。现有线上数据升级前先备份。

ERP 后端的 `MEDIA_SERVICE_URL` 指向该素材服务，`MEDIA_SERVICE_KEY` 与素材服务的 `ERP_SERVICE_KEY` 一致。将本项目 `integration/erp` 中的更新部署到现有 ERP，重新构建 ERP 前端并重启后端。

## 2. 第一次导入

1. ERP → 素材管理 → 导入 OSS 素材。
2. 查看扫描数量、已导入数量和文件示例。
3. 点击「导入素材」，服务分页写入 MySQL，初始状态为已下架，重复文件自动跳过。
4. 在列表直接点击「发布」或「全部发布」。分类允许为空，需要时再通过「编辑」补充内容类型、系列、型号等字段。
5. H5 登录后刷新即可看到，PC 使用同一个接口。

OSS 文件名不能可靠还原所有业务下拉字段，首次导入保留空分类，发布不受分类限制。数据库保存文件位置和素材信息，原始文件继续保留在 OSS。删除历史导入记录只删除登记；重新导入不会覆盖已经整理过的记录。

## 3. 后续新增素材

直接在 ERP 上传图片或视频，填写字段后保存并发布。接口先上传到 OSS 的 `ERP/Images/` 或 `ERP/Videos/`，成功后记录数据库，H5 刷新读取已发布素材。

## 4. 已接入的接口

| 接口 | 用途 |
| --- | --- |
| GET /api/media-admin/oss-import?prefix=Images%2F | ERP 预览 Images 的一页结果 |
| POST /api/media-admin/oss-import | ERP 导入一页，JSON 为 prefix 和可选 cursor |
| GET /api/media-admin/assets | ERP 查看、整理导入后的记录 |
| POST /api/media-admin/assets | ERP 上传新素材 |
| GET /api/assets | H5 获取已发布素材 |
| GET /api/assets/:id/download | H5 下载原文件 |

Videos 的 prefix 使用 `Videos/`。界面会自动接续 nextCursor 处理所有页。管理接口沿用 ERP 登录校验，H5 接口使用素材库账号登录。没有配置对应 OSS 时接口返回明确的配置提示；OSS 拒绝访问时返回存储权限提示，不会把失败显示成导入成功。
