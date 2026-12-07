# H5 国际化正式发布

本包只更新已部署应用的 dist 页面，自动识别浏览器语言，支持中、英、法、意、德、西、日。不包含服务端、环境配置、密钥、数据库或上传文件，不需要安装依赖或重启服务。

1. 在宝塔文件中打开 `/www/wwwroot/grxplore-assets`，上传 `h5kanban-production-i18n-update.zip`，不要直接覆盖解压。
2. 在宝塔终端整段执行：

```bash
cd /www/wwwroot/grxplore-assets && (
  set -e
  RELEASE_DIR=$(mktemp -d /tmp/h5-i18n.XXXXXX)
  unzip -q h5kanban-production-i18n-update.zip -d "$RELEASE_DIR"
  NODE_BIN=$(command -v node || true)
  if [ -z "$NODE_BIN" ]; then
    NODE_BIN=$(find /www/server/nvm/versions/node -path '*/bin/node' -type f | sort -V | tail -n 1)
  fi
  if [ -z "$NODE_BIN" ]; then echo '未找到 Node.js，请保留此提示'; exit 1; fi
  "$NODE_BIN" "$RELEASE_DIR/release-frontend.cjs"
)
```

看到 `RELEASE_OK` 后强制刷新正式 H5。用浏览器首选语言验证页面自动识别，没有语言选择菜单。

脚本先校验包内文件 SHA256，将原 dist 备份到 `deploy-backups/frontend-i18n-时间-标识/dist`，先写资源文件，最后切换入口，保留旧资源以兼容已打开的页面。发布出错时尝试恢复旧页面。最新备份记录在 `deploy-backups/frontend-i18n-latest.json`。

如需恢复本次更新前的页面，在相同项目目录重新解压同一个包，执行同一脚本并增加 `--rollback` 参数；看到 `ROLLBACK_OK` 后刷新。

本地重新构建两项目后，在 H5 项目执行 `node scripts/package-i18n.mjs` 可重新生成两个发布包。
