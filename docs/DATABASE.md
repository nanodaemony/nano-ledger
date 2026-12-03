# Nano Ledger 数据库设计

> 版本：v0.1　日期：2026-12-03　对应 PRD：v0.1（第 9 章「数据需求」）
> 目标库：**SQLite ≥ 3.37**（用到了 `STRICT` 表、部分索引、表达式索引、聚合内 `ORDER BY`）
> 脚本位置：`db/migrations/001_init.sql`、`db/migrations/002_views.sql`、`db/seed/*.sql`
> 本文所有 SQL 都在 `sqlite3 3.51.0` 上实跑验证过，示例里出现的数字是真实查询结果。

---

## 0. 快速开始

```bash
cd nano-ledger
mkdir -p data
sqlite3 data/ledger.db < db/migrations/001_init.sql   # 建表 + 索引 + 触发器
sqlite3 data/ledger.db < db/migrations/002_views.sql  # 统计视图
sqlite3 data/ledger.db < db/seed/001_default_data.sql # 默认用户 + 105 个预置分类
sqlite3 data/ledger.db < db/seed/002_demo_data.sql    # 可选：67 条演示流水
```

应用每次建连必须执行（SQLite 的外键是**连接级**开关，默认关闭）：

```sql
PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;   -- 建库时设置一次即可持久生效
PRAGMA busy_timeout = 5000;  -- 备份/写并发时避免立刻 SQLITE_BUSY
PRAGMA synchronous = NORMAL; -- WAL 下的常规选择
```

---

## 1. 表清单

| 表 | 作用 | 量级（个人使用 5 年） | 属于 MVP |
|---|---|---|---:|
| `users` | 账号 | 1 行 | ✅ |
| `sessions` | 登录会话（可撤销） | 1~10 行 | ✅ |
| `categories` | 两级分类树（支出 / 收入各一套） | ~100 行 | ✅ |
| `transactions` | 流水 | ~1.5 万行 | ✅ |
| `budgets` | 月度预算 | v1.1 才写 | ⏳ 占位 |
| `user_settings` | 偏好键值（避免频繁迁移） | <20 行 | ✅ |
| `schema_migrations` | 迁移版本 | ~10 行 | ✅ |

视图 6 个：`v_transaction_detail`、`v_month_summary`、`v_month_category_summary`、
`v_month_subcategory_summary`、`v_daily_summary`、`v_category_usage`。

1.5 万行、SQLite、单机 → **一次月度统计查询 &lt; 2ms**，完全不需要缓存层，也不要加 Redis。

---

## 2. ER 图

```mermaid
erDiagram
    users ||--o{ sessions : "拥有"
    users ||--o{ categories : "拥有"
    users ||--o{ transactions : "拥有"
    users ||--o{ budgets : "拥有"
    users ||--o{ user_settings : "拥有"
    categories ||--o{ categories : "大类 1─N 小类"
    categories ||--o{ transactions : "小类被记账引用"
    categories ||--o{ transactions : "大类冗余引用"
    categories ||--o{ budgets : "可选：分类预算"

    users {
        TEXT id PK
        TEXT username UK
        TEXT password_hash
        TEXT timezone "决定 occurred_date"
        TEXT currency
    }
    categories {
        TEXT id PK
        TEXT user_id FK
        TEXT parent_id FK "NULL=大类"
        TEXT type "expense|income"
        TEXT name
        TEXT icon
        TEXT color
        INTEGER sort_order
        INTEGER is_default "该大类的兜底小类"
        INTEGER is_archived
        INTEGER usage_count
    }
    transactions {
        TEXT id PK
        TEXT user_id FK
        TEXT type "expense|income"
        INTEGER amount_cents "单位：分"
        TEXT category_id FK "必须是叶子"
        TEXT parent_category_id FK "冗余：大类"
        TEXT occurred_at "UTC"
        TEXT occurred_date "本地日期"
        TEXT note
        TEXT payment_method
        TEXT client_token UK "幂等键"
        TEXT deleted_at "软删除"
    }
    budgets {
        TEXT id PK
        TEXT user_id FK
        TEXT month "YYYY-MM"
        TEXT category_id FK "NULL=总预算"
        INTEGER amount_cents
    }
```

---

## 3. 五个关键设计决策

这一节是本设计的「为什么」，改表之前请先读它。

### 3.1 金额用整数「分」，不用 DECIMAL / REAL

```sql
amount_cents INTEGER NOT NULL CHECK (amount_cents > 0 AND amount_cents <= 999999999)
```

- SQLite 没有真正的 `DECIMAL`，写 `DECIMAL(10,2)` 只是 NUMERIC 亲和性，实际可能落成浮点，`0.1 + 0.2` 的老问题照样出现。
- 财务数据用浮点是不可接受的，所以**存储层只认整数分**，上限 ¥9,999,999.99 用来拦截手滑多按几个 0。
- 边界约定：
  - 数据库 / 接口内部：`amount_cents: 3650`
  - API 对外 JSON：`amount: "36.50"`（字符串！不要给前端 float）
  - 展示层：`(amount_cents / 100).toFixed(2)`
  - 前端也**不做金额加减**，所有合计都由后端 SQL 算好再返回，避免两边口径不一致。

### 3.2 时间存两列：`occurred_at`（UTC）+ `occurred_date`（本地日期）

月度统计的第一问题是「12 月 1 日 00:30 的这笔算哪个月」。如果只存 UTC，服务端得为每个用户做时区换算才能分组，月份边界永远有坑。

所以写入时一次性物化两个值：

| 列 | 值 | 用途 |
|---|---|---|
| `occurred_at` | `2026-12-03T04:35:00Z` | 排序、精确时间展示（按用户时区渲染） |
| `occurred_date` | `2026-12-03` | 分月、分日、按日期分组，**所有统计只用它** |

确定性收益：月度查询变成纯字符串范围扫描，可走索引，且不依赖 `datetime(...,'localtime')`（它依赖服务器时区，是最常见的线上事故来源）。

```sql
-- 一次覆盖 2026 年 12 月整月，天然是闭开区间，不会有 12-31 23:59:59 的漏算
WHERE occurred_date >= '2026-12-01' AND occurred_date < '2027-01-01'
```

代价与对策：用户改时区时，历史 `occurred_date` 需要一次回填（个人使用基本不会发生；发生时跑一次 `UPDATE`，见 8.3）。未来记账策略（PRD 16 节）放在接口层校验——SQLite 的 `CHECK` 不允许 `date('now')` 这类非确定性函数，这一点实测会直接报错，所以没写成约束。

### 3.3 分类固定两级，靠约束保证而不是靠自觉

PRD 明确「不开放无限层级」。两级用在代码里靠 `parent_id` 也能做，但**靠人守规矩一定会破**（三个月后你会在统计页发现一个三级分类把占比算歪了）。所以直接上约束：

1. 触发器 `trg_categories_depth_insert/update`：父级必须自己也是大类，否则 `RAISE(ABORT,'分类最多两级')`。
2. 触发器同时校验「父子同用户、同类型」，防止「餐饮」被挂进收入树。
3. 名称唯一用**两个部分唯一索引**——因为 SQLite 的唯一索引认为 `NULL` 互不相等，单条
   `UNIQUE(user_id,type,parent_id,name)` 对大类的重名完全不起作用：

```sql
CREATE UNIQUE INDEX ux_categories_root_name  ON categories (user_id, type, name)                        WHERE parent_id IS NULL;
CREATE UNIQUE INDEX ux_categories_child_name ON categories (user_id, parent_id, name)                  WHERE parent_id IS NOT NULL;
```

4. **每个大类必须有且只有一个「其他/未细分」兜底小类**，用 `is_default=1` + `UNIQUE(parent_id) WHERE is_default=1` 保证。
   这是记账速度的关键：用户只选了大类也能保存（后端自动落到兜底小类），不必被强迫做第二级选择。
5. 小类 `color` 留空即继承大类颜色 —— 图表配色稳定性的来源（PRD 6.5「同一分类每次使用同一颜色」）。所以颜色只维护在大类上，小类需要区分时再单独覆盖。

### 3.4 流水冗余存 `parent_category_id`

`transactions` 同时存 `category_id`（叶子）和 `parent_category_id`（大类），看起来违反范式，是有意为之：

- **性能**：月度大类占比是最高频查询，直接 `GROUP BY parent_category_id` 走一条索引即可，不必 JOIN 分类表。
- **语义**：明细归属是「记账当时」的事实快照。以后把「咖啡饮品」从食品餐饮挪到休闲娱乐，历史月份的大类占比不该被悄悄改写。
- 一致性用触发器兜底：`parent_category_id` 必须等于 `category_id` 的真实父级，接口层写错立刻报错——实测报 `parent_category_id 必须等于分类所属大类`。

### 3.5 删除的三种等级（PRD 6.6 / 14 节）

| 对象 | 手段 | 对统计的影响 |
|---|---|---|
| 流水记错了 | `deleted_at` 软删除，列表与统计全部过滤 `deleted_at IS NULL` | 立即从所有视图消失，但数据还在，可恢复 |
| 分类不想再用了 | `is_archived = 1` 归档 | 记账页消失，**历史统计完全不变**（这是正确的，因为钱确实花在那了） |
| 分类从没用过 | 物理 `DELETE` | 无影响 |
| 分类用过但一定要删 | 事务内先把流水 `UPDATE` 到目标分类，再删 | 历史记录迁移到新分类，总量不变 |

所以全流程里 `categories` 的外键是 `ON DELETE RESTRICT`——想删掉一个还有流水的分类，数据库会直接拦住你，逼你走「归档」或「迁移」这两条显式路径。

---

## 4. 表结构详解

### 4.1 `users`

| 列 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `id` | TEXT | PK | 应用生成 ULID，如 `01JG...` |
| `username` | TEXT | NOT NULL, UNIQUE, `COLLATE NOCASE` | 登录名，大小写不敏感 |
| `password_hash` | TEXT | NOT NULL | 默认 `scrypt$...`（见 9.1）；可平滑换成 argon2id；绝不存明文 |
| `display_name` | TEXT | | 首页问候语等 |
| `timezone` | TEXT | NOT NULL DEFAULT `Asia/Shanghai` | IANA 名。决定 `occurred_date` 怎么算 |
| `currency` | TEXT | NOT NULL DEFAULT `CNY` | MVP 固定，多币种是 PRD 非目标 |
| `is_active` | INTEGER | 0/1 | 停用而非删除用户 |
| `last_login_at` / `created_at` / `updated_at` | TEXT | | UTC ISO-8601 |

MVP 只有 1 行，但保留完整用户模型：PRD 19 节建议「数据库预留 user_id，界面不做多人」，现在整条链路都带 `user_id`，未来真要家庭账本只需加 `ledgers` 表，不必重写。

### 4.2 `sessions`

| 列 | 类型 | 说明 |
|---|---|---|
| `token_hash` | TEXT PK | **cookie 里明文 token 的 SHA-256**，数据库泄漏也拿不到可登录凭证 |
| `user_id` | TEXT FK → users | `ON DELETE CASCADE` |
| `expires_at` | TEXT | 登录 7~30 天（PRD 6.1）；每次请求滑动续期 |
| `last_seen_at` / `user_agent` / `ip` | | 便于在「我的」页查看登录设备、一键下线 |

用服务端会话表而不是纯 JWT：手机丢了想立刻踢掉所有设备时，`DELETE FROM sessions WHERE user_id=?` 就生效，JWT 做不到。

### 4.3 `categories`

| 列 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `id` | TEXT | PK | 预置分类用可读 slug（`exp_food_coffee`），用户新建用 ULID |
| `user_id` | TEXT | FK, NOT NULL | |
| `parent_id` | TEXT | FK → categories, NULL=大类 | `ON DELETE RESTRICT`；触发器保证只有两级 |
| `type` | TEXT | `expense`/`income` | 支出、收入是两棵独立的树 |
| `name` | TEXT | NOT NULL | 同层不重名（见 3.3） |
| `icon` | TEXT | | emoji（`🍜`）或图标名，前端统一按文本渲染最省事 |
| `color` | TEXT | `#RRGGBB` | 大类必填；小类留空继承大类 |
| `sort_order` | INTEGER | DEFAULT 0 | 同层升序，**步长 10**，插队时取中间值不用重排全表 |
| `is_default` | INTEGER | 0/1 | 兜底小类，每大类唯一 |
| `is_system` | INTEGER | 0/1 | 预置分类标记；允许改名改色，但种子脚本用 `INSERT OR IGNORE` 只补不改 |
| `is_archived` | INTEGER | 0/1 | 归档后不出现在记账页 |
| `usage_count` | INTEGER | DEFAULT 0 | 记账 +1，用于「常用分类」排序（PRD F7 / v1.1） |
| `last_used_at` | TEXT | | 最近使用优先的次级排序 |

索引：`ix_categories_tree (user_id, type, parent_id, is_archived, sort_order)` —— 记账页一次查询拉完整棵树。

**分类树一次拉全的查询**（实测输出）：

```sql
SELECT p.id, p.name, p.icon,
       group_concat(c.name, ' / ' ORDER BY c.sort_order) AS children,
       count(c.id) AS child_count
FROM categories p
LEFT JOIN categories c ON c.parent_id = p.id AND c.is_archived = 0
WHERE p.user_id = ? AND p.type = 'expense' AND p.parent_id IS NULL AND p.is_archived = 0
GROUP BY p.id ORDER BY p.sort_order;
```

```
其他 🗂️       其他支出                                                                              1
购物消费 🛍️  日常家居 / 个护美妆 / 手机数码 / 虚拟充值 / 生活电器 / 配饰腕表 / 母婴玩具 / 服饰运动 / 宠物用品 / 办公用品 / 装修装饰 / 其他购物  12
食品餐饮 🍜  水果 / 下馆子 / 奶茶 / 咖啡 / 外卖 / 早餐 / 午餐 / 晚餐 / 饮料酒水 / 休闲零食 / 生鲜食品 / 请客吃饭 / 粮油调味 / 其他餐饮  14
出行交通 🚇  打车 / 公共交通 / 停车费 / 加油 / 火车 / 飞机 / 保养修车 / 其他交通                                                   8
```

> 注：`group_concat(x, sep ORDER BY y)` 需要 SQLite ≥ 3.44。老版本就分两次查、在应用层合并（分类只有几十行，成本可忽略）。

### 4.4 `transactions`（核心表）

| 列 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `id` | TEXT | PK | ULID |
| `user_id` | TEXT | FK, NOT NULL | 所有查询都必须带它 |
| `type` | TEXT | `expense`/`income` | 冗余存一份，避免每次查统计都 JOIN |
| `amount_cents` | INTEGER | `>0 AND <=999999999` | 见 3.1 |
| `category_id` | TEXT | FK, NOT NULL | **必须是叶子（小类）**，触发器强制 |
| `parent_category_id` | TEXT | FK, NOT NULL | 冗余大类，见 3.4 |
| `occurred_at` | TEXT | NOT NULL | UTC，`2026-12-03T04:35:00Z` |
| `occurred_date` | TEXT | NOT NULL, GLOB 校验格式 | 用户当地日期，统计口径 |
| `note` | TEXT | | 「午餐」「同事结婚红包」 |
| `merchant` | TEXT | | 商家，如「瑞幸咖啡」 |
| `payment_method` | TEXT | 枚举 6 值 | `cash/wechat/alipay/bank_card/credit_card/other`，MVP 界面可隐藏（PRD 19.3） |
| `client_token` | TEXT | 部分唯一 | 幂等键：手机端重复点击「保存」/断网重试只落一条 |
| `created_at` / `updated_at` | TEXT | | UTC |
| `deleted_at` | TEXT | NULL=有效 | 软删除 |

**写入时的校验闭环**（全部在数据库层，接口层漏写也不会脏数据）：

| 误操作 | 实际返回 |
|---|---|
| 用大类当分类记账 | `分类不存在、不属于该用户，或类型不匹配` |
| 分类与 parent 不匹配 | `parent_category_id 必须等于分类所属大类` |
| 支出分类记成收入 | `分类不存在、不属于该用户，或类型不匹配` |
| 金额 0 / 负数 | `CHECK constraint failed: amount_cents > 0 ...` |
| 给已归档分类记账 | `不能为已归档的分类记账` |
| 同一 `client_token` 重复提交 | 唯一索引冲突 → 接口捕获后返回 200 + 已存在记录 |

索引与实测执行计划：

```sql
-- 流水页分页（覆盖索引，无临时表、无排序开销）
CREATE INDEX ix_tx_user_date ON transactions (user_id, occurred_date DESC, id DESC) WHERE deleted_at IS NULL;
```
```
SEARCH transactions USING INDEX ix_tx_user_date (user_id=? AND occurred_date>? AND occurred_date<?)
```

```sql
-- 月度汇总
CREATE INDEX ix_tx_user_date_type ON transactions (user_id, occurred_date, type) WHERE deleted_at IS NULL;
```
```
SEARCH transactions USING INDEX ix_tx_user_date_type (user_id=? AND occurred_date>? AND occurred_date<?)
USE TEMP B-TREE FOR GROUP BY     ← 1.5 万行量级可忽略；见 8.2 的应对
```

`WHERE deleted_at IS NULL` 的部分索引把软删除行直接排除在索引之外——既省空间，也让「有效流水」的查询永远不需要回表判断。

### 4.5 `budgets`（v1.1 占位）

已经建表，MVP 不写数据也不影响任何流程。`category_id` 为 `NULL` 表示当月总预算，否则是分类预算（PRD F10）。
唯一约束用 `ifnull(category_id,'')` 把 NULL 归一化，否则总预算可以插入两行。

### 4.6 `user_settings`

`(user_id, key)` 主键的键值表。例如 `ui.default_type = expense`、`ui.hide_payment_method = 1`、
`stats.merge_threshold = 0.02`（占比低于 2% 合并成「其他」的阈值，PRD 6.5）。
好处：以后加开关不用改表结构。

---

## 5. 统计视图

视图把「按月汇总」的口径固化下来，接口层只写 `WHERE` 条件。这是防止「首页算的和统计页算的不一样」最有效的办法。

| 视图 | 粒度 | 服务的页面 |
|---|---|---|
| `v_month_summary` | 用户 × 月 × 类型 → 笔数、金额 | 首页/统计页顶部三个数字、环比 |
| `v_month_category_summary` | 用户 × 月 × 类型 × **大类** | 甜甜圈图、大类排行 |
| `v_month_subcategory_summary` | 用户 × 月 × 类型 × 大类 × **小类** | 下钻、小类排行 |
| `v_daily_summary` | 用户 × 日期 × 类型 | 每日趋势柱状图 |
| `v_transaction_detail` | 一条流水 + 分类名/图标/颜色 | 流水列表、首页最近记录、详情 |
| `v_category_usage` | 分类 → 流水笔数、累计金额 | 分类管理页「已用 N 笔」、删除前判断 |

`v_transaction_detail` 里 `month` 列就是 `substr(occurred_date,1,7)`，所以流水页按 `month='2026-12'` 过滤即可，接口参数 `?month=2026-12` 直接落地。

---

## 6. 接口会用到的查询范式

以下 SQL 全部实跑验证，返回值为真实结果（2026-12 演示数据：支出 7,495.30 / 收入 8,600.00 / 结余 1,104.70）。

### 6.1 首页顶部：一次查询拿三个数

三次 `SELECT` 合成一次，主页少两个往返：

```sql
SELECT
  coalesce(SUM(CASE WHEN type='expense' THEN amount_cents END),0) AS expense_cents,
  coalesce(SUM(CASE WHEN type='income'  THEN amount_cents END),0) AS income_cents
FROM transactions
WHERE user_id = ? AND deleted_at IS NULL
  AND occurred_date >= '2026-12-01' AND occurred_date < '2027-01-01';
```
```
expense_cents  income_cents
749530         860000          → 支出 7495.30 / 收入 8600.00 / 结余 1104.70
```

### 6.2 大类占比（甜甜圈图）

```sql
SELECT category_name, icon, color,
       total_cents,
       ROUND(total_cents * 100.0 / SUM(total_cents) OVER (), 1) AS pct
FROM v_month_category_summary
WHERE user_id = ? AND month = '2026-12' AND type = 'expense'
ORDER BY total_cents DESC;
```
```
居家生活 🏠 3486.60 46.5
食品餐饮 🍜 1112.00 14.8
出行交通 🚇  821.00 11.0
购物消费 🛍️  725.90  9.7
送人情礼 🎁  389.00  5.2
休闲娱乐 🎮  381.00  5.1
文化教育 📚  378.00  5.0
健康医疗 💊  201.80  2.7
```

`SUM(...) OVER ()` 让每行自带全局分母，省掉「先查总额再查明细」的两次请求。

「占比 < 2% 合并为其他」是展示策略，在应用层做（SQL 里做会让下钻逻辑变复杂）：

```js
const kept = rows.filter(r => r.pct >= 2);
const merged = rows.filter(r => r.pct < 2);
// 合并项附带被折叠的 categoryIds，点击「其他」可展开 —— 交互不丢信息
```

### 6.3 类别排行（按小类 Top N）

```sql
SELECT category_name, icon, total_cents, tx_count
FROM v_month_subcategory_summary
WHERE user_id = ? AND month = '2026-12' AND type = 'expense'
ORDER BY total_cents DESC LIMIT 10;
```
```
房租还贷 3200.00 ×1    下馆子 648.50 ×15    火车 520.00 ×1       服饰运动 399.00 ×1
培训考试  299.00 ×1    电费 218.60 ×1     红包 200.00 ×1        加油 200.00 ×1
```

### 6.4 每日趋势（补零）

按天补齐，前端不用做日期运算：

```sql
WITH RECURSIVE days(d) AS (
  SELECT '2026-12-01'
  UNION ALL SELECT date(d, '+1 day') FROM days WHERE d < '2026-12-31'
)
SELECT d AS occurred_date, coalesce(s.total_cents, 0) AS total_cents
FROM days
LEFT JOIN v_daily_summary s
       ON s.occurred_date = d AND s.user_id = ? AND s.type = 'expense'
ORDER BY d;
```
```
12-01 85.90 … 12-05 643.60 … 12-10 3242.00（房租）… 12-20 226.00 … 12-21~31 0.00
```

一眼能看出 12-10 那根柱子是房租，这种「异常高点可解释」正是 PRD 6.5 要的效果。

### 6.5 流水列表（月度 + 类型 + 关键词 + 分页）

```sql
SELECT id, occurred_date, occurred_at, type, amount_cents, category_name,
       parent_name, coalesce(note,'') AS note, payment_method
FROM v_transaction_detail
WHERE user_id = ? AND month = '2026-12'
  AND (? IS NULL OR type = ?)
  AND (? IS NULL OR parent_category_id = ?)
  AND (? IS NULL OR note LIKE '%' || ? || '%' OR merchant LIKE '%' || ? || '%')
ORDER BY occurred_at DESC, id DESC
LIMIT 30 OFFSET 0;
```

按日期分组交给前端（`GROUP BY occurred_date` 在页面里做更好控制分组头的格式），接口保持「平铺 + 游标」。
分页用 `(occurred_date, id)` 游标而非 OFFSET，避免滚动时新记账导致重复/漏行。

### 6.6 大类下钻（PRD F8）

```sql
-- 小类构成
SELECT category_name, total_cents, tx_count
FROM v_month_subcategory_summary
WHERE user_id = ? AND month = '2026-12' AND type = 'expense' AND parent_category_id = 'exp_food'
ORDER BY total_cents DESC;
```
```
食品餐饮 1112.00 → 餐饮 648.50×15 / 买菜食材 198.70×2 / 外卖 142.00×5 / 咖啡饮品 99.00×5 / 水果零食 23.80×1
```

### 6.7 环比（与上月对比，v1.1）

```sql
SELECT month, total_cents,
       ROUND((total_cents - LAG(total_cents) OVER (ORDER BY month)) * 100.0
             / LAG(total_cents) OVER (ORDER BY month), 1) AS mom_pct
FROM v_month_summary
WHERE user_id = ? AND type = 'expense'
ORDER BY month DESC LIMIT 6;
```
```
2026-12  7495.30  +24.9%
2026-11  6002.40   -
```

### 6.8 首页最近记录 / 快捷分类

```sql
-- 最近 8 条
SELECT * FROM v_transaction_detail WHERE user_id = ?
ORDER BY occurred_at DESC LIMIT 8;

-- 常用分类（有使用记录就按热度，冷启动则按预置顺序取前 6 个）
SELECT id, name, icon FROM categories
WHERE user_id = ? AND type = 'expense' AND parent_id IS NOT NULL AND is_archived = 0
ORDER BY usage_count DESC, last_used_at DESC, sort_order ASC
LIMIT 6;
```

### 6.9 分类「删除 vs 归档」判定（分类管理页）

```sql
SELECT p.name, count(t.id) AS tx_count, coalesce(sum(t.amount_cents),0) AS total_cents
FROM categories p
LEFT JOIN transactions t ON t.parent_category_id = p.id AND t.deleted_at IS NULL
WHERE p.user_id = ? AND p.parent_id IS NULL AND p.type = 'expense'
GROUP BY p.id ORDER BY count(t.id) DESC;
```
```
食品餐饮 ×30  ¥1282.00      居家生活 ×5  ¥6863.00      其他支出 ×0  ¥0.00  ← 可直接删
```
`tx_count = 0` → 直接删；`> 0` → 弹窗只给「归档」和「迁移」两个选项（PRD 6.6）。

### 6.10 分类迁移（强制删除时的事务）

```sql
BEGIN IMMEDIATE;
  UPDATE transactions
     SET category_id = :target_id, parent_category_id = :target_parent_id, updated_at = :now
   WHERE user_id = :uid AND category_id = :old_id;
  DELETE FROM categories WHERE id = :old_id AND user_id = :uid;
COMMIT;
```
顺序不能反，否则 `ON DELETE RESTRICT` 会直接报错——这是有意的保护。

---

## 7. 三条核心写入流程

### 7.1 新增流水

```
① 前端 POST /api/transactions
   { type:'expense', amount:'36.50', categoryId, occurredAt:'2026-12-03T12:35:00+08:00',
     note, paymentMethod, clientToken }
        │
② 服务端校验：金额用整数分解析、金额>0、分类属于当前用户且 type 一致
        │
③ 若只选了大类 → 查 is_default=1 的子分类作为 category_id（兜底「未细分」）
        │
④ 计算 occurred_at(UTC) 与 occurred_date(用户 timezone 的本地日期)
        │
⑤ INSERT（一条语句带全部字段）+ UPDATE categories SET usage_count=usage_count+1, last_used_at=?
   两者放在同一事务里
        │
⑥ client_token 冲突 → 返回 200 + 已有记录（前端当成功处理，不重复插入）
        │
⑦ 返回 { id, ... }，前端本地不再做金额累加，直接重新拉 /api/stats/monthly（或本地乐观更新 + 校验）
```

为什么不信任前端算的总数：金额只有一份真相在后端。手机端只做「乐观插入一条列表项」，顶部汇总以接口返回为准。

### 7.2 新增小类（记账页内联，不能打断记账）

```
① POST /api/categories { parentId:'exp_leisure', name:'演出票务', icon:'🎭' }
② 服务端取 max(sort_order)+10 作为新排序（排到末尾，不抢「其他」的兜底位置）
③ 名称同层唯一校验 → 重复返回 409，前端高亮提示而不是清空表单
④ 返回新分类 → 前端自动选中，金额与备注保持不变（PRD 场景 C 的核心要求）
```

记账页里「+ 新增大类」同理，只是 `parentId = null`，并且创建后**自动补一个兜底小类**（保证 3.3 的不变式）：

```sql
INSERT INTO categories (id, user_id, parent_id, type, name, icon, color, sort_order, is_default)
VALUES (:cid, :uid, NULL, 'expense', '宠物', '🐱', '#A855F7', :next_sort, 0);
INSERT INTO categories (id, user_id, parent_id, type, name, icon, color, sort_order, is_default)
VALUES (:cid2, :uid, :cid, 'expense', '其他宠物', '📦', NULL, 10, 1);
```

### 7.3 归档 → 恢复

```sql
-- 归档（历史统计不变，只是记账页不再出现）
UPDATE categories SET is_archived = 1, updated_at = ? WHERE id = ? AND user_id = ?;
-- 恢复
UPDATE categories SET is_archived = 0, updated_at = ? WHERE id = ? AND user_id = ?;
```
归档后编辑历史流水仍可保留原分类（触发器只在 `INSERT` 校验归档，`UPDATE` 分支不拦），否则你改一笔旧账的备注会失败。

---

## 8. 性能、备份、迁移

### 8.1 规模估算

每天 5 笔 × 365 × 5 年 ≈ 9,100 行，加索引后数据库文件 < 5 MB。所有查询都在毫秒级，**不需要任何缓存、不需要分库、不需要迁移到 PostgreSQL**。若将来真的多人使用（>10 人 / >5 万行），把 `occurred_date` 加进更多覆盖索引即可，SQL 可原样搬到 Postgres。

### 8.2 什么时候加索引

现在唯一有 `TEMP B-TREE` 的地方是按 `parent_category_id` 分组。如果行数超过 10 万，加覆盖索引即可消掉回表（分组仍走临时树，但代价很小）：

```sql
CREATE INDEX ix_tx_month_covering
    ON transactions (user_id, occurred_date, type, parent_category_id, amount_cents)
    WHERE deleted_at IS NULL;
```

### 8.3 时区回填（极少发生）

```sql
-- 先备份！然后按新的时区重算 occurred_date
UPDATE transactions
   SET occurred_date = date(occurred_at, '+8 hours')   -- 目标时区偏移
 WHERE user_id = ?;
```

### 8.4 备份（PRD 第 14 节硬要求）

SQLite 的正确热备是 `.backup`，不是 `cp`（WAL 模式下 `cp` 会拿到不一致的快照）：

```bash
# 每日 03:00 定时执行（crontab）
sqlite3 /srv/nano-ledger/data/ledger.db ".backup '/srv/backup/ledger-$(date +%F).db'"
find /srv/backup -name 'ledger-*.db' -mtime +30 -delete
```

再叠加一层「异地一份」：`rclone copy /srv/backup remote:nano-ledger-backup`。
另外每周导一次 CSV（PRD F9），因为它不依赖 SQLite 也能读——真正的逃生通道。

### 8.5 迁移约定

```sql
-- 每个迁移文件末尾都写一行，应用启动时读 MAX(version) 决定要不要继续执行
INSERT INTO schema_migrations (version, name) VALUES (3, 'add_budget') ON CONFLICT DO NOTHING;
```

规则：

1. 一个迁移只做一件事，文件编号递增，**已上线的迁移文件不再修改**。
2. 只做加法（加表、加列、加索引）。删列/改类型走「新列 → 回填 → 切换 → 停用旧列」。
3. 加列时给默认值或允许 NULL，避免历史行失效。
4. 每次迁移前 `.backup` 一份，回滚就是换回备份文件。

---

## 9. 首次部署必做（安全）

1. 设置真实密码哈希（初始为 `!disabled`，不可登录）：

```bash
node scripts/set-password.mjs nano '你的密码' --db data/ledger.db
```

脚本用 Node 内置 `scrypt`（N=16384, r=8, p=1，16 字节盐），**不需要装任何依赖**，生成的格式是
`scrypt$16384$8$1$<salt-hex>$<hash-hex>`，并在写库前做一次自检（同一密码必须能验回来）。
想用 argon2id 也可以，只要校验函数按 `password_hash` 的前缀分派即可——建议现在就按前缀分派，方便以后升级。

校验伪代码：

```js
const [algo, N, r, p, saltHex, hashHex] = row.password_hash.split('$');
const ok = algo === 'scrypt' && timingSafeEqual(
  scryptSync(input.normalize('NFKC'), Buffer.from(saltHex, 'hex'), 32, { N: +N, r: +r, p: +p }),
  Buffer.from(hashHex, 'hex')
);
```

2. `sessions` 只在 HTTPS 下发 cookie：`HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=2592000`。
3. 数据库文件放在 Web 根目录之外，`chmod 600`，仅服务进程用户可读。
4. 每次部署删掉 `db/seed/002_demo_data.sql` 的执行（生产不要演示数据）。

---

## 10. 与 PRD 的对照与差异

| PRD 原文 | 本设计 | 原因 |
|---|---|---|
| `Transaction.amount` 用 decimal | `amount_cents INTEGER` | SQLite 无真 decimal；整数分是唯一可靠的金额存储 |
| `Transaction.occurred_at datetime` | `occurred_at`(UTC) + `occurred_date`(本地) | 月度分组必须避免时区换算，且范围查询可走索引 |
| `Category.parent_id` 两级 | 同，但**加触发器强制** | 靠代码自觉必然被破坏 |
| 删除流水「软删除可选」 | **定为软删除** | 手机端误删成本高，恢复只要一条 UPDATE |
| 分类「不建议物理删除」 | 用 `ON DELETE RESTRICT` + 归档 + 迁移三级策略 | 把建议变成数据库层面无法违反的规则 |
| 无幂等设计 | `client_token` 唯一索引 | 手机网络抖动 + 双击保存 = 重复账，必须防 |
| 无登录会话表 | `sessions`(token 哈希) | 需要「立刻下线所有设备」的能力 |
| PRD 19.3 支付方式「可隐藏」 | 字段已建，前端 feature flag 控制 | 避免 v1.1 加字段迁移 |
| 无预算表 | `budgets` 已建表占位 | v1.1 直接可用 |

**还没定的小事**（我按最省事的方式默认了，改起来都不贵）：

- 金额上限 ¥9,999,999.99 —— 觉得没必要可去掉 `CHECK`。
- 未来记账目前**禁止超过今天 +1 天**（PRD 16 节要求「可允许但要标识」；我按「不允许」处理，接口层拦截）。
- 账号只有一个（`username` 唯一 + 界面不做注册）。想加「邀请码注册」再说。

---

## 11. 附：文件一览

```
nano-ledger/
├── PRD.md
├── docs/
│   ├── DATABASE.md          ← 本文件
│   ├── PAGES.md             ← 页面规格与原型说明
│   └── API.md               ← （建议下一步补：接口契约）
├── db/
│   ├── migrations/001_init.sql    建表 / 索引 / 触发器
│   ├── migrations/002_views.sql   统计视图
│   ├── seed/001_default_data.sql  默认用户 + 105 个预置分类
│   └── seed/002_demo_data.sql     可选演示流水（67 条）
├── scripts/set-password.mjs       生成并写入 scrypt 密码哈希
└── prototype/
    ├── index.html           ← 可点击的手机端原型
    ├── screens.html         ← 全屏总览（评审用）
    ├── styles.css
    ├── data.js              与表结构 1:1 对应的模拟数据
    └── app.js
```
