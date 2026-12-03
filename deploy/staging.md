# 宝塔测试站部署

先在测试站验收 ERP 上传、H5 登录和素材展示，验收后再发布正式站。测试部署使用 dev 分支。

| 项目 | 测试配置 |
| --- | --- |
| H5 / PC 域名 | `h5kanban-test.geeksdom.com.cn` |
| H5 服务目录 | `/www/wwwroot/grxplore-assets-test` |
| H5 服务端口 | `3002`，只监听本机 |
| H5 数据库及账号 | `grxplore_assets_test` |
| H5 配置文件 | `.env.staging` |
| H5 上传目录 | `uploads-staging/`，位于测试服务目录 |
| 测试 ERP 域名 | `erp-test.geeksdom.com.cn` |
| 测试 ERP 目录 | `/www/wwwroot/huiyi-console-test` |
| 测试 ERP 端口 | `3003` |
| 测试 ERP 数据库及账号 | `console_backend_test` |

在阿里云 `geeksdom.com.cn` 的解析设置中，分别添加主机记录 `h5kanban-test` 和 `erp-test` 的 A 记录，记录值均填写宝塔服务器公网 IP。保留现有 ERP 的 `www` 解析记录。正式 H5 使用 `h5kanban.geeksdom.com.cn`，验收通过后再配置正式站。也可使用同一台服务器，测试服务单独运行；需保证服务器内存和磁盘足够。

## 1. 建测试目录和数据库

在宝塔文件管理中新建 `/www/wwwroot/grxplore-assets-test`，把 `grxplore-assets-test-deploy.zip` 上传并解压到此目录。不要覆盖正式目录。

在宝塔数据库中新建 `grxplore_assets_test`，创建同名专用账号和独立密码，字符集选择 utf8mb4。账号只授予此测试库权限。

## 2. 初始化 H5 测试配置

在宝塔终端运行：

```bash
cd /www/wwwroot/grxplore-assets-test
export PATH=/www/server/nodejs/v24.23.0/bin:$PATH
npm install --omit=dev
npm run setup:staging
```

编辑测试目录内的 `.env.staging`，填写测试数据库的 `MYSQL_PASSWORD`。其他数据库名、用户名、端口、域名已经提供默认测试值。此命令生成独立管理员密码和密钥，不复制正式环境密钥。如果文件由 root 创建、项目以 www 用户运行，将该配置的所有者设为项目运行用户并保留仅所有者可读写权限。

初次测试使用 `MEDIA_STORAGE=local`，上传文件只进入测试目录。使用 OSS 时，新上传文件通过 `OSS_BUCKET=h5kanban-media-test` 存入独立测试桶。需要验收原有素材时，另设只读导入来源 `OSS_IMPORT_BUCKET=grx-media-lib`，扫描原桶 `Images/`、`Videos/` 并登记到测试数据库；原件留在原桶。完整配置与 RAM 策略见 [读取原桶测试](oss-import-staging.md)。测试启动检查仍禁止把上传目标 `OSS_BUCKET` 设为 `grx-media-lib`。

## 3. 启动 H5 测试服务

宝塔新增 Node 项目，运行目录选择 `/www/wwwroot/grxplore-assets-test`，Node 选择 24，启动命令 `npm run start:staging`，端口 `3002`，项目名 `grxplore-assets-test`。

如果使用 PM2，则在测试目录运行 `pm2 start deploy/ecosystem.staging.config.cjs`。两种启动方式选一种，不要重复启动。

在服务器终端运行 `curl http://127.0.0.1:3002/api/health`，应返回 `{"ok":true}`。

## 4. 配域名和 HTTPS

宝塔 Node 项目在「域名管理」添加 `h5kanban-test.geeksdom.com.cn`，开启「外网映射」。DNS 解析生效后，在这个测试项目的「SSL」中申请并部署 HTTPS 证书。Node 端口无需开放到公网。若手动配置 Nginx，可在此测试网站的 HTTPS 配置块中使用 `deploy/nginx.staging.conf.example`，将请求转发到本机 3002。

访问 `https://h5kanban-test.geeksdom.com.cn` 检查 H5 / PC 页面。独立管理页在 `/admin`，用 `.env.staging` 中的管理员账号登录；H5 访问用户需另外注册或在测试后台创建。

已按旧测试域名部署的服务器还需修改现有 `.env.staging` 中的两项：

```dotenv
PUBLIC_ORIGIN=https://h5kanban-test.geeksdom.com.cn
ERP_ORIGIN=https://erp-test.geeksdom.com.cn
```

保留文件中的数据库密码、管理员密码和密钥。`setup:staging` 会保留已有配置，不会自动替换域名。保存后在宝塔重启 `grxplore-assets-test`，在域名管理中添加新域名并移除旧的测试域名，再为新域名申请证书。项目目录、数据库名和服务端口保持现有测试值。

## 5. 接入测试 ERP

ERP 也应从 dev 分支部署到独立目录、使用测试域名和独立数据库。测试 ERP 中 `MEDIA_SERVICE_URL=http://127.0.0.1:3002`，`MEDIA_SERVICE_KEY` 使用 H5 测试 `.env.staging` 中的 `ERP_SERVICE_KEY`。

将 ERP 所需表结构导入 `console_backend_test`，创建测试管理员和样例数据。已有账号验收需要复制时，仅向测试库导入必要的数据；不要将正式数据库账号或密码写入测试配置。ERP 项目的 `deploy/staging.md`、`backend/.env.staging.example`、`backend/ecosystem.staging.config.js` 已提供对应配置。

## 6. 验收和正式发布

在测试 ERP 创建 H5 用户，上传并发布测试图片或视频，检查 H5 / PC 登录、筛选、多选字段、下载及下架后隐藏行为。测试 OSS 时再验收 Images / Videos 导入、无分类直接发布和全部发布。

验收后将通过的 dev 提交合并到 master，构建正式部署包，再更新正式目录。正式环境沿用原数据库和密钥，不把测试数据库、测试上传目录或 `.env.staging` 覆盖到正式站。分别备份、重启相应环境。
