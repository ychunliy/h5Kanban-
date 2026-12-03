# 测试站视频预览更新

截图里的六个 GR-MT11 视频已经导入，但记录没有单独的封面文件。旧页面在封面为空时显示灰色播放图标；本次增加经过登录与发布状态校验的视频封面接口，由 OSS 截取第一帧，列表只加载缩略图。

实际检查还发现：OSS 原地址接收 Range 请求后返回 206，但当前测试站相同请求返回 200 整个视频。更新运行文件后，需同时确认宝塔反向代理转发 Range，避免视频等待整个原文件。

## 1. 上传更新包

将 `h5kanban-test-video-preview-update.zip` 上传到宝塔文件目录：

```text
/www/wwwroot/grxplore-assets-test
```

解压并覆盖同名文件。压缩包中 `dist/`、`dist-server/` 应直接出现在上述项目根目录，不能再套一层文件夹。

更新包包含构建后的页面、接口、对应源码及本文档。不包含实际 `.env.staging`、数据库、上传目录和依赖；不需要重新导入素材，不需要执行 SQL，不需要重新安装依赖。

## 2. 确认视频分段转发

宝塔 → 网站 → `h5kanban-test.geeksdom.com.cn` → 反向代理/配置文件，找到代理至 `http://127.0.0.1:3002` 的 `location` 段，在这个段内配置：

```nginx
proxy_set_header Range $http_range;
proxy_set_header If-Range $http_if_range;
proxy_force_ranges on;
proxy_buffering off;
gzip off;
```

如果同一段原来已有 `proxy_set_header Range "";` 或同名配置，修改原行，不要重复添加。其他 `Host`、证书、域名、代理端口等配置保留。保存后宝塔会检查配置并重载 Nginx。

完整的测试代理参考同目录 `nginx.staging.conf.example`，只用于对照，不要用它替换整个网站配置。

## 3. 重启并检查

宝塔 → Node 项目 → 重启 `grxplore-assets-test`。本地 H5 当前连接这个测试站的接口，服务更新后在本地页面按 `Ctrl+F5` 刷新即可。

进入 Videos → Lifestyle → GR-Pro → GR-MT11，检查六张视频封面；点击第一条并播放。浏览器开发者工具的 Network 中，`/api/assets/<id>/cover` 应返回 `200 image/jpeg`，带 Range 的 `/media/<filename>.mp4` 请求应返回 `206` 和 `Content-Range`。

封面接口沿用素材的登录、发布/下架权限，每次请求先检查权限；源 OSS 文件只读。封面暂存在服务内存中，限制并发和缓存大小，重启后按需重新生成。

## 已完成的验证

使用这六个真实 OSS 原文件，经过本地新版接口检查了 390px 手机宽度和 1440px 电脑宽度：六张封面均正常显示，列表未请求视频原文件；打开第一条视频后正常播放，并收到 206 分段响应。接口测试覆盖了未登录、下架后访问、读取正确来源桶、封面缓存、并发限制及 Range 转发。

上述真实素材验证运行在独立的本地临时数据库；测试站需要完成前面的上传、代理配置和重启步骤后才会使用新版接口。
