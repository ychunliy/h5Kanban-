# 测试站读取 grx-media-lib 原素材

| 用途 | 位置 |
| --- | --- |
| 历史图片、视频来源 | `grx-media-lib/Images/`、`grx-media-lib/Videos/`，只读 |
| 新上传的测试文件 | `h5kanban-media-test/ERP/` |
| 素材登记、发布状态及账号 | 宝塔 MySQL `grxplore_assets_test` |
| 服务与目录 | `grxplore-assets-test`，`/www/wwwroot/grxplore-assets-test` |
| 配置文件 | 测试目录的 `.env.staging` |

媒体文件继续存放在 OSS；数据库保存桶名、文件 Key、大小、文件名及业务字段。测试发布只更新测试数据库。删除历史导入记录仅删除登记，原文件保留；测试上传的文件按现有删除逻辑清理测试桶对象。

## 1. 更新测试服务

将 `h5kanban-test-oss-source-update.zip` 上传到 `/www/wwwroot/grxplore-assets-test` 并解压覆盖同名代码文件。压缩包内目录必须直接落在测试项目根目录，解压后检查 `dist-server/server/oss-storage.js`。更新包不包含 `.env.staging`、依赖、数据库或上传目录，保留现有配置与密钥。此更新不增加依赖，无需重新安装。服务配置完成后再重启。

包内的 `server/` 为对应源码，`dist-server/` 为已构建的运行代码。本地 ERP 已增加导入来源桶的显示，重启/刷新本地 ERP 前端后可见；本次服务器更新无需部署 ERP。

## 2. 增加原桶只读权限

阿里云 RAM → 权限管理 → 权限策略 → `H5KanbanMediaAccess` → 修改策略，使用同目录 `oss-import-staging.ram-policy.json` 的内容，新版本保存并设为默认。确认该策略已授予 `h5kanban-media` 用户。

该策略保留测试桶原有访问规则，并为原桶两个目录添加列举和读取权限。不要将原桶授权改为全桶写入。RAM 的其他附加策略同样可能授予权限，此 JSON 只描述当前这条策略。

## 3. 配置独立导入来源

在服务器测试目录 `.env.staging` 保留当前数据库、密码与密钥，原上传配置保持：

```dotenv
MEDIA_STORAGE=oss
OSS_BUCKET=h5kanban-media-test
OSS_REGION=oss-cn-guangzhou
OSS_ENDPOINT=https://oss-cn-guangzhou.aliyuncs.com
OSS_CNAME=false
```

新增以下四行；若已存在，修改原行，避免重复定义：

```dotenv
OSS_IMPORT_BUCKET=grx-media-lib
OSS_IMPORT_REGION=oss-cn-guangzhou
OSS_IMPORT_ENDPOINT=https://oss-cn-guangzhou.aliyuncs.com
OSS_IMPORT_CNAME=false
```

默认复用现有 `OSS_ACCESS_KEY_ID` 和 `OSS_ACCESS_KEY_SECRET`，无需再次复制密钥。确认该 RAM 用户具有第2步的原桶读取权限。如果使用另一个只读账号，可同时配置 `OSS_IMPORT_ACCESS_KEY_ID` 和 `OSS_IMPORT_ACCESS_KEY_SECRET`；只填写一项会拒绝启动。

导入来源使用自己的 Endpoint/CNAME，不继承上传桶可能绑定的自定义域名。如果原桶的默认公网地址受限，应给 `OSS_IMPORT_ENDPOINT` 填原桶绑定的 HTTPS 域名并设置 `OSS_IMPORT_CNAME=true`；服务器与桶同在广州时，也可使用该地域 OSS 内网地址。不要把 H5 页面域名填为 OSS Endpoint。

## 4. 重启并预览

宝塔 → Node 项目 → `grxplore-assets-test` → 重启。保持启动命令 `npm run start:staging` 和端口 `3002`。

本地 ERP → 素材管理 → 导入 OSS 素材。先看预览中「导入来源」是否为 `grx-media-lib`，再核对扫描数量、文件路径。预览不会写数据库；仍显示测试桶说明新代码或新配置未生效。

出现拒绝访问时检查 RAM 用户、默认策略版本、原桶名称和地域；不要把上传目标 `OSS_BUCKET` 改成原桶来绕过问题。健康接口只检查服务运行，不代表 OSS 权限已通过。

## 5. 导入和展示

点击「导入素材」，将两个目录中支持的图片、视频逐页登记到测试库，初始为已下架，重复导入自动跳过已登记文件。无需将 2.11GB 的桶内容下载到服务器或电脑；桶总容量也不等于这两个目录内可导入文件的总容量。

导入后在列表点击「发布」或「全部发布」，分类允许为空；点击「编辑」可回显并补充 Type、Series、Model 等字段。在测试 H5 登录并刷新，通过 All assets 查看全部已发布素材，检查图片预览、视频播放和下载。原文件名不能可靠还原全部业务字段，可稍后在 ERP 整理。

如果之前已导入样例，它们会继续保留，切换导入来源不会自动删除任何登记。以后仍可在 ERP 上传新测试文件，文件存入测试桶，发布后同样出现在测试 H5。
