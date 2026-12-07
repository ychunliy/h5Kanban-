# 邮箱注册、登录和密码找回更新

本包包含：注册邮箱验证、用户名或邮箱加密码登录、忘记密码、老账号登录后绑定邮箱，以及此前素材详情隐藏原链接、视频下载文件名的修改。

邮件发送尚需在正式服务器配置。邮箱注册依赖验证码，请先配置发信邮箱再重启上线。已有账号继续用原用户名和密码登录。

## 1. 上传更新包

将 `h5kanban-production-email-auth-update.zip` 上传到 `/www/wwwroot/grxplore-assets`。

## 2. 配置发信邮箱

宝塔文件管理器打开 `/www/wwwroot/grxplore-assets/.env.production`，在文件末尾补充以下配置；如果同名项已经存在，修改原来的项。不要覆盖整份配置。

```dotenv
SMTP_HOST=smtp.qq.com
SMTP_PORT=465
SMTP_SECURE=true
SMTP_USER=2636093622@qq.com
SMTP_PASSWORD=填写该QQ邮箱的SMTP授权码
SMTP_FROM=2636093622@qq.com
```

以上使用已选定的 QQ 发信邮箱，将 `SMTP_PASSWORD` 的中文替换为该邮箱的 SMTP 授权码。发信邮箱由网站统一配置，用户在页面填写自己的收件邮箱。本地 `.env` 与服务器 `.env.production` 分别配置，更新包不包含邮箱授权码。

## 3. 解压并重启

服务器终端完整复制：

```sh
cd /www/wwwroot/grxplore-assets &&
unzip -tq h5kanban-production-email-auth-update.zip &&
unzip -oq h5kanban-production-email-auth-update.zip
```

宝塔 Node 项目中重启 `grxplore-assets`。本包已包含邮件组件，无需另行安装依赖；原有其他依赖需保留。

启动时程序自动新增邮箱字段、唯一索引和验证码表，保留已有账号。`.env.production`、原密码密钥、素材文件和业务数据均不在更新包中。

## 4. 检查

```sh
curl -fsS http://127.0.0.1:3005/api/health
```

返回 `{"ok":true}` 后，浏览器刷新登录页：

1. 新账号：填写用户名、邮箱、密码，获取并输入邮箱验证码，注册。
2. 登录：用户名或邮箱均可使用，同一密码。
3. 忘记密码：填写用户名和已绑定邮箱、验证码及新密码；原登录会立即失效。
4. 老账号：先用原账号密码登录，点击顶部信封图标，输入当前密码并验证邮箱。

验证码 10 分钟有效，每封最多尝试 5 次、使用一次失效；同一邮箱发送间隔 60 秒，每小时最多 10 封，并有来源地址限流。

本地已检查中英文、375/390/768/1440 宽度下的页面和完整账号流程。自动化流程使用模拟邮件，用户已确认本地向 QQ 和 Gmail 的真实验证码邮件均可收到。正式服务器仍需完成一次真实收信验证。MySQL 实机专项测试需要单独测试数据库，当前未连接运行。
