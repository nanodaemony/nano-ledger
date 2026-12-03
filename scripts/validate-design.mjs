#!/usr/bin/env node
// 设计一致性校验：防止数据库约定、种子数据、原型数据和文档再次漂移。
// 运行：node scripts/validate-design.mjs

import { readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const failures = [];
const passes = [];
function check(name, condition, detail = '') {
  if (condition) passes.push(name);
  else failures.push(`${name}${detail ? ` → ${detail}` : ''}`);
}
function read(path) { return readFileSync(path, 'utf8'); }

const seed = read('db/seed/001_default_data.sql');
const demo = read('db/seed/002_demo_data.sql');
const protoData = read('prototype/data.js');
const databaseDoc = read('docs/DATABASE.md');

// 1. seed 不应污染 schema_migrations。否则 MAX(version) 会让未来迁移被跳过。
check(
  'seed 不写入 schema_migrations',
  !/INSERT\s+INTO\s+schema_migrations/i.test(seed)
);

// 2. occurred_at 统一 UTC Z。演示数据与原型模拟数据都必须遵守同一约定。
function localOffsetDatetimes(text) {
  return text.match(/20\d\d-\d\d-\d\dT\d\d:\d\d:\d\d[+-]\d\d:\d\d/g) || [];
}
check(
  '演示 SQL 的 occurred_at 全部为 UTC Z',
  localOffsetDatetimes(demo).length === 0,
  `${localOffsetDatetimes(demo).length} 个带时区偏移的时间`
);
check(
  '原型数据的 occurredAt/lastUsedAt 全部为 UTC Z',
  localOffsetDatetimes(protoData).length === 0,
  `${localOffsetDatetimes(protoData).length} 个带时区偏移的时间`
);

// 3. occurred_date 必须是 occurred_at 在 Asia/Shanghai 下的本地日期。
function shanghaiDate(utcIso) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(new Date(utcIso));
  const get = (type) => parts.find((p) => p.type === type).value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}
function extractRows(sql) {
  const rows = [];
  const re = /VALUES \('([^']+)'[^\n]*?'(20\d\d-\d\d-\d\dT\d\d:\d\d:\d\dZ)'[^,\n]*,\s*'(20\d\d-\d\d-\d\d)'/g;
  let m;
  while ((m = re.exec(sql))) rows.push({ id: m[1], occurredAt: m[2], occurredDate: m[3] });
  return rows;
}
const rows = extractRows(demo);
const badDates = rows.filter((r) => shanghaiDate(r.occurredAt) !== r.occurredDate);
check('演示 SQL 能识别全部 67 条流水时间', rows.length === 67, `识别 ${rows.length} 条`);
check('演示 SQL 的 occurred_date 与 UTC 时间匹配', rows.length === 67 && badDates.length === 0, badDates.map((r) => r.id).join(','));

// 4. 文档中的分类数量必须与实际种子一致。
const rootCount = (seed.match(/NULL, '(expense|income)'/g) || []).length;
const insertCount = (seed.match(/INSERT OR IGNORE INTO categories/g) || []).length;
check(
  'DATABASE.md 分类数量与实际 seed 一致',
  databaseDoc.includes(`${insertCount} 个预置分类`) || databaseDoc.includes(`${insertCount} 个分类`),
  `实际 ${insertCount} 个分类（其中 ${rootCount} 个大类）`
);

// 5. DATABASE.md 不应引用不存在的文件。
for (const file of ['docs/PAGES.md', 'docs/API.md', 'prototype/screens.html']) {
  const mentions = databaseDoc.includes(file.replace('docs/', '').replace('prototype/', ''));
  if (mentions) check(`${file} 若被文档引用则必须存在`, existsSync(file));
}

if (failures.length) {
  console.error(`FAIL ${failures.length}`);
  failures.forEach((f) => console.error('  ✗ ' + f));
  console.error(`PASS ${passes.length}`);
  process.exit(1);
}
console.log(`PASS ${passes.length} 项设计一致性检查`);
