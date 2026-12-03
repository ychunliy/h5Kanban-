# 视频和封面无法加载补丁

适用：已经部署直连更新的 H5 测试站 `https://h5kanban-test.geeksdom.com.cn`。

## 原因

现场只读检查确认，站点接口已返回 302，但其 OSS 签名包含 `response-content-type`，OSS 返回 `400 InvalidRequest`，错误消息为 `Can not override response header on content-type`。这导致视频、封面、预览和下载一起失败。

移除不受支持的 GET 参数，保留现有签名鉴权、文件下载名、限时链接及 OSS 分段读取；文件类型取自上传元数据或图片处理结果。

阿里云说明：https://help.aliyun.com/zh/oss/user-guide/0017-00000902

## 宝塔操作

1. 文件 → `/www/wwwroot/grxplore-assets-test`。
2. 上传 `h5kanban-test-oss-get-fix.zip`，在当前目录解压，覆盖同名文件。解压后应直接存在 `dist-server/server/oss-storage.js`，不要增加文件夹层级。
3. 网站 → Node 项目 → `grxplore-assets-test` → 重启。原启动命令继续使用 `npm run start:staging`。
4. 手机关闭旧网页，重新打开测试站，测试视频封面、播放、拖动和下载。

本补丁仅更新 OSS 读取相关后端及检查工具，不需要修改数据库、密钥、域名或 Nginx，不需要重新安装依赖、构建或导入素材。

## 上传后检查

在宝塔终端执行：

```sh
cd /www/wwwroot/grxplore-assets-test
node --env-file=.env.staging scripts/check-media-delivery.mjs f8d07fcb-3d90-4fe2-80d0-ee69ac868f41
```

视频首尾及下载预期为 `entryStatus:302`、`finalStatus:206`、`passed:true`；封面预期为 `entryStatus:302`、`finalStatus:200`、`passed:true`。若出现 `UnsupportedResponseContentType`，表示旧代码仍在运行，核对解压位置和 Node 项目重启状态。工具不打印签名链接或密钥，也不修改数据。

## 已完成的验证

- 服务器 TypeScript 编译通过；19 项自动测试通过，1 项需要独立 MySQL 测试实例的测试跳过。
- 两条截图相关的真实 OSS 视频在本机 Chrome 390px 页面可播放和拖动，文件分段返回 206；两条视频的 OSS 封面返回 200 和 image/jpeg；图片预览返回 200 和 image/webp。
- 真实服务器签名链接的最终结果需要上传和重启后复验；尚未完成真实 iPhone 验收。
