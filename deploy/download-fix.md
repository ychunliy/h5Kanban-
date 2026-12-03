# 下载按钮与 OSS 读取合并更新

用于测试站 `https://h5kanban-test.geeksdom.com.cn`，更新日期 2026-12-03。

## 修改

- Download original 按钮取消新窗口目标，在当前页面用浏览器原生下载，不再先读取整个文件到页面内存。
- 保留短时间重复点击保护和“下载请求已提交”提示。文件名链接和 ORIGINAL LINK 继续作为原文件预览入口。
- 包含 OSS GET 参数修正：移除 OSS 不支持的 response-content-type，解决视频、封面、图片预览和下载的 400 InvalidRequest。

## 宝塔操作

1. 文件 → `/www/wwwroot/grxplore-assets-test`。
2. 上传 `h5kanban-test-download-fix.zip`，解压到当前目录，覆盖同名文件。根目录应直接存在 `dist/index.html`、`dist-server/server/oss-storage.js`，不要多套文件夹。
3. 网站 → Node 项目 → 重启 `grxplore-assets-test`，启动方式继续使用 `npm run start:staging`。
4. 关闭手机旧网页，重新打开测试站，检查视频和封面，再点击 Download original 查看浏览器下载列表。

不需要修改数据库、密钥、域名、Nginx 或重新安装依赖。本包已经包含前一次 OSS 小补丁，只上传本包即可。

## 验证

前后端类型检查及 Vite 构建通过。在独立本地数据库运行编译后的页面，以 390px 和 1440px 浏览器窗口验证本地文件下载和模拟 OSS 跨域 302 附件下载：均触发下载，保留当前页面和详情框，不新开标签页，文件字节和中文文件名正确。没有真实 iPhone，手机浏览器具体保存入口仍需实机验证。

线上只读检查在打包时仍发现旧版接口携带 response-content-type，返回 400；需要上传本包并重启 Node 后复验。可在宝塔终端执行：

```sh
cd /www/wwwroot/grxplore-assets-test
node --env-file=.env.staging scripts/check-media-delivery.mjs
```
