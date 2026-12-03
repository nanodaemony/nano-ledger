#!/usr/bin/env node
// API smoke test：临时 SQLite + 临时端口，不污染真实数据。
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PORT = 8891;
const BASE = `http://127.0.0.1:${PORT}`;
const dir = mkdtempSync(join(tmpdir(), 'nano-ledger-api-'));
const dbPath = join(dir, 'ledger.db');
const server = spawn(process.execPath, ['server/app.mjs'], {
  env: { ...process.env, PORT: String(PORT), LEDGER_DB: dbPath, LEDGER_DEMO: '1', LEDGER_PASSWORD: 'nano-ledger' },
  stdio: ['ignore', 'pipe', 'pipe']
});
server.stderr.on('data', (d) => process.stderr.write(d));

let cookie = '';
async function request(path, { method = 'GET', body, auth = true } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      ...(auth ? { 'x-requested-with': 'fetch' } : {}),
      ...(body ? { 'content-type': 'application/json' } : {}),
      ...(cookie ? { cookie } : {})
    },
    body: body ? JSON.stringify(body) : undefined
  });
  const setCookie = res.headers.get('set-cookie');
  if (setCookie) cookie = setCookie.split(';')[0];
  const text = await res.text();
  let payload = null;
  try { payload = JSON.parse(text); } catch { payload = text; }
  return { status: res.status, payload };
}
const checks = [];
const check = (name, ok, extra = '') => { checks.push([name, ok, extra]); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${extra ? ' → ' + extra : ''}`); };

try {
  for (let i = 0; i < 40; i++) {
    try { const r = await request('/api/health', { auth: false }); if (r.status === 200) break; } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }

  let r = await request('/api/bootstrap');
  check('未登录访问被拒绝', r.status === 401, String(r.status));

  r = await request('/api/auth/login', { method: 'POST', body: { username: 'nano', password: 'wrong-password' }, auth: false });
  check('错误密码不能登录', r.status === 401, String(r.status));

  r = await request('/api/auth/login', { method: 'POST', body: { username: 'nano', password: 'nano-ledger' }, auth: false });
  check('正确密码登录', r.status === 200 && r.payload.data.user.username === 'nano');

  r = await request('/api/bootstrap');
  check('bootstrap 返回分类和流水', r.status === 200 && r.payload.data.categories.length === 105 && r.payload.data.transactions.length === 67,
    `cats=${r.payload.data?.categories?.length} tx=${r.payload.data?.transactions?.length}`);
  const boot = r.payload.data;
  const food = boot.categories.find((c) => c.id === 'exp_food_dining');

  const txBody = { client_token: 'api-test-token-1', type: 'expense', amount: '12.34', category_id: food.id, occurred_date: '2026-12-03', occurred_time: '15:20', note: 'API 测试', merchant: 'curl' };
  r = await request('/api/transactions', { method: 'POST', body: txBody });
  check('新增流水', r.status === 201 && r.payload.data.amountCents === 1234);
  const txId = r.payload.data.id;

  r = await request('/api/transactions', { method: 'POST', body: txBody });
  check('client_token 幂等返回原流水', r.status === 200 && r.payload.data.id === txId, `${r.status} ${r.payload.data?.id}`);

  r = await request('/api/stats/monthly?month=2026-12');
  check('月度统计包含新增流水', r.status === 200 && r.payload.data.expense_cents === 749530 + 1234, JSON.stringify(r.payload.data));

  r = await request(`/api/transactions/${txId}`, { method: 'PATCH', body: { amount: '23.45', note: '已修改' } });
  check('编辑流水', r.status === 200 && r.payload.data.amountCents === 2345 && r.payload.data.note === '已修改');

  r = await request(`/api/transactions/${txId}`, { method: 'DELETE' });
  check('删除流水', r.status === 200 && r.payload.data.id === txId);

  r = await request('/api/categories', { method: 'POST', body: { type: 'expense', name: '测试大类', icon: '🧪', color: '#123456' } });
  check('新增大类自动创建兜底小类', r.status === 201 && r.payload.data.name === '测试大类');
  const parentId = r.payload.data.id;

  r = await request('/api/categories', { method: 'POST', body: { type: 'expense', parent_id: parentId, name: '测试小类', icon: '🧪' } });
  check('新增小类', r.status === 201 && r.payload.data.parentId === parentId);

  r = await request(`/api/categories/${r.payload.data.id}/archive`, { method: 'POST', body: {} });
  check('归档小类', r.status === 200 && r.payload.data.isArchived === 1);

  r = await request('/api/export/transactions.csv?month=2026-12');
  check('CSV 导出', r.status === 200 && String(r.payload).includes('parent_category'));

  r = await request('/api/auth/logout', { method: 'POST', body: {} });
  check('退出登录', r.status === 200);
  r = await request('/api/bootstrap');
  check('退出后访问被拒绝', r.status === 401, String(r.status));
} finally {
  server.kill();
  rmSync(dir, { recursive: true, force: true });
}

const failed = checks.filter(([, ok]) => !ok);
if (failed.length) process.exit(1);
console.log(`PASS ${checks.length} 项 API 检查`);
