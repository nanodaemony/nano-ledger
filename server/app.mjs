#!/usr/bin/env node
// Nano Ledger v1.0 server
// Node.js >= 22.5 recommended（使用 node:sqlite，无第三方依赖）

import http from 'node:http';
import { readFileSync, existsSync, mkdirSync, readdirSync, statSync, createReadStream } from 'node:fs';
import { extname, join, resolve, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes, createHash, scryptSync, timingSafeEqual } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const PUBLIC_DIR = join(ROOT, 'public');
const DATA_DIR = process.env.LEDGER_DATA_DIR || join(ROOT, 'data');
const DB_PATH = process.env.LEDGER_DB || join(DATA_DIR, 'ledger.db');
const HOST = process.env.HOST || '0.0.0.0';
const PORT = Number(process.env.PORT || 8787);
const SESSION_DAYS = Number(process.env.LEDGER_SESSION_DAYS || 30);
const COOKIE_NAME = 'ledger_session';
const JSON_LIMIT = 1024 * 1024;

mkdirSync(DATA_DIR, { recursive: true });
const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');

/* ---------------- 通用工具 ---------------- */
const nowIso = () => new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
const pad = (n) => String(n).padStart(2, '0');
const sha256 = (s) => createHash('sha256').update(s).digest('hex');
const newId = (prefix) => `${prefix}_${Date.now().toString(36)}${randomBytes(4).toString('hex')}`;
const validMonth = (m) => /^\d{4}-\d{2}$/.test(m || '');
const validDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || '');
const validType = (t) => t === 'expense' || t === 'income';
const escapeCsv = (v) => /[",\n]/.test(String(v ?? '')) ? `"${String(v ?? '').replace(/"/g, '""')}"` : String(v ?? '');
const centsToAmount = (c) => (Number(c) / 100).toFixed(2);

function jsonError(code, message, fields) {
  const err = new Error(message);
  err.code = code;
  err.fields = fields;
  return err;
}
function httpError(status, code, message, fields) {
  const err = jsonError(code, message, fields);
  err.status = status;
  return err;
}

function partsInTz(date, timezone) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
  }).formatToParts(date);
  const get = (t) => parts.find((p) => p.type === t)?.value;
  return { y: get('year'), m: get('month'), d: get('day'), h: get('hour'), i: get('minute'), s: get('second') };
}
function dateInTz(iso, timezone) {
  const p = partsInTz(new Date(iso), timezone);
  return `${p.y}-${p.m}-${p.d}`;
}
function localDateTimeToUtc(date, time, timezone) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date || '');
  const t = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(time || '12:00');
  if (!m || !t) throw httpError(400, 'VALIDATION_ERROR', '日期或时间格式不正确');
  let guess = Date.UTC(+m[1], +m[2] - 1, +m[3], +t[1], +t[2], +(t[3] || 0));
  for (let i = 0; i < 3; i++) {
    const p = partsInTz(new Date(guess), timezone);
    const actual = Date.UTC(+p.y, +p.m - 1, +p.d, +p.h, +p.i, +p.s);
    guess += Date.UTC(+m[1], +m[2] - 1, +m[3], +t[1], +t[2], +(t[3] || 0)) - actual;
  }
  return new Date(guess).toISOString().replace(/\.\d{3}Z$/, 'Z');
}
function todayInTz(timezone) { return dateInTz(new Date().toISOString(), timezone); }
function addDays(date, n) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
function amountToCents(value) {
  if (typeof value === 'number' && Number.isFinite(value)) value = value.toFixed(2);
  if (typeof value !== 'string' || !/^\d{1,7}(\.\d{1,2})?$/.test(value.trim())) {
    throw httpError(400, 'VALIDATION_ERROR', '金额必须是大于 0 的数字，最多两位小数', { amount: 'invalid' });
  }
  const cents = Math.round(Number(value.trim()) * 100);
  if (cents <= 0 || cents > 999999999) throw httpError(400, 'VALIDATION_ERROR', '金额超出允许范围', { amount: 'range' });
  return cents;
}
function hashPassword(password) {
  const N = 16384, r = 8, p = 1, keylen = 32;
  const salt = randomBytes(16);
  const hash = scryptSync(String(password).normalize('NFKC'), salt, keylen, { N, r, p, maxmem: 64 * 1024 * 1024 });
  return `scrypt$${N}$${r}$${p}$${salt.toString('hex')}$${hash.toString('hex')}`;
}
function verifyPassword(password, encoded) {
  const m = /^scrypt\$(\d+)\$(\d+)\$(\d+)\$([0-9a-f]+)\$([0-9a-f]+)$/i.exec(encoded || '');
  if (!m) return false;
  const [, N, r, p, saltHex, hashHex] = m;
  const actual = scryptSync(String(password).normalize('NFKC'), Buffer.from(saltHex, 'hex'), Buffer.from(hashHex, 'hex').length,
    { N: +N, r: +r, p: +p, maxmem: 64 * 1024 * 1024 });
  return timingSafeEqual(actual, Buffer.from(hashHex, 'hex'));
}

/* ---------------- 初始化 / 迁移 / 种子 ---------------- */
function runMigrations() {
  const dir = join(ROOT, 'db', 'migrations');
  const files = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
  for (const file of files) {
    const version = Number(file.slice(0, 3));
    const hasTable = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='schema_migrations'").get();
    const applied = hasTable ? db.prepare('SELECT version FROM schema_migrations WHERE version = ?').get(version) : null;
    if (applied) continue;
    const sql = readFileSync(join(dir, file), 'utf8');
    db.exec('BEGIN');
    try {
      db.exec(sql);
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  }
}
runMigrations();
db.exec(readFileSync(join(ROOT, 'db', 'seed', '001_default_data.sql'), 'utf8'));
if (process.env.LEDGER_DEMO === '1') {
  const count = db.prepare('SELECT COUNT(*) AS n FROM transactions WHERE user_id = ?').get('usr_me').n;
  if (count === 0) db.exec(readFileSync(join(ROOT, 'db', 'seed', '002_demo_data.sql'), 'utf8'));
}
if (process.env.LEDGER_PASSWORD) {
  const user = db.prepare('SELECT id FROM users WHERE username = ?').get(process.env.LEDGER_USER || 'nano');
  if (user) db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?')
    .run(hashPassword(process.env.LEDGER_PASSWORD), nowIso(), user.id);
}
else {
  const user = db.prepare('SELECT password_hash FROM users WHERE username = ?').get('nano');
  if (user?.password_hash === '!disabled') {
    console.log('首次启动：请用 LEDGER_PASSWORD=<密码> npm start 设置初始密码');
  }
}

/* ---------------- 数据映射 ---------------- */
const catOut = (r) => r && ({
  id: r.id, parentId: r.parent_id, type: r.type, name: r.name, icon: r.icon, color: r.color,
  sortOrder: r.sort_order, isDefault: r.is_default, isSystem: r.is_system, isArchived: r.is_archived,
  usageCount: r.usage_count, lastUsedAt: r.last_used_at
});
const txOut = (r) => r && ({
  id: r.id, type: r.type, amountCents: r.amount_cents, amount: centsToAmount(r.amount_cents),
  categoryId: r.category_id, categoryName: r.category_name, parentCategoryId: r.parent_category_id,
  parentCategoryName: r.parent_name, icon: r.category_icon, color: r.color,
  occurredDate: r.occurred_date, occurredAt: r.occurred_at, note: r.note, merchant: r.merchant,
  paymentMethod: r.payment_method, clientToken: r.client_token, createdAt: r.created_at,
  updatedAt: r.updated_at, deletedAt: r.deleted_at ?? null
});
const catIn = (c, userId) => ({
  id: String(c.id || newId('cat')), user_id: userId, parent_id: c.parentId ?? c.parent_id ?? null,
  type: c.type, name: String(c.name || '').trim(), icon: c.icon ?? null, color: c.color ?? null,
  sort_order: Number(c.sortOrder ?? c.sort_order ?? 0), is_default: Number(c.isDefault ?? c.is_default ?? 0),
  is_system: Number(c.isSystem ?? c.is_system ?? 0), is_archived: Number(c.isArchived ?? c.is_archived ?? 0),
  usage_count: Number(c.usageCount ?? c.usage_count ?? 0), last_used_at: c.lastUsedAt ?? c.last_used_at ?? null
});
const txIn = (t, userId) => ({
  id: String(t.id || newId('tx')), user_id: userId, type: t.type,
  amount_cents: Number(t.amountCents ?? t.amount_cents ?? amountToCents(t.amount)),
  category_id: t.categoryId ?? t.category_id, parent_category_id: t.parentCategoryId ?? t.parent_category_id,
  occurred_at: t.occurredAt ?? t.occurred_at, occurred_date: t.occurredDate ?? t.occurred_date,
  note: t.note ?? null, merchant: t.merchant ?? null, payment_method: t.paymentMethod ?? t.payment_method ?? null,
  client_token: t.clientToken ?? t.client_token ?? null, deleted_at: t.deletedAt ?? t.deleted_at ?? null
});
function getRevision(userId) {
  return Number(db.prepare("SELECT value FROM user_settings WHERE user_id = ? AND key = 'state_revision'").get(userId)?.value || 0);
}
function bumpRevision(userId) {
  db.prepare(`INSERT INTO user_settings (user_id, key, value, updated_at) VALUES (?, 'state_revision', '1', ?)
              ON CONFLICT(user_id,key) DO UPDATE SET value = CAST(value AS INTEGER) + 1, updated_at = excluded.updated_at`)
    .run(userId, nowIso());
  return getRevision(userId);
}
function recalcUsage(userId) {
  db.exec(`UPDATE categories SET usage_count = (
             SELECT COUNT(*) FROM transactions t
             WHERE t.category_id = categories.id AND t.deleted_at IS NULL
           ) WHERE user_id = '${userId.replace(/'/g, "''")}'`);
}

/* ---------------- HTTP helpers ---------------- */
function send(res, status, data, headers = {}) {
  const body = JSON.stringify({ data });
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers });
  res.end(body);
}
function sendError(res, err) {
  const status = err.status || 500;
  const body = { error: { code: err.code || 'INTERNAL_ERROR', message: status >= 500 ? '服务器内部错误' : err.message, fields: err.fields } };
  if (status >= 500) console.error(err);
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > JSON_LIMIT) reject(httpError(413, 'PAYLOAD_TOO_LARGE', '请求体过大')); else chunks.push(c); });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
      catch { reject(httpError(400, 'INVALID_JSON', '请求体不是合法 JSON')); }
    });
    req.on('error', reject);
  });
}
const cookies = (req) => Object.fromEntries((req.headers.cookie || '').split(';').map((s) => s.trim().split('=')).filter(([k]) => k));
function cookieHeader(token) {
  const secure = process.env.LEDGER_SECURE_COOKIE === '1' ? '; Secure' : '';
  return `${COOKIE_NAME}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}${secure}`;
}
function requireCsrf(req, pathname) {
  if (!['POST', 'PATCH', 'PUT', 'DELETE'].includes(req.method)) return;
  if (pathname === '/api/auth/login') return;
  if (req.headers['x-requested-with'] !== 'fetch') throw httpError(403, 'CSRF_BLOCKED', '缺少防 CSRF 请求头');
}
function auth(req) {
  const token = cookies(req)[COOKIE_NAME];
  if (!token) throw httpError(401, 'UNAUTHORIZED', '请先登录');
  const row = db.prepare(`SELECT s.token_hash, s.expires_at, u.* FROM sessions s JOIN users u ON u.id = s.user_id
                          WHERE s.token_hash = ?`).get(sha256(token));
  if (!row || row.expires_at <= nowIso() || !row.is_active) throw httpError(401, 'UNAUTHORIZED', '登录已过期');
  db.prepare('UPDATE sessions SET last_seen_at = ? WHERE token_hash = ?').run(nowIso(), row.token_hash);
  return { ...row, token_hash: row.token_hash };
}
const getCategory = (userId, id) => db.prepare('SELECT * FROM categories WHERE id = ? AND user_id = ?').get(id, userId);
const getTx = (userId, id) => db.prepare('SELECT * FROM transactions WHERE id = ? AND user_id = ?').get(id, userId);

/* ---------------- API handlers ---------------- */
async function handleApi(req, res, url) {
  const p = url.pathname;
  const seg = p.split('/').filter(Boolean).slice(1); // 去掉 api
  const q = url.searchParams;
  if (p === '/api/health' && req.method === 'GET') return send(res, 200, { ok: true, time: nowIso() });

  const body = ['POST', 'PATCH', 'PUT'].includes(req.method) ? await readBody(req) : {};

  if (p === '/api/auth/login' && req.method === 'POST') {
    const username = String(body.username || '').trim();
    const password = String(body.password || '');
    const user = db.prepare('SELECT * FROM users WHERE username = ? AND is_active = 1').get(username);
    if (!user || !verifyPassword(password, user.password_hash)) throw httpError(401, 'UNAUTHORIZED', '用户名或密码不正确');
    const token = randomBytes(32).toString('base64url');
    db.prepare(`INSERT INTO sessions (token_hash, user_id, expires_at, user_agent, ip)
                VALUES (?, ?, ?, ?, ?)`)
      .run(sha256(token), user.id, new Date(Date.now() + SESSION_DAYS * 86400e3).toISOString(), req.headers['user-agent'] || null, req.socket.remoteAddress || null);
    db.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').run(nowIso(), user.id);
    res.setHeader('set-cookie', cookieHeader(token));
    return send(res, 200, { user: { id: user.id, username: user.username, display_name: user.display_name, timezone: user.timezone, currency: user.currency } });
  }

  requireCsrf(req, p);
  const user = auth(req);

  if (p === '/api/auth/me' && req.method === 'GET') {
    return send(res, 200, { user: { id: user.id, username: user.username, display_name: user.display_name, timezone: user.timezone, currency: user.currency } });
  }
  if (p === '/api/auth/logout' && req.method === 'POST') {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(user.token_hash);
    res.setHeader('set-cookie', `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
    return send(res, 200, { ok: true });
  }
  if (p === '/api/auth/password' && req.method === 'POST') {
    const oldPassword = String(body.old_password || '');
    const next = String(body.new_password || '');
    if (!verifyPassword(oldPassword, user.password_hash)) throw httpError(401, 'UNAUTHORIZED', '原密码不正确');
    if (next.length < 8) throw httpError(400, 'VALIDATION_ERROR', '新密码至少 8 位', { new_password: 'too_short' });
    db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(hashPassword(next), nowIso(), user.id);
    db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?').run(user.id, user.token_hash);
    return send(res, 200, { ok: true });
  }

  if (p === '/api/bootstrap' && req.method === 'GET') {
    const categories = db.prepare('SELECT * FROM categories WHERE user_id = ? ORDER BY type, parent_id IS NOT NULL, sort_order, created_at').all(user.id).map(catOut);
    const transactions = db.prepare('SELECT v.*, t.client_token FROM v_transaction_detail v JOIN transactions t ON t.id = v.id WHERE v.user_id = ? ORDER BY v.occurred_at DESC').all(user.id).map(txOut);
    return send(res, 200, { user: { id: user.id, username: user.username, display_name: user.display_name, timezone: user.timezone, currency: user.currency }, categories, transactions, revision: getRevision(user.id) });
  }

  if (p === '/api/categories' && req.method === 'GET') {
    const rows = db.prepare(`SELECT * FROM categories WHERE user_id = ? AND type = COALESCE(?, type)
                             ORDER BY parent_id IS NOT NULL, sort_order, created_at`)
      .all(user.id, validType(q.get('type')) ? q.get('type') : null).map(catOut);
    if (q.get('flat') === '1') return send(res, 200, rows);
    const includeArchived = q.get('include_archived') === '1';
    const visible = rows.filter((r) => includeArchived || !r.isArchived);
    const parents = visible.filter((r) => !r.parentId).map((p) => ({ ...p, children: visible.filter((c) => c.parentId === p.id) }));
    return send(res, 200, parents);
  }

  if (p === '/api/categories' && req.method === 'POST') {
    const name = String(body.name || '').trim();
    const type = body.type;
    if (!name || !validType(type)) throw httpError(400, 'VALIDATION_ERROR', '分类名称和类型必填');
    const parentId = body.parent_id || body.parentId || null;
    const maxSort = db.prepare(`SELECT COALESCE(MAX(sort_order),0) AS n FROM categories
                                WHERE user_id = ? AND type = ? AND parent_id IS ?`).get(user.id, type, parentId).n;
    const id = newId('cat');
    if (!parentId) {
      db.exec('BEGIN');
      try {
        db.prepare(`INSERT INTO categories (id,user_id,parent_id,type,name,icon,color,sort_order,is_default,is_system)
                    VALUES (?,?,?,?,?,?,?,?,0,0)`)
          .run(id, user.id, null, type, name, body.icon || '🏷️', body.color || null, maxSort + 10);
        db.prepare(`INSERT INTO categories (id,user_id,parent_id,type,name,icon,color,sort_order,is_default,is_system)
                    VALUES (?,?,?,?,?,?,?,10,1,0)`)
          .run(newId('cat'), user.id, id, type, `其他${name}`, '📦', null);
        db.exec('COMMIT');
      } catch (e) { db.exec('ROLLBACK'); throw e; }
    } else {
      const parent = getCategory(user.id, parentId);
      if (!parent || parent.parent_id) throw httpError(400, 'VALIDATION_ERROR', '父分类不存在');
      db.prepare(`INSERT INTO categories (id,user_id,parent_id,type,name,icon,color,sort_order,is_default,is_system)
                  VALUES (?,?,?,?,?,?,?,?,0,0)`)
        .run(id, user.id, parentId, type, name, body.icon || null, null, maxSort + 10);
    }
    bumpRevision(user.id);
    return send(res, 201, catOut(getCategory(user.id, id)));
  }

  if (seg[0] === 'categories' && seg[1] && req.method === 'PATCH') {
    const c = getCategory(user.id, seg[1]);
    if (!c) throw httpError(404, 'NOT_FOUND', '分类不存在');
    const fields = { name: c.name, icon: c.icon, color: c.color, sort_order: c.sort_order };
    if (body.name !== undefined) fields.name = String(body.name || '').trim();
    if (body.icon !== undefined) fields.icon = body.icon || null;
    if (body.color !== undefined) fields.color = body.color || null;
    if (body.sort_order !== undefined || body.sortOrder !== undefined) fields.sort_order = Number(body.sort_order ?? body.sortOrder);
    if (!fields.name) throw httpError(400, 'VALIDATION_ERROR', '名称不能为空');
    db.prepare('UPDATE categories SET name=?, icon=?, color=?, sort_order=?, updated_at=? WHERE id=? AND user_id=?')
      .run(fields.name, fields.icon, fields.color, fields.sort_order, nowIso(), c.id, user.id);
    bumpRevision(user.id);
    return send(res, 200, catOut(getCategory(user.id, c.id)));
  }

  if (seg[0] === 'categories' && seg[1] && ['archive', 'restore'].includes(seg[2]) && req.method === 'POST') {
    const c = getCategory(user.id, seg[1]);
    if (!c) throw httpError(404, 'NOT_FOUND', '分类不存在');
    db.prepare('UPDATE categories SET is_archived=?, updated_at=? WHERE id=? AND user_id=?')
      .run(seg[2] === 'archive' ? 1 : 0, nowIso(), c.id, user.id);
    bumpRevision(user.id);
    return send(res, 200, catOut(getCategory(user.id, c.id)));
  }

  if (seg[0] === 'categories' && seg[1] && req.method === 'DELETE') {
    const c = getCategory(user.id, seg[1]);
    if (!c) throw httpError(404, 'NOT_FOUND', '分类不存在');
    const targetId = q.get('target_category_id') || body.target_category_id;
    const used = db.prepare('SELECT COUNT(*) AS n FROM transactions WHERE user_id=? AND (category_id=? OR parent_category_id=?)').get(user.id, c.id, c.id).n;
    db.exec('BEGIN');
    try {
      if (!c.parent_id) {
        if (used > 0) {
          const target = getCategory(user.id, targetId);
          if (!target || !target.parent_id || target.type !== c.type || target.parent_id === c.id) throw httpError(409, 'CONFLICT', '请提供要迁移到的目标大类兜底小类');
          db.prepare('UPDATE transactions SET category_id=?, parent_category_id=?, updated_at=? WHERE user_id=? AND parent_category_id=?')
            .run(target.id, target.parent_id, nowIso(), user.id, c.id);
        }
        db.prepare('DELETE FROM categories WHERE user_id=? AND parent_id=?').run(user.id, c.id);
        db.prepare('DELETE FROM categories WHERE user_id=? AND id=?').run(user.id, c.id);
      } else {
        if (c.is_default) throw httpError(409, 'CONFLICT', '兜底小类不能删除');
        if (used > 0) {
          const target = getCategory(user.id, targetId);
          if (!target || !target.parent_id || target.parent_id !== c.parent_id) throw httpError(409, 'CONFLICT', '请提供同大类下的目标小类');
          db.prepare('UPDATE transactions SET category_id=?, updated_at=? WHERE user_id=? AND category_id=?')
            .run(target.id, nowIso(), user.id, c.id);
        }
        db.prepare('DELETE FROM categories WHERE user_id=? AND id=?').run(user.id, c.id);
      }
      recalcUsage(user.id);
      bumpRevision(user.id);
      db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); throw e; }
    return send(res, 200, { ok: true });
  }

  if (p === '/api/transactions' && req.method === 'GET') {
    const where = ['v.user_id = ?']; const args = [user.id];
    if (validMonth(q.get('month'))) { where.push('v.occurred_date LIKE ?'); args.push(`${q.get('month')}-%`); }
    if (validType(q.get('type'))) { where.push('v.type = ?'); args.push(q.get('type')); }
    if (q.get('parent_category_id')) { where.push('v.parent_category_id = ?'); args.push(q.get('parent_category_id')); }
    if (q.get('category_id')) { where.push('v.category_id = ?'); args.push(q.get('category_id')); }
    if (q.get('keyword')) { where.push('(v.note LIKE ? OR v.merchant LIKE ?)'); args.push(`%${q.get('keyword')}%`, `%${q.get('keyword')}%`); }
    args.push(Math.min(Number(q.get('limit') || 500), 1000));
    const rows = db.prepare(`SELECT v.*, t.client_token FROM v_transaction_detail v JOIN transactions t ON t.id = v.id WHERE ${where.join(' AND ')}
                             ORDER BY v.occurred_at DESC LIMIT ?`).all(...args).map(txOut);
    return send(res, 200, rows);
  }

  if (p === '/api/transactions' && req.method === 'POST') {
    const token = String(body.client_token || body.clientToken || '');
    if (!token) throw httpError(400, 'VALIDATION_ERROR', 'client_token 必填', { client_token: 'required' });
    const existed = db.prepare('SELECT * FROM transactions WHERE user_id=? AND client_token=?').get(user.id, token);
    if (existed) return send(res, existed.deleted_at ? 409 : 200, txOut({ ...existed, category_name: null, parent_name: null, category_icon: null, color: null }));
    const type = body.type;
    if (!validType(type)) throw httpError(400, 'VALIDATION_ERROR', 'type 必须是 expense 或 income');
    const category = getCategory(user.id, body.category_id || body.categoryId);
    if (!category || !category.parent_id || category.type !== type) throw httpError(400, 'VALIDATION_ERROR', '分类不存在或类型不匹配', { category_id: 'invalid' });
    if (category.is_archived) throw httpError(400, 'VALIDATION_ERROR', '不能为已归档分类记账', { category_id: 'archived' });
    let occurredAt = body.occurred_at || body.occurredAt;
    if (!occurredAt) occurredAt = localDateTimeToUtc(body.occurred_date || body.occurredDate, body.occurred_time || body.occurredTime || '12:00', user.timezone);
    const occurredDate = dateInTz(occurredAt, user.timezone);
    if (occurredDate > addDays(todayInTz(user.timezone), 1)) throw httpError(400, 'VALIDATION_ERROR', '暂时不允许记录未来超过 1 天的账');
    const id = newId('tx');
    db.prepare(`INSERT INTO transactions (id,user_id,type,amount_cents,category_id,parent_category_id,occurred_at,occurred_date,note,merchant,payment_method,client_token)
                VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(id, user.id, type, amountToCents(body.amount ?? body.amount_cents / 100), category.id, category.parent_id,
        occurredAt, occurredDate, body.note || null, body.merchant || null, body.payment_method || body.paymentMethod || null, token);
    db.prepare('UPDATE categories SET usage_count=usage_count+1,last_used_at=? WHERE id=?').run(nowIso(), category.id);
    bumpRevision(user.id);
    return send(res, 201, txOut(db.prepare('SELECT v.*, t.client_token FROM v_transaction_detail v JOIN transactions t ON t.id=v.id WHERE v.id=?').get(id)));
  }

  if (seg[0] === 'transactions' && seg[1] && req.method === 'GET') {
    const tx = db.prepare('SELECT v.*, t.client_token FROM v_transaction_detail v JOIN transactions t ON t.id=v.id WHERE v.id=? AND v.user_id=?').get(seg[1], user.id);
    if (!tx) throw httpError(404, 'NOT_FOUND', '流水不存在');
    return send(res, 200, txOut(tx));
  }

  if (seg[0] === 'transactions' && seg[1] && req.method === 'PATCH') {
    const tx = getTx(user.id, seg[1]);
    if (!tx || tx.deleted_at) throw httpError(404, 'NOT_FOUND', '流水不存在');
    const type = validType(body.type) ? body.type : tx.type;
    const categoryId = body.category_id || body.categoryId || tx.category_id;
    const category = getCategory(user.id, categoryId);
    if (!category || !category.parent_id || category.type !== type) throw httpError(400, 'VALIDATION_ERROR', '分类不存在或类型不匹配');
    if (category.id !== tx.category_id && category.is_archived) throw httpError(400, 'VALIDATION_ERROR', '不能改到已归档分类');
    const occurredAt = body.occurred_at || body.occurredAt ||
      (body.occurred_date || body.occurredDate ? localDateTimeToUtc(body.occurred_date || body.occurredDate, body.occurred_time || body.occurredTime || '12:00', user.timezone) : tx.occurred_at);
    const occurredDate = dateInTz(occurredAt, user.timezone);
    const amountCents = body.amount !== undefined || body.amount_cents !== undefined ? amountToCents(body.amount ?? body.amount_cents / 100) : tx.amount_cents;
    db.prepare(`UPDATE transactions SET type=?, amount_cents=?, category_id=?, parent_category_id=?, occurred_at=?, occurred_date=?, note=?, merchant=?, payment_method=?, updated_at=?
                WHERE id=? AND user_id=?`)
      .run(type, amountCents, category.id, category.parent_id, occurredAt, occurredDate,
        body.note !== undefined ? body.note : tx.note,
        body.merchant !== undefined ? body.merchant : tx.merchant,
        body.payment_method !== undefined || body.paymentMethod !== undefined ? (body.payment_method ?? body.paymentMethod) : tx.payment_method,
        nowIso(), tx.id, user.id);
    recalcUsage(user.id); bumpRevision(user.id);
    return send(res, 200, txOut(db.prepare('SELECT v.*, t.client_token FROM v_transaction_detail v JOIN transactions t ON t.id=v.id WHERE v.id=?').get(tx.id)));
  }

  if (seg[0] === 'transactions' && seg[1] && req.method === 'DELETE') {
    const tx = getTx(user.id, seg[1]);
    if (!tx || tx.deleted_at) throw httpError(404, 'NOT_FOUND', '流水不存在');
    db.prepare('UPDATE transactions SET deleted_at=?, updated_at=? WHERE id=? AND user_id=?').run(nowIso(), nowIso(), tx.id, user.id);
    recalcUsage(user.id); bumpRevision(user.id);
    return send(res, 200, { id: tx.id, deleted_at: nowIso() });
  }

  if (p === '/api/stats/monthly' && req.method === 'GET') {
    const month = q.get('month') || todayInTz(user.timezone).slice(0, 7);
    if (!validMonth(month)) throw httpError(400, 'VALIDATION_ERROR', 'month 格式应为 YYYY-MM');
    const rows = db.prepare('SELECT * FROM v_month_summary WHERE user_id=? AND month=?').all(user.id, month);
    const out = { month, expense_cents: 0, income_cents: 0, net_cents: 0, expense_count: 0, income_count: 0 };
    for (const r of rows) {
      out[`${r.type}_cents`] = r.total_cents; out[`${r.type}_count`] = r.tx_count;
    }
    out.net_cents = out.income_cents - out.expense_cents;
    return send(res, 200, out);
  }
  if (p === '/api/stats/categories' && req.method === 'GET') {
    const month = q.get('month') || todayInTz(user.timezone).slice(0, 7);
    const type = validType(q.get('type')) ? q.get('type') : 'expense';
    const rows = db.prepare(`SELECT * FROM v_month_category_summary WHERE user_id=? AND month=? AND type=? ORDER BY total_cents DESC`)
      .all(user.id, month, type);
    const total = rows.reduce((s, r) => s + r.total_cents, 0) || 1;
    const data = rows.map((r) => ({
      parent_category_id: r.category_id, name: r.category_name, icon: r.icon, color: r.color,
      amount_cents: r.total_cents, count: r.tx_count, ratio: r.total_cents / total,
      children: db.prepare(`SELECT category_id, category_name AS name, icon, total_cents AS amount_cents, tx_count AS count
                            FROM v_month_subcategory_summary WHERE user_id=? AND month=? AND type=? AND parent_category_id=? ORDER BY total_cents DESC`)
        .all(user.id, month, type, r.category_id)
    }));
    return send(res, 200, data);
  }
  if (p === '/api/stats/daily' && req.method === 'GET') {
    const month = q.get('month') || todayInTz(user.timezone).slice(0, 7);
    const type = validType(q.get('type')) ? q.get('type') : 'expense';
    const rows = db.prepare('SELECT * FROM v_daily_summary WHERE user_id=? AND month=? AND type=?').all(user.id, month, type);
    const days = new Date(`${month}-01T00:00:00Z`); days.setUTCMonth(days.getUTCMonth() + 1); days.setUTCDate(0);
    const map = new Map(rows.map((r) => [r.occurred_date, r]));
    const data = [];
    for (let d = 1; d <= days.getUTCDate(); d++) {
      const date = `${month}-${pad(d)}`; const r = map.get(date);
      data.push({ date, amount_cents: r?.total_cents || 0, count: r?.tx_count || 0 });
    }
    return send(res, 200, data);
  }

  if (p === '/api/export/transactions.csv' && req.method === 'GET') {
    const where = ['t.user_id = ?', 't.deleted_at IS NULL']; const args = [user.id];
    if (validMonth(q.get('month'))) { where.push('t.occurred_date LIKE ?'); args.push(`${q.get('month')}-%`); }
    const rows = db.prepare(`SELECT t.*, p.name parent_name, c.name category_name FROM transactions t
                             JOIN categories c ON c.id=t.category_id JOIN categories p ON p.id=t.parent_category_id
                             WHERE ${where.join(' AND ')} ORDER BY t.occurred_at DESC`).all(...args);
    const lines = rows.map((t) => [t.id, t.type, centsToAmount(t.amount_cents), t.parent_name, t.category_name,
      t.occurred_date, t.occurred_at, t.note || '', t.merchant || '', t.payment_method || ''].map(escapeCsv).join(','));
    const csv = '\ufeff' + 'id,type,amount,parent_category,category,occurred_date,occurred_at,note,merchant,payment_method\n' + lines.join('\n');
    res.writeHead(200, { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="nano-ledger.csv"' });
    return res.end(csv);
  }

  // 前端原型的整包状态同步。单人单设备场景下安全；带 revision 防止旧标签页覆盖新数据。
  if (p === '/api/sync' && req.method === 'POST') {
    const expected = Number(body.expected_revision ?? -1);
    const current = getRevision(user.id);
    if (expected !== current) throw httpError(409, 'CONFLICT', '数据已被其他页面更新，请刷新后重试');
    const cats = Array.isArray(body.categories) ? body.categories.map((c) => catIn(c, user.id)) : null;
    const txs = Array.isArray(body.transactions) ? body.transactions.map((t) => txIn(t, user.id)) : null;
    if (!cats || !txs) throw httpError(400, 'VALIDATION_ERROR', 'categories/transactions 必须是数组');
    db.exec('BEGIN IMMEDIATE');
    try {
      for (const c of cats.filter((c) => !c.parent_id)) {
        db.prepare(`INSERT INTO categories (id,user_id,parent_id,type,name,icon,color,sort_order,is_default,is_system,is_archived,usage_count,last_used_at)
                    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
                    ON CONFLICT(id) DO UPDATE SET name=excluded.name,icon=excluded.icon,color=excluded.color,sort_order=excluded.sort_order,is_archived=excluded.is_archived,last_used_at=excluded.last_used_at,updated_at=strftime('%Y-%m-%dT%H:%M:%SZ','now')`)
          .run(c.id, user.id, null, c.type, c.name, c.icon, c.color, c.sort_order, c.is_default, c.is_system, c.is_archived, c.usage_count, c.last_used_at);
      }
      for (const c of cats.filter((c) => c.parent_id)) {
        db.prepare(`INSERT INTO categories (id,user_id,parent_id,type,name,icon,color,sort_order,is_default,is_system,is_archived,usage_count,last_used_at)
                    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
                    ON CONFLICT(id) DO UPDATE SET name=excluded.name,icon=excluded.icon,color=excluded.color,sort_order=excluded.sort_order,is_archived=excluded.is_archived,last_used_at=excluded.last_used_at,updated_at=strftime('%Y-%m-%dT%H:%M:%SZ','now')`)
          .run(c.id, user.id, c.parent_id, c.type, c.name, c.icon, c.color, c.sort_order, c.is_default, c.is_system, c.is_archived, c.usage_count, c.last_used_at);
      }
      const catIds = new Set(cats.map((c) => c.id));
      for (const t of txs) {
        if (!catIds.has(t.category_id) || !catIds.has(t.parent_category_id)) throw httpError(400, 'VALIDATION_ERROR', '流水引用了不存在的分类');
        db.prepare(`INSERT INTO transactions (id,user_id,type,amount_cents,category_id,parent_category_id,occurred_at,occurred_date,note,merchant,payment_method,client_token,deleted_at)
                    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
                    ON CONFLICT(id) DO UPDATE SET type=excluded.type,amount_cents=excluded.amount_cents,category_id=excluded.category_id,parent_category_id=excluded.parent_category_id,
                      occurred_at=excluded.occurred_at,occurred_date=excluded.occurred_date,note=excluded.note,merchant=excluded.merchant,payment_method=excluded.payment_method,
                      deleted_at=excluded.deleted_at,updated_at=strftime('%Y-%m-%dT%H:%M:%SZ','now')`)
          .run(t.id, user.id, t.type, t.amount_cents, t.category_id, t.parent_category_id, t.occurred_at, t.occurred_date,
            t.note, t.merchant, t.payment_method, t.client_token, t.deleted_at);
      }
      const txIds = new Set(txs.map((t) => t.id));
      const missingTx = db.prepare('SELECT id FROM transactions WHERE user_id=?').all(user.id).filter((r) => !txIds.has(r.id));
      for (const t of missingTx) db.prepare('UPDATE transactions SET deleted_at=?, updated_at=? WHERE id=?').run(nowIso(), nowIso(), t.id);
      const missingCats = db.prepare('SELECT * FROM categories WHERE user_id=?').all(user.id).filter((r) => !catIds.has(r.id));
      for (const c of missingCats.filter((c) => c.parent_id)) db.prepare('DELETE FROM categories WHERE id=?').run(c.id);
      for (const c of missingCats.filter((c) => !c.parent_id)) db.prepare('DELETE FROM categories WHERE id=?').run(c.id);
      recalcUsage(user.id);
      const revision = bumpRevision(user.id);
      db.exec('COMMIT');
      return send(res, 200, { ok: true, revision });
    } catch (e) { db.exec('ROLLBACK'); throw e; }
  }

  throw httpError(404, 'NOT_FOUND', '接口不存在');
}

/* ---------------- 静态资源 ---------------- */
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' };
function serveStatic(req, res, url) {
  let path = url.pathname === '/' ? '/index.html' : url.pathname;
  path = normalize(path).replace(/^([/\\])+/, '');
  const file = join(PUBLIC_DIR, path);
  if (!file.startsWith(PUBLIC_DIR) || !existsSync(file) || !statSync(file).isFile()) {
    const index = join(PUBLIC_DIR, 'index.html');
    res.writeHead(200, { 'content-type': MIME['.html'], 'cache-control': 'no-store' });
    return createReadStream(index).pipe(res);
  }
  res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream', 'cache-control': extname(file) === '.html' ? 'no-store' : 'no-cache' });
  createReadStream(file).pipe(res);
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    if (url.pathname.startsWith('/api/')) return await handleApi(req, res, url);
    if (!['GET', 'HEAD'].includes(req.method)) throw httpError(405, 'METHOD_NOT_ALLOWED', '方法不允许');
    return serveStatic(req, res, url);
  } catch (e) {
    return sendError(res, e);
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Nano Ledger listening on http://${HOST}:${PORT}`);
  console.log(`SQLite: ${DB_PATH}`);
});
