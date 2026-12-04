# Nano Ledger

个人手机端账本：快速记支出/收入、两级分类、月度统计、流水搜索、CSV 导出、SQLite 单机部署。

## 技术形态

- 后端：Node.js 原生 HTTP + `node:sqlite`
- 前端：原生 HTML/CSS/JS，手机优先
- 数据库：SQLite（WAL 模式）
- 依赖：无 npm 第三方依赖

## 本地启动

要求 Node.js ≥ 22.5（推荐 Node 24/26）。

```bash
# 首次启动：设置初始密码并加载演示数据
LEDGER_PASSWORD='your-strong-password' LEDGER_DEMO=1 npm start

# 打开
http://127.0.0.1:8787
```

默认用户名：`nano`。

首次正常启动后，如果不想继续覆盖密码，请去掉 `LEDGER_PASSWORD`：

```bash
npm start
```

开发模式等价命令：

```bash
npm run dev
```

## Android 客户端

`android/` 是原生 WebView 容器，直接加载线上 Web 应用，页面和交互与浏览器一致。

```bash
cd android
./gradlew assembleDebug
./gradlew assembleRelease
```

构建、安装、服务器地址覆盖和发版检查见：[docs/ANDROID.md](docs/ANDROID.md)。

## 环境变量

| 变量 | 默认值 | 说明 |
|---|---|---|
| `PORT` | `8787` | HTTP 端口 |
| `HOST` | `0.0.0.0` | 监听地址 |
| `LEDGER_DB` | `data/ledger.db` | SQLite 文件路径 |
| `LEDGER_DATA_DIR` | `data/` | 默认数据目录 |
| `LEDGER_PASSWORD` | 空 | 启动时重置 `nano` 的密码，仅初始化/改密时使用 |
| `LEDGER_DEMO` | 空 | `1` 时在空库中加载演示流水 |
| `LEDGER_SESSION_DAYS` | `30` | 登录会话有效期 |
| `LEDGER_SECURE_COOKIE` | 空 | HTTPS 下设为 `1`，Cookie 加 `Secure` |

## 部署建议

### 1. 首次启动

```bash
cd nano-ledger
LEDGER_PASSWORD='your-strong-password' npm start
```

确认能登录后，用普通方式启动：

```bash
npm start
```

### 2. systemd 示例

```ini
[Unit]
Description=Nano Ledger
After=network.target

[Service]
WorkingDirectory=/opt/nano-ledger
Environment=PORT=8787
Environment=LEDGER_DB=/opt/nano-ledger/data/ledger.db
Environment=LEDGER_SECURE_COOKIE=1
ExecStart=/usr/bin/node server/app.mjs
Restart=always
RestartSec=3
User=nano

[Install]
WantedBy=multi-user.target
```

### 3. HTTPS

建议放在 Caddy / Nginx 后面。HTTPS 下设置：

```bash
LEDGER_SECURE_COOKIE=1
```

### 4. 备份

每天备份 SQLite 文件即可。推荐使用 SQLite 在线备份：

```bash
sqlite3 data/ledger.db ".backup 'backups/ledger-$(date +%F).db'"
```

建议保留 30 天。

## 部署文档

生产服务器部署、迭代发布、备份和排障流程见：[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)。

## 测试

```bash
npm run validate   # 设计一致性 + JS 语法
npm run test:api   # API 冒烟，临时数据库
npm run test:e2e   # 浏览器端到端，临时数据库 + 本机 Chrome
```

`test:e2e` 依赖本机 Python `playwright` 和 Chrome；没有安装时会跳过。

## 目录

```text
server/app.mjs       后端 API + 静态资源服务
public/              生产前端
db/migrations/       SQLite 表结构迁移
db/seed/             默认用户、预置分类、可选演示数据
docs/                PRD 配套设计与部署文档
prototype/           设计阶段可点击原型与自测
android/             Android WebView 客户端
scripts/             密码、设计校验、API/E2E 测试
```

## 安全说明

- 密码使用 Node 内置 `scrypt` 哈希保存。
- 登录使用 HttpOnly + SameSite Cookie，数据库只存 token SHA-256。
- 写接口要求 `x-requested-with: fetch`，用于基础 CSRF 防护。
- 所有业务查询按 `user_id` 隔离。
- 流水软删除；分类归档/迁移保护历史统计。
