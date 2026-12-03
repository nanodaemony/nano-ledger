#!/usr/bin/env node
// 生成 / 写入 Nano Ledger 的密码哈希（scrypt，Node 内置，无需装依赖）
// 用法：
//   node scripts/set-password.mjs nano 'your-password'                    # 只打印哈希
//   node scripts/set-password.mjs nano 'your-password' --db data/ledger.db # 直接写库
// 哈希格式：scrypt$16384$8$1$<salt-hex>$<hash-hex>
// 校验时用 timingSafeEqual 比较，禁止 == 字符串比较。

import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

const [username, password, ...rest] = process.argv.slice(2);
if (!username || !password) {
  console.error("用法: node scripts/set-password.mjs <username> '<password>' [--db path/to/ledger.db]");
  process.exit(1);
}
if (password.length < 8) {
  console.error('密码至少 8 位（个人账本也请别用 123456）');
  process.exit(1);
}

const N = 16384, r = 8, p = 1, KEYLEN = 32;
const salt = randomBytes(16);
const hash = scryptSync(password.normalize('NFKC'), salt, KEYLEN, { N, r, p, maxmem: 64 * 1024 * 1024 });
const encoded = `scrypt$${N}$${r}$${p}$${salt.toString('hex')}$${hash.toString('hex')}`;

// 自检：确保同一密码能验回来（防止参数写错导致永远登录失败）
const [, n, rr, pp, saltHex, hashHex] = encoded.split('$');
const again = scryptSync(password.normalize('NFKC'), Buffer.from(saltHex, 'hex'), KEYLEN,
                         { N: +n, r: +rr, p: +pp, maxmem: 64 * 1024 * 1024 });
if (!timingSafeEqual(again, Buffer.from(hashHex, 'hex'))) {
  console.error('自检失败：哈希不可复现');
  process.exit(1);
}

const dbFlag = rest.indexOf('--db');
if (dbFlag === -1) {
  console.log(encoded);
  console.log(`\n# 写库：`);
  console.log(`sqlite3 data/ledger.db "UPDATE users SET password_hash='${encoded}', updated_at=strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE username='${username}';"`);
} else {
  const { execFileSync } = await import('node:child_process');
  const dbPath = rest[dbFlag + 1];
  if (!dbPath) { console.error('--db 后面要跟数据库路径'); process.exit(1); }
  execFileSync('sqlite3', [dbPath,
    `UPDATE users SET password_hash='${encoded}', updated_at=strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE username='${username}';`]);
  console.log(`已更新 ${dbPath} 中用户 ${username} 的密码`);
}
