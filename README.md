# GRXPLORE 素材库

H5 与现有 ERP 一起正式上线、保留已整理素材的完整操作见 [正式部署步骤](deploy/production.md)。

Vue 3 + TypeScript + Vite 展示站，Express + TypeScript 素材服务，以及现有 ERP 的素材与 H5 账号管理扩展。PC、平板、手机共用页面，通过媒体查询适配。

正式配置使用 `.env.production`，服务器测试站使用 `.env.staging`，本地测试使用 `.env.test`，原有 `.env` 继续用于本地开发。分别运行 `npm run setup:production`、`npm run setup:staging`、`npm run setup:test` 生成独立配置，再使用对应的 `start:production`、`start:staging`、`start:test` 启动。具体填写项与宝塔操作见 [环境配置说明](deploy/environments.md) 和 [测试站部署](deploy/staging.md)。

代码使用 Prettier 统一格式，执行 `npm run format` 整理源码，`npm run format:check` 检查格式。VS Code 安装项目推荐的 Prettier 扩展后会在保存时格式化；生成的构建文件、环境配置、上传文件和数据库不参与格式化。

展示端按最初参考图采用简洁白灰布局：Social Media Assets 标题、搜索与面包屑，首页 Videos / Images 两个入口，逐级选择 Type → Series → Model → 素材列表；详情为居中可滚动弹窗，展示预览、素材字段、原链接和下载。手机端适配两列卡片与弹窗宽高，取消之前的宣传横幅与绿色展示站装饰。登录与自主注册功能保留。H5 账号密码要求为至少6位，支持数字或其他字符，ERP 创建及重置密码与注册规则一致。

## 本地运行

需要 Node.js **22.13+（建议 24 LTS）**。项目使用 Node 内置 SQLite 作为本地数据库，生产使用宝塔 MySQL 5.7 / 8。多选查询使用 MySQL 5.7 已提供的 JSON 函数，无需升级现有 ERP 的 MySQL 服务；部署后仍需验证服务器实际版本与连接权限。

```sh
npm install
npm run setup
npm run dev
```

也可使用 pnpm；已提供 pnpm-lock.yaml。首次 setup 创建 `.env` 和随机管理员密码，账号保存在配置文件中。已有 `.env` 不会被覆盖。访问 `http://localhost:5173`，素材管理在 `/admin`，账号管理在 `/admin/h5-accounts`。登录和注册页面为简约白底，表单只有登录名、密码与操作按钮；不显示宣传区、页眉页脚、姓名或确认密码。品牌图片使用用户指定的 Shopify 图片，随项目保存在 `public/brand/grxplore-logo.png`：PC 端位于左上方，手机端位于表单上方居中。用户可以在 `/login` 点击「注册账号」，进入 `/register` 自定义登录名和密码，注册成功自动登录；也支持使用管理员创建的 H5 账号登录。

手机首页（小于768像素）按参考图将 Videos、Images 入口上下排列，搜索框和刷新按钮在同一行，数量来自素材接口；PC 端保留并排入口。分类和素材结果继续通过媒体查询适配。

开发环境默认：H5 / PC 使用 `http://127.0.0.1:5173`，素材 API 为 3001，ERP 前端使用 `http://127.0.0.1:5174`，ERP 后端为 3000。端口已占用时前端会明确报错，不会自动切到其他端口。开发模式允许配置端口上的 localhost、127.0.0.1 和 IPv6 回环地址；生产仍按显式域名校验。真机预览的局域网地址需加入 `PUBLIC_ORIGINS`，并调整监听地址与防火墙。

`SEED_DEMO=true` 仅在空素材表中创建12条明确标注 DEMO 的记录，演示封面为项目生成的 SVG 插画，视频演示不包含真实视频。生产建议 `SEED_DEMO=false`。演示数据不会自动转换为真实素材，请删除后上传真实文件。

本地 H5 要查看测试 ERP 中的账号和素材时，在 `.env.development.local` 设置 `MEDIA_API_URL=https://h5kanban-test.geeksdom.com.cn`，然后重启 `npm run dev`。本地前端通过 Vite 代理连接测试接口，登录、注册、素材预览与下载使用同一套测试数据；无需复制账号到本地数据库。移除该项可切回本地素材服务。此配置只用于电脑上的开发代理，不写入构建产物，也不影响正式站配置。

## 已有 ERP 接入

目标源码：`C:/Users/Administrator/Desktop/huiyi-console-tpl`。已提供并应用以下扩展：

本地首次联调：先运行 `node scripts/apply-erp.mjs "C:/Users/Administrator/Desktop/huiyi-console-tpl"`，再运行 `node scripts/setup-local.mjs "C:/Users/Administrator/Desktop/huiyi-console-tpl"`。后者将连接地址和已有素材服务密钥写入 ERP 本地配置，前端通过同源代理访问本地 ERP 后端。随后重启 ERP 后端、ERP 前端和素材项目。ERP 后端会在加载控制器前读取 `backend/.env`，PM2 已设置的环境变量保留优先级。线上 ERP 仍需要单独部署后端路由和配置，修改本地前端不会为线上服务添加接口。

- 侧栏「素材管理」：`/materials`。
- 侧栏「H5登录信息」：`/h5-login-info`。
- 管理接口桥接：`/api/media-admin/*`，使用现有 ERP JWT，限 `super_admin` 和 `admin`。
- 素材表按参考图依次展示 Product（素材名称）、Source Type、Type、Series、Model、SKU、Video / 图片链接、Platform、操作人、Theme、Source、Aspect ratio、Vehicle Brand、Vehicle Brand Model、Commercial Use Status、License Term 和 Status。Status 沿用现有发布状态，Approved 对应已发布。
- Series 固定为 `GR-Pro / GR-Ultra / GR-Air / Accessory / Phone Case / Car Mount` 六个值，支持多选，不再请求 ERP 系列接口或添加自定义系列。旧数据中已有的非预设系列继续回显、可移除。Type、Model、Source Type、Theme、Source、Aspect ratio、Vehicle Brand、Commercial Use Status 支持搜索、自定义和多选。Model 分页读取 `/api/products`，保留 ERP 原有部门数据范围。Product、SKU、Platform、Vehicle Brand Model、License Term 使用普通输入框。
- Source Type 预置 `OFF / CTR / CTR-EDIT / CTR-MIX / BRAND-MIX / RAW / ADS`；Source 预置 `MIXED / RAW / OFF`。Theme 预置 `PRODUCT / FEATURE / RIDING / EXHBITION / MIXED / CLOSE-UP SHOT / INSTALLATION / EXHIBITION / REVIEW / QUICK_RELEASE / BRAND / LIFESTYLE / DAMPING / UNSORTED`，保留截图中两种展会拼写、合并重复项。Aspect ratio 预置 `9:16 / 16:9`，Vehicle Brand 预置 `BMW / KTM`，Commercial Use Status 预置 `Permitted / Social Media Only`。
- 移除 Creator 输入框；上传、编辑或更新发布状态后，ERP 后端从已验证的登录账号自动记录 `operatorName`，列表显示最近一次操作人。独立管理端记录管理员账号。H5 详情不显示操作人。历史记录尚无操作人时显示 `—`，下次保存自动补齐。
- 分类及其他元数据均为选填，素材名称和上传文件必填。接口使用 `sourceTypeTags / themeTags / sourceTags / aspectRatioTags / vehicleBrandTags / commercialUseStatusTags` 数组及 `vehicleBrandModel / licenseTerm` 字符串；保留旧标量字段为首个选项，兼容原数据和旧客户端。服务启动时自动补齐 SQLite / MySQL 字段；PATCH 未传的字段保持原值，空数组清空所选标签。
- `/api/admin/metadata-options`（ERP 桥接 `/api/media-admin/metadata-options`）提供预设值和真实素材中的选项，包括已下架素材；Series 始终只返回六个预设值。已发布素材在 PC / H5 可按任一所选分类找到，同一分类内只计一次；分类页面的 All assets 入口包含尚未分类的已发布素材。
- 发布状态只显示「已发布」「已下架」，兼容已有数据库的 `published` / `draft` 值。列表发布、下架按钮直接更新状态；编辑按钮回显资料表单。「全部发布」调用 `POST /api/admin/assets/publish-all`，发布所有分页的已下架素材，保留元数据，更新本次操作人和时间；重复执行返回本次发布数 0。
- H5 / PC 详情按上述顺序展示元数据（省略操作人），始终显示 ORIGINAL LINK 下载区域。真实素材通过带登录校验的接口下载原文件，读取文件成功并触发浏览器保存时显示绿色 `Downloaded: 文件名` 提示；请求失败显示错误，下载中按钮禁用。演示素材显示无原文件提示和禁用的下载按钮。小于768像素时，素材库、详情及登录注册字体在原尺寸上增加2px。
- 本项目 Vue 文件以及新增的 ERP 集成页面统一按 `<template>`、`<script setup lang="ts">`、`<style scoped>` 排列；无局部样式的组件保留前两段。

ERP 后端环境添加：

```dotenv
MEDIA_SERVICE_URL=http://127.0.0.1:3001
MEDIA_SERVICE_KEY=与素材服务ERP_SERVICE_KEY完全一致的随机长密钥
```

使用 PM2 时请把这两个变量添加进 ERP 的 `ecosystem.config.js` 对应 `env`，重启时更新环境。密钥只在服务端传递，不能放进任何 `VITE_*` 环境变量。ERP 代理会流式传输上传内容，避免自动重试造成重复文件。

上面的 3001 用于本地开发。当前服务器正式 H5 使用 3005，正式 ERP 的 `MEDIA_SERVICE_URL` 填 `http://127.0.0.1:3005`；3001 已由飞书签名服务使用。

账号数据保存在素材数据库 `h5_accounts` 表，通过 ERP 页面统一管理。**生产配置 MySQL 时可使用宝塔 ERP 所在的同一个 MySQL 服务，并单独创建素材库和专用数据库账号。**没有复制 H5 登录账号到 ERP 员工 `users` 表。独立库便于隔离表名与权限，ERP 页面通过后端桥接访问。需要使用现有 ERP 数据库时，设置同一数据库名即可，部署前确认无同名 `assets`、`h5_accounts` 表。

重复应用接入（仅在目标项目结构一致时）：

```sh
node scripts/apply-erp.mjs /path/to/huiyi-console-tpl
```

文件源在 `integration/erp/`；脚本保留已有页面内容，只增加路由、菜单和接口挂载。不会自动修改 ERP 数据库配置或部署到线上。

## 权限与登录

- 素材库必须使用独立 H5 账号登录。支持用户自助注册，注册后立即启用并自动登录，无需审批；也支持 ERP 管理员创建账号。两种账号共用 `h5_accounts` 表，在 ERP「H5登录信息」中统一管理，自助注册账号备注为「用户自主注册」。
- 注册接口只需 `username`、`password`，按 IP 每小时最多10次尝试，校验账号格式与密码长度；账号统一为小写，重复账号返回明确提示。旧调用若提供 `displayName`、`confirmPassword`，仍校验并兼容。自助注册只授予素材库浏览权限，无法通过注册参数设置管理员权限或账号状态。
- 密码至少6位，登录校验保留带随机盐的 scrypt 哈希。为支持 ERP「H5登录信息」中的「查看密码」，另以 AES-256-GCM 加密保存；管理员点击后通过独立 POST 接口读取，普通列表、注册、登录及会话接口均不返回密码、密文或哈希。关闭查看窗口或离开页面会清空页面中的密码。
- `PASSWORD_ENCRYPTION_KEY` 为至少32字符的服务端密钥，首次 setup 自动生成，需与数据库一起妥善备份，不能写入 `VITE_*` 配置。旧环境未配置时沿用 `SESSION_SECRET`；已有密文后不要随意切换密钥。此前只保存哈希的账号需用户成功登录一次，或由管理员重设密码，之后才能查看。
- H5 会话为 HttpOnly Cookie，8小时到期；生产开启 Secure。账号停用、删除或重置密码会撤销原会话。
- 管理员登录和 H5 登录分离，H5 账号不能调用管理接口。
- 已下架素材不会在展示接口返回，原文件访问同样检查状态。已被用户下载的文件无法远程撤回。
- 上传文件随机命名，检查魔数、大小和类型。支持 JPG、PNG、GIF、WebP、MP4、MOV、WebM；不接受上传 SVG / HTML。
- MOV 播放取决于浏览器和编码，推荐 H.264/AAC MP4；提供播放失败提示及下载。管理页面已取消视频封面上传项，旧素材已有封面仍可展示；暂不包含视频转码与自动截帧。
- 页面请求刷新后看到发布变更；无自动推送，也无需复制两份素材数据。

## 宝塔生产部署

1. 解析 `h5kanban.geeksdom.com.cn` 到部署服务器公网 IP；确认大陆服务器备案及接入要求。
2. 上传本项目源码至独立目录，安装 Node.js 24 LTS，运行 `npm install`、`npm run setup:production`。上传包已附带构建文件时可运行 `npm install --omit=dev`。
3. 宝塔 MySQL 创建独立数据库与账号（utf8mb4），修改 `.env.production`：

```dotenv
NODE_ENV=production
HOST=127.0.0.1
PORT=3005
PUBLIC_ORIGIN=https://h5kanban.geeksdom.com.cn
ERP_ORIGIN=https://www.geeksdom.com.cn
DB_CLIENT=mysql
MYSQL_HOST=127.0.0.1
MYSQL_PORT=3306
MYSQL_DATABASE=grxplore_assets
MYSQL_USER=grxplore_assets
MYSQL_PASSWORD=填写实际密码
SEED_DEMO=false
```

`ADMIN_PASSWORD` 至少12位、`SESSION_SECRET` 至少32位，setup 已生成；保留随机 `ERP_SERVICE_KEY`，在 ERP 后端配置对应的 `MEDIA_SERVICE_KEY`。先备份数据库与密码加密密钥。后端启动时会创建素材表和账号表，给已有 `assets` 表补齐多选分类字段、OSS 字段与去重索引，给 `h5_accounts` 幂等增加 `passwordEncrypted` 列。旧素材的单个类型、系列和型号继续可用，无需重填。用于首次启动或升级的数据库账号需具备 `CREATE`、`ALTER`、`INDEX` 权限。升级密码查看功能时需同时更新并重启素材服务和 ERP 后端桥接路由，再更新两个前端。

4. 源码部署先运行 `npm run build`；使用已构建的上传包可跳过构建。使用宝塔 Node 项目管理运行 `npm run start:production`，或在项目目录执行 `pm2 start deploy/ecosystem.config.cjs`。运行目录必须为项目根目录，让 `.env.production`、`public/`、`uploads/` 和打包文件正确定位。
5. 宝塔新增网站 `h5kanban.geeksdom.com.cn`，配置 HTTPS 自动续期证书，使用 `deploy/nginx.conf.example` 转发到本机3005。**不要把 uploads 或 public/demo 单独配置成不校验登录的静态站点。**端口3005与MySQL只允许本机访问。
6. ERP 所在 Nginx 也需提高 `client_max_body_size 210m` 和上传请求超时到600秒；默认小限制会在请求到达接口前拒绝大视频。ERP 前端重新构建发布，重启 ERP 后端使新增路由和密钥生效。
7. 登录 ERP，在「H5登录信息」创建访问账号，在「素材管理」上传并发布，用该账号登录素材站检查 PC 和手机。

## 接入广州 OSS 和导入历史素材

测试站也可以读取原桶 `grx-media-lib` 的 Images / Videos：新上传目标保持 `OSS_BUCKET=h5kanban-media-test`，另配 `OSS_IMPORT_BUCKET=grx-media-lib`。导入只将素材信息写入测试数据库，预览和下载按记录中的来源桶读取。导入窗口显示当前来源桶；删除导入记录保留原文件。完整配置及最小权限策略见 [测试站读取原桶](deploy/oss-import-staging.md)。未配置 `OSS_IMPORT_BUCKET` 时，沿用同一个桶完成导入和上传。

在素材服务的服务器 `.env.production` 加入以下配置，再重启素材服务。ERP 后端仍使用现有 `MEDIA_SERVICE_URL` 和 `MEDIA_SERVICE_KEY`。把新版 ERP 前端构建上线，并重启 ERP 后端，使「导入 OSS 素材」按钮和代理接口生效。

```dotenv
MEDIA_STORAGE=oss
OSS_BUCKET=grx-media-lib
OSS_REGION=oss-cn-guangzhou
OSS_ENDPOINT=https://oss-cn-guangzhou.aliyuncs.com
OSS_CNAME=false
OSS_ACCESS_KEY_ID=填写专用RAM凭据
OSS_ACCESS_KEY_SECRET=填写专用RAM凭据
```

- 在阿里云 RAM 给专用凭据授予此桶的 `oss:ListObjects`，可通过 `oss:Prefix` 限定为 `Images/`、`Videos/`。给这两个目录的对象授予 `oss:GetObject`，给 `ERP/*` 对象授予 `oss:PutObject`、`oss:GetObject`、`oss:DeleteObject`。密钥保存在素材服务环境变量中。素材服务按原有登录和发布状态读取对象，建议使用私有桶。
- 在同区域阿里云服务器上可使用 `https://oss-cn-guangzhou-internal.aliyuncs.com`。如果阿里云账号受默认公网 Endpoint 限制，把 `OSS_ENDPOINT` 改为此桶已绑定且具备 HTTPS 证书的 OSS 自定义域名，同时设置 `OSS_CNAME=true`。这是后台用的 OSS 地址，PC/H5 仍使用展示站域名。
- 在 ERP 打开「素材管理 → 导入 OSS 素材」。预览只扫描 `Images/` 和 `Videos/`，包括下级目录，跳过目录占位、空文件和不支持的扩展名。确认后点击「导入素材」。数据库保存 OSS 对象 Key 和文件信息，OSS 中的原件留在原目录。同一 Bucket 内的同一 Key 重复导入时跳过，保留已编辑的业务信息。
- 新导入素材初始为已下架，可在列表直接发布或点击「全部发布」，无需先填写分类。Type、Series、Model、SKU 等字段可通过编辑补充，操作人在保存或切换状态时自动记录。删除历史素材只删除数据库登记，重新扫描时可再次导入原文件。
- 以后在 ERP 上传时默认选中「发布」。保存成功后，文件位于 `ERP/Images/` 或 `ERP/Videos/`，PC / H5 刷新页面即可看到已发布记录。旧本地文件继续由 `uploads/` 提供，需和数据库一起备份。OSS 模式仍使用此目录临时接收和校验上传，需预留磁盘并保留写权限。

Images 和 Videos 是两个目录，导入会扫描其中全部支持的文件。无需在阿里云控制台逐个导出链接或把整个目录下载到电脑；服务端通过 OSS 列表接口分页读取，数据库保存 Bucket、Key、原文件名、文件大小、类型和业务字段。图片和视频本体仍保存在 OSS，H5 通过素材接口预览及下载。宝塔服务器的 MySQL 与 OSS 配置步骤见 [素材接入说明](deploy/oss-import.md)。

## 检查与接口

界面语言自动跟随浏览器语言偏好，支持中文、英语、法语、意大利语、德语、西班牙语和日语。依次匹配 `navigator.languages`；未匹配到支持的语言时使用英语。地区变体会归入对应语言（例如 `fr-CA` 使用法语），中文变体统一使用简体中文。没有语言选择菜单，也不读取旧的手动选择记录。页面重新打开、刷新及浏览器 `languagechange` 事件都会重新识别。业务内容（产品名、账号名、自定义分类等）保留原文。

两个项目统一使用 Vue I18n（Composition API），模板使用 `$t()`，脚本使用 `t()`（来自 `useI18n()` 或全局 `i18n.global`），共用同一个语言状态；没有自定义翻译函数。公共页面翻译位于 `src/i18n/messages.ts` 和 `src/i18n/translations.ts`。两个项目的管理界面共用 `scripts/ui-catalog.txt`；修改后运行 `node scripts/build-ui-catalog.cjs [ERP项目目录]`，生成 Vue I18n 的七种语言资源，并处理 `@`、花括号等文本中的特殊符号。新增文案使用命名参数（例如 `{p0}`），业务内容通过参数传入。默认 ERP 目录为同级 `huiyi-console-tpl`。在两个本地预览服务运行时，可执行 `node scripts/check-i18n.cjs`，通过模拟接口检查自动识别、刷新、浏览器语言变化、主要页面及手机布局，不写入业务数据。

```sh
npm run typecheck
npm test
npm run build
npm start
```

本次本地验证已完成：展示站 Vite 与 ERP 前端类型检查及构建；接口集成测试覆盖未登录拦截、角色隔离、草稿隐藏、发布与下载、停用和密码重置撤销会话，并验证新增多选字段、清空、部分更新和旧记录兼容。`node scripts/check-local-connection.cjs "C:/Users/Administrator/Desktop/huiyi-console-tpl"` 使用运行中的本地 ERP 后端、真实 JWT 和素材服务，验证 ERP 账号、自主注册、下拉预设、多选及自定义值、普通输入框、上传发布、编辑回显、媒体预览及手机 / PC 详情，不模拟接口响应；临时账号和素材在结束后清理。`scripts/check-download.cjs` 验证Vite 打包页面和开发页面的真实下载内容、中文文件名及绿色提示，并通过故障响应验证失败提示和防重复点击；通过 `MEDIA_WEB_URL` 指定待测页面地址。`scripts/check-material-options.cjs` 使用固定响应验证 ERP 产品分页和组件交互。截图保存在本地 `test-results/`，不纳入源码。OSS 历史导入仍需先配置真实存储。

本地独立预览也可以先构建，再设置 `PORT=3002`、`PUBLIC_ORIGIN=http://127.0.0.1:3002`，在项目根目录运行 `npm start`；访问 `http://127.0.0.1:3002`。这两个设置应使用当前终端的环境变量或写入本地 `.env`，不要直接使用另一端口的 origin。

| 接口 | 用途 |
| --- | --- |
| POST /api/viewer/login、/logout | H5 登录 / 退出 |
| POST /api/viewer/register | 自助注册并登录（username、password） |
| GET /api/viewer/session | 当前 H5 会话 |
| GET /api/catalog | 已发布素材的数量与分类 |
| GET /api/assets | 搜索、过滤、排序、分页 |
| GET /api/assets/:id | 详情 |
| GET /api/assets/:id/download | 下载原文件 |
| /api/admin/assets | 管理员列表、上传、更新、删除 |
| POST /api/admin/assets/publish-all | 将所有分页的已下架素材发布，返回本次发布数量 |
| GET /api/admin/metadata-options | 素材字段预设及已有真实素材选项（含已下架素材） |
| GET / POST /api/admin/oss-import | 按 `prefix` 和可选 `cursor` 预览 / 写入一页历史素材，初始已下架 |
| /api/admin/h5-accounts | 登录账号的增删改查 |
| POST /api/admin/h5-accounts/:id/password | 管理员按需查看密码（ERP 对应 /api/media-admin/h5-accounts/:id/password） |

管理请求写操作须带 `X-Requested-With: GRXMedia`，通过管理员 Cookie 或 ERP 服务桥接鉴权；H5 仅可读取已发布素材。展示接口支持 `q`、`kind`、`type`、`series`、`model`、`sort=name`、`page`、`pageSize`。

实际宝塔 MySQL、ERP 线上 JWT 与产品接口、域名解析、HTTPS及服务器容量需要在实际部署环境验证。项目不包含生产密码，也没有修改线上系统。
