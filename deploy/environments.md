# 正式环境与测试环境

| 用途 | 实际配置 | 生成命令 | 启动命令 |
| --- | --- | --- | --- |
| 本地开发 | `.env` | `npm run setup` | `npm run dev` |
| 本地测试 | `.env.test` | `npm run setup:test` | `npm run start:test` |
| 服务器测试站 | `.env.staging` | `npm run setup:staging` | `npm run start:staging` |
| 正式上线 | `.env.production` | `npm run setup:production` | `npm run start:production` |

`.env.*.example` 是模板。setup 生成该环境的独立管理员密码、会话密钥、密码加密密钥和 ERP 服务密钥，不覆盖已有文件。环境配置文件缺失时指定环境的启动命令会报错，不会自动使用本地开发配置。服务器或进程管理器中显式设置的环境变量优先于文件。

本地测试使用 `127.0.0.1:3002`，SQLite 数据库为 `data/assets-test.sqlite`，上传目录为 `uploads-test/`，无需配置 MySQL 或 OSS 即可运行。先执行 `npm run build`，再执行 `npm run start:test`，浏览器打开 `http://127.0.0.1:3002`。需要测试 MySQL 时，将 `.env.test` 的 `DB_CLIENT` 改为 `mysql`，创建独立的 `grxplore_assets_test` 数据库及账号，再填写其密码。测试 OSS 时同样使用独立测试桶与凭据。需要测试 ERP 桥接时，测试 ERP 的 `MEDIA_SERVICE_URL` 指向 `http://127.0.0.1:3002`，`MEDIA_SERVICE_KEY` 使用 `.env.test` 中的 `ERP_SERVICE_KEY`。

当前正式环境模板使用已创建的 `grxplore_assets` 数据库和 `grx-media-lib` OSS 桶。在服务器运行 `npm run setup:production` 后，编辑服务器 `.env.production`，填写以下内容：

1. `PUBLIC_ORIGIN`：已设置为 `https://h5kanban.geeksdom.com.cn`。在阿里云 `geeksdom.com.cn` 的解析设置中添加主机记录 `h5kanban`，A 记录指向部署服务器公网 IP，并在宝塔绑定此域名、配置 HTTPS 证书。保留现有 ERP 的 `www` 解析记录。
2. `MYSQL_PASSWORD`：宝塔中 `grxplore_assets` 账号的密码。
3. `OSS_ACCESS_KEY_ID`、`OSS_ACCESS_KEY_SECRET`：此桶专用的 RAM 凭据。

不要把 `.env.production` 中的密码和密钥发到聊天或提交到源码仓库。若线上已有账号与素材，升级时沿用原服务的 `PASSWORD_ENCRYPTION_KEY`、`SESSION_SECRET`、`ERP_SERVICE_KEY` 以及管理员密码，避免已有账号密码无法解密或 ERP 桥接失效。

宝塔 Node 项目的启动命令选择 `npm run start:production`，运行目录为 `/www/wwwroot/grxplore-assets`，项目端口为 `3005`。服务器上的 3001 已由飞书签名服务使用。使用 PM2 时，`deploy/ecosystem.config.cjs` 已指定 `APP_ENV=production`，会读取 `.env.production`。正式环境运行 HTTPS，Node 端口只由本机反向代理访问。

上传包已含前端和后端构建文件：在服务器执行 `npm install --omit=dev` 即可安装运行依赖，无需在服务器重新构建。源码改动后则应在本地构建并更新上传包。每次解压升级都保留服务器现有 `.env.production`。

自动化接口检查仍使用 `npm test`，与 `npm run start:test` 的手动测试站用途不同。自动化检查自行建立临时测试数据。

服务器测试站使用 `.env.staging`，保留 HTTPS 和 `NODE_ENV=production`。具体操作见 [宝塔测试站部署](staging.md)。`.env.test` 继续用于本机 HTTP 测试。
