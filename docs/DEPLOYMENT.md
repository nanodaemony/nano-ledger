# Nano Ledger 部署与迭代发布手册

本文记录当前生产部署方式和后续迭代流程。**不要在这份文档中写入任何密码、SSH 私钥、session token 或数据库内容。**

## 1. 当前部署信息

| 项目 | 值 |
|---|---|
| 服务器 | `8.137.39.155` |
| 本地 SSH 别名 | `nano-ledger` |
| SSH 用户 | `root` |
| 应用端口 | `8386` |
| 应用目录 | `/opt/nano-ledger` |
| 数据目录 | `/var/lib/nano-ledger` |
| SQLite 数据库 | `/var/lib/nano-ledger/ledger.db` |
| systemd 服务 | `nano-ledger.service` |
| 服务运行用户 | `nanoledger` |
| Node 可执行文件 | `/usr/local/bin/node` |
| Node 要求 | `>= 22.5`，当前服务器为 `v22.13.1` |

本机已配置 SSH 公钥登录，因此部署命令使用：

```bash
ssh nano-ledger
scp <file> nano-ledger:/tmp/
```

---

## 2. 首次部署做了什么

首次部署已经完成以下事项：

1. 代码解压到 `/opt/nano-ledger`
2. 创建系统用户 `nanoledger`
3. 创建数据目录 `/var/lib/nano-ledger`
4. 初始化 SQLite 数据库、默认用户和预置分类
5. 设置应用初始登录密码（密码不记录在本文件）
6. 创建 `/etc/systemd/system/nano-ledger.service`
7. 启用开机自启
8. 启动 `nano-ledger.service`

当前生产库是干净库：包含 105 个预置分类，不包含演示流水。

---

## 3. 服务管理

### 查看状态

```bash
ssh nano-ledger 'systemctl status nano-ledger --no-pager'
```

### 查看日志

```bash
ssh nano-ledger 'journalctl -u nano-ledger -f'
```

查看最近 100 行：

```bash
ssh nano-ledger 'journalctl -u nano-ledger -n 100 --no-pager'
```

### 重启

```bash
ssh nano-ledger 'systemctl restart nano-ledger'
```

### 停止 / 启动

```bash
ssh nano-ledger 'systemctl stop nano-ledger'
ssh nano-ledger 'systemctl start nano-ledger'
```

### 禁用 / 启用开机自启

```bash
ssh nano-ledger 'systemctl disable nano-ledger'
ssh nano-ledger 'systemctl enable nano-ledger'
```

---

## 4. 当前 systemd 配置

服务文件位置：

```text
/etc/systemd/system/nano-ledger.service
```

当前核心配置：

```ini
[Service]
Type=simple
User=nanoledger
Group=nanoledger
WorkingDirectory=/opt/nano-ledger
Environment=NODE_ENV=production
Environment=PORT=8386
Environment=HOST=0.0.0.0
Environment=LEDGER_DB=/var/lib/nano-ledger/ledger.db
ExecStart=/usr/local/bin/node server/app.mjs
Restart=always
RestartSec=3
```

修改服务文件后必须执行：

```bash
ssh nano-ledger 'systemctl daemon-reload && systemctl restart nano-ledger'
```

注意：**不要把 `LEDGER_PASSWORD` 写进 systemd 服务文件**，否则每次重启都会重置应用密码。

---

## 5. 后续迭代发布流程

以下流程假设你本地在项目根目录 `/Users/nano/Desktop/nano-ledger`。

### 5.1 本地验证

发布前先跑：

```bash
npm run validate
npm run test:api
npm run test:e2e
```

至少需要保证：

```text
validate 通过
API 测试通过
浏览器端到端测试通过
```

### 5.2 打包

```bash
tar --exclude='.DS_Store' \
    --exclude='data' \
    --exclude='node_modules' \
    -czf /tmp/nano-ledger.tar.gz \
    README.md package.json server public db docs scripts PRD.md prototype .gitignore
```

### 5.3 上传

```bash
scp /tmp/nano-ledger.tar.gz nano-ledger:/tmp/nano-ledger.tar.gz
```

### 5.4 备份线上数据库

发布前先在服务器上备份 SQLite：

```bash
ssh nano-ledger 'mkdir -p /var/lib/nano-ledger/backups && sqlite3 /var/lib/nano-ledger/ledger.db ".backup /var/lib/nano-ledger/backups/ledger-$(date +%F-%H%M%S).db"'
```

如果服务器没有 `sqlite3` CLI，可以改用普通文件备份，但建议先停服务：

```bash
ssh nano-ledger 'systemctl stop nano-ledger && mkdir -p /var/lib/nano-ledger/backups && cp /var/lib/nano-ledger/ledger.db /var/lib/nano-ledger/backups/ledger-$(date +%F-%H%M%S).db'
```

### 5.5 解压并重启

```bash
ssh nano-ledger 'set -e; \
  systemctl stop nano-ledger; \
  tar -xzf /tmp/nano-ledger.tar.gz -C /opt/nano-ledger; \
  chown -R nanoledger:nanoledger /opt/nano-ledger; \
  systemctl start nano-ledger; \
  sleep 2; \
  systemctl is-active nano-ledger; \
  curl -fsS http://127.0.0.1:8386/api/health'
```

应用启动时会自动执行尚未执行过的数据库迁移，不要求手动逐条执行 SQL。

### 5.6 验证页面

服务器内部验证：

```bash
ssh nano-ledger 'curl -fsS http://127.0.0.1:8386/api/health'
```

公网访问：

```text
http://8.137.39.155:8386
```

---

## 6. 回滚方式

当前部署是单目录 `/opt/nano-ledger`，回滚分两层：

### 6.1 回滚数据库

如果发布前有数据库备份：

```bash
ssh nano-ledger 'systemctl stop nano-ledger && cp /var/lib/nano-ledger/backups/<备份文件>.db /var/lib/nano-ledger/ledger.db && chown nanoledger:nanoledger /var/lib/nano-ledger/ledger.db && systemctl start nano-ledger'
```

### 6.2 回滚代码

保留上一个可用版本的 tar 包或 Git 提交，然后重新执行「打包 → 上传 → 解压 → 重启」。

如果后续迭代频繁，建议把部署结构升级为：

```text
/opt/nano-ledger/releases/<版本号>/
/opt/nano-ledger/current -> releases/<版本号>
```

这样代码回滚只需要切换 `current` 软链。

---

## 7. 应用密码管理

应用登录密码保存在 SQLite 的 `users.password_hash` 中，使用 scrypt 哈希，不是明文。

### 修改密码

优先使用应用内「我的 → 修改密码」。

### 忘记密码时重置

不要直接把新密码写进部署文档或 systemd。可在服务器上临时执行：

```bash
ssh nano-ledger
read -s NEW_PASS
cd /opt/nano-ledger
systemctl stop nano-ledger
LEDGER_DB=/var/lib/nano-ledger/ledger.db LEDGER_PASSWORD="$NEW_PASS" timeout 5s /usr/local/bin/node server/app.mjs || true
unset NEW_PASS
systemctl start nano-ledger
```

执行后新密码已写入数据库；环境变量不要再写入服务文件。

---

## 8. 端口与安全组

应用监听：

```text
0.0.0.0:8386
```

如果服务器本地 `curl 127.0.0.1:8386/api/health` 正常，但公网访问超时，检查阿里云安全组入方向是否放行：

```text
协议：TCP
端口：8386
来源：0.0.0.0/0 或指定公网 IP
```

服务器当前 `firewalld` 未启用，系统 `iptables INPUT` 为 `ACCEPT`。

---

## 9. 备份建议

### 手动备份

```bash
ssh nano-ledger 'mkdir -p /var/lib/nano-ledger/backups && sqlite3 /var/lib/nano-ledger/ledger.db ".backup /var/lib/nano-ledger/backups/ledger-$(date +%F-%H%M%S).db"'
```

### 建议保留策略

- 每日备份：保留 30 天
- 每周备份：保留 8 周
- 每月备份：长期保留 6–12 个月

可以把备份目录再同步到对象存储或另一台机器，避免单点磁盘损坏。

---

## 10. 常见排障

### 服务启动失败

```bash
ssh nano-ledger 'systemctl status nano-ledger --no-pager'
ssh nano-ledger 'journalctl -u nano-ledger -n 100 --no-pager'
```

### 页面打不开但服务正常

检查：

```bash
ssh nano-ledger 'ss -lnt | grep 8386'
ssh nano-ledger 'curl -fsS http://127.0.0.1:8386/api/health'
```

再检查云安全组。

### Node 版本不符合

```bash
ssh nano-ledger 'node -v'
```

需要 Node ≥ 22.5，因为后端使用 `node:sqlite`。

### SQLite 警告

日志中出现：

```text
ExperimentalWarning: SQLite is an experimental feature
```

这是 Node 22 的提示，不影响使用。

### 登录失败

1. 确认用户名是 `nano`
2. 确认没有改过应用密码
3. 查看数据库是否存在：

```bash
ssh nano-ledger 'ls -lh /var/lib/nano-ledger/ledger.db'
```

4. 必要时按「忘记密码时重置」处理。

---

## 11. 发布检查清单

每次迭代上线前：

- [ ] `npm run validate` 通过
- [ ] `npm run test:api` 通过
- [ ] `npm run test:e2e` 通过
- [ ] 已备份 `/var/lib/nano-ledger/ledger.db`
- [ ] 新代码已上传到 `/tmp/nano-ledger.tar.gz`
- [ ] `/opt/nano-ledger` 解压完成
- [ ] 文件归属恢复为 `nanoledger:nanoledger`
- [ ] `systemctl start nano-ledger` 成功
- [ ] `/api/health` 返回正常
- [ ] 公网端口可访问
