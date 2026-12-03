# PC / H5 批量下载与自动语言识别更新

测试站：`https://h5kanban-test.geeksdom.com.cn`。更新日期：2026-12-03。

## 页面操作

- 点击卡片左上角圆框选择素材；点击图片或文件名仍然打开详情。
- 支持全选本页、取消本页全选、跨页选择和清空选择。跨页选择在当前页面会话中保留，刷新页面会清空。
- 底部显示已选数量。点击“下载所选”准备原文件，出现“下载 ZIP”后再点击一次，由浏览器保存一个 ZIP。
- 每批最多 50 个文件，总大小不超过 2 GB。中文文件名保留，重名文件自动加序号。
- ZIP 由服务端逐个读取原文件并传输；传输期间请保留页面，在浏览器下载列表确认保存结果。iPhone 可在 Safari 下载列表打开 ZIP，再通过“文件”解压。
- 下载准备链接有效期 10 分钟，传输最多允许 30 分钟；过期或中断后可重新准备。Node 重启会清除准备中的下载任务。
- 登录、注册及素材页面自动跟随浏览器的首选语言，不再显示手动语言切换框。中文（含简体、繁体及地区变体）显示简体中文，其他语言暂时显示英文。
- 浏览器语言发生变化或重新打开页面时会重新识别。此前保存的手动语言选择不再影响页面；识别依据是浏览器语言设置，不是 IP 或所在地。
- 翻译覆盖 H5 / PC 的登录注册、列表、详情、字段名称和下载提示。素材名称、业务标签和 ERP 中录入的内容保留原始数据。

## 宝塔更新步骤

1. 宝塔 → 文件 → `/www/wwwroot/grxplore-assets-test`。先备份现有 `dist`、`dist-server`、`package.json` 和 `pnpm-lock.yaml`。
2. 上传 `h5kanban-test-auto-language-update.zip`，解压到当前目录，覆盖同名文件。根目录应直接看到 `dist/index.html`、`dist-server/server/batch-downloads.js` 和 `package.json`。
3. 在此项目目录打开终端，安装新增的运行依赖：

   ```sh
   cd /www/wwwroot/grxplore-assets-test
   npm install --omit=dev
   ```

   若此服务器一直使用 pnpm，则继续使用 `pnpm install --prod --frozen-lockfile`，两种方式选择一种。

4. 宝塔 → 网站 → Node 项目 → 重启 `grxplore-assets-test`。启动命令继续使用 `npm run start:staging`。
5. 重新打开测试站并登录，先选择两个小文件验证：点击“下载所选”→“下载 ZIP”，确认解压后的文件数量和原文件一致。
6. 再验证翻页后已选数量保留。浏览器首选语言为中文时显示中文，首选语言为英文时显示英文，登录和素材页面都不再显示切换框。

这次同时更新前端和后端，并新增 `archiver` 运行依赖；请完成第 3 步后再重启。数据库、域名和 `.env.staging` 无需修改。更新包不包含环境配置、密钥、数据库和用户上传目录。

沿用现有 Nginx 反向代理配置：`proxy_buffering off`、`proxy_read_timeout 600s`、`proxy_send_timeout 600s`。接口也会返回 `X-Accel-Buffering: no`，让 ZIP 持续传输。

## 显示“接口不存在”时

本地开发页面通过 `.env.development.local` 中的 `MEDIA_API_URL` 连接测试站后端。只更新电脑里的前端，测试站仍会运行旧接口。

- 单个下载准备接口：`GET /api/assets/:id/download-link`。
- 批量下载准备接口：`POST /api/assets/batch-downloads`。
- 两者均返回 404、`{"message":"接口不存在"}`，表示请求到达的服务没有对应路由。应完成上面的覆盖、安装依赖和重启步骤。
- 解压后确认 `/www/wwwroot/grxplore-assets-test/dist-server/server/batch-downloads.js` 存在；`dist-server/server/app.js` 中可搜索到 `download-link` 和 `mountBatchDownloads`。只更新 `dist` 不会更新接口。
- 确认宝塔 Node 项目的运行目录是 `/www/wwwroot/grxplore-assets-test`，启动命令是 `npm run start:staging`，重启的是此测试项目。
- 页面会将旧后端的“接口不存在”显示为“此功能暂不可用，请联系管理员更新服务后重试”。这只是更清楚的提示，后端仍需实际更新。

## 开发与验证

- Vue、服务端 TypeScript 检查及 Vite 构建通过。
- 接口测试 27 项通过、1 项 MySQL 专项跳过（本次使用隔离 SQLite 测试库）。批量测试覆盖原文件字节、ZIP 结构、中文和重名文件、权限、发布状态变化、源文件中断、截断文件、取消下载和同时下载限制。
- 编译后的页面在 Chrome 390px / 1440px 验证多选、全选、清空、跨页选择、单文件及批量附件下载、页面保留、浏览器语言自动识别及旧后端提示；320px 宽度检查无横向溢出。
- 对测试站只读核对了下载接口，未修改服务器文件或数据。iPhone Safari 与安卓设备仍需上传后实机确认，桌面 Chrome 的手机尺寸检查不等同于实机验证。

语言文本集中在 `src/i18n/messages.ts`；语言识别、变化监听和接口错误翻译在 `src/i18n/index.ts`。后续增加语言时，在消息文件增加字典，并在 `index.ts` 注册语言及识别规则即可。
