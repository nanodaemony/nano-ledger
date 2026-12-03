-- =====================================================================
-- Nano Ledger · 002_views.sql
-- 统计视图：把「按月汇总」的通用口径固化为视图，
-- 让接口层只写 WHERE 条件，不重复写 GROUP BY / 软删除过滤，避免口径漂移。
-- 视图全部已排除 deleted_at 的软删除行。
-- 注意：视图本身不带月份参数，查询时自行加 occurred_date 范围条件。
-- =====================================================================

PRAGMA foreign_keys = ON;

-- ---------------------------------------------------------------------
-- 流水详情（前端拿到的「一条流水」就是这个形状）
-- 月的口径：substr(occurred_date, 1, 7)，例如 '2026-12'
-- ---------------------------------------------------------------------
DROP VIEW IF EXISTS v_transaction_detail;
CREATE VIEW v_transaction_detail AS
SELECT
    t.id,
    t.user_id,
    t.type,
    t.amount_cents,
    t.amount_cents / 100.0                       AS amount,          -- 展示用，接口仍返回 amount_cents
    t.category_id,
    c.name                                       AS category_name,
    coalesce(c.icon, p.icon)                     AS category_icon,
    t.parent_category_id,
    p.name                                       AS parent_name,
    p.icon                                       AS parent_icon,
    coalesce(c.color, p.color)                   AS color,
    substr(t.occurred_date, 1, 7)                AS month,
    t.occurred_date,
    t.occurred_at,
    t.note,
    t.merchant,
    t.payment_method,
    t.created_at,
    t.updated_at
FROM transactions t
JOIN categories c ON c.id = t.category_id
JOIN categories p ON p.id = t.parent_category_id
WHERE t.deleted_at IS NULL;

-- ---------------------------------------------------------------------
-- 月度收入 / 支出 / 结余（首页顶部三个数字 + 统计页三张卡）
-- ---------------------------------------------------------------------
DROP VIEW IF EXISTS v_month_summary;
CREATE VIEW v_month_summary AS
SELECT
    user_id,
    substr(occurred_date, 1, 7) AS month,
    type,
    COUNT(*)                    AS tx_count,
    SUM(amount_cents)           AS total_cents
FROM transactions
WHERE deleted_at IS NULL
GROUP BY user_id, month, type;

-- ---------------------------------------------------------------------
-- 月度大类汇总（甜甜圈图 / 排行列表的数据源）
-- ---------------------------------------------------------------------
DROP VIEW IF EXISTS v_month_category_summary;
CREATE VIEW v_month_category_summary AS
SELECT
    t.user_id,
    substr(t.occurred_date, 1, 7) AS month,
    t.type,
    t.parent_category_id          AS category_id,
    p.name                        AS category_name,
    p.icon                        AS icon,
    p.color                       AS color,
    p.sort_order                  AS sort_order,
    COUNT(*)                      AS tx_count,
    SUM(t.amount_cents)           AS total_cents
FROM transactions t
JOIN categories p ON p.id = t.parent_category_id
WHERE t.deleted_at IS NULL
GROUP BY t.user_id, month, t.type, t.parent_category_id;

-- ---------------------------------------------------------------------
-- 月度小类汇总（大类下钻后的构成）
-- ---------------------------------------------------------------------
DROP VIEW IF EXISTS v_month_subcategory_summary;
CREATE VIEW v_month_subcategory_summary AS
SELECT
    t.user_id,
    substr(t.occurred_date, 1, 7) AS month,
    t.type,
    t.parent_category_id          AS parent_category_id,
    t.category_id                 AS category_id,
    c.name                        AS category_name,
    c.icon                        AS icon,
    COUNT(*)                      AS tx_count,
    SUM(t.amount_cents)           AS total_cents
FROM transactions t
JOIN categories c ON c.id = t.category_id
WHERE t.deleted_at IS NULL
GROUP BY t.user_id, month, t.type, t.parent_category_id, t.category_id;

-- ---------------------------------------------------------------------
-- 每日汇总（每日趋势柱状图；只返回有记账的日期，
-- 空白日期由接口层按当月天数补 0，避免前端做日期运算）
-- ---------------------------------------------------------------------
DROP VIEW IF EXISTS v_daily_summary;
CREATE VIEW v_daily_summary AS
SELECT
    user_id,
    occurred_date,
    substr(occurred_date, 1, 7) AS month,
    type,
    COUNT(*)                    AS tx_count,
    SUM(amount_cents)           AS total_cents
FROM transactions
WHERE deleted_at IS NULL
GROUP BY user_id, occurred_date, type;

-- ---------------------------------------------------------------------
-- 分类使用情况（分类管理页显示「已用 N 笔」；决定归档还是可删除）
-- ---------------------------------------------------------------------
DROP VIEW IF EXISTS v_category_usage;
CREATE VIEW v_category_usage AS
SELECT
    c.id              AS category_id,
    c.user_id,
    c.parent_id,
    COUNT(t.id)       AS tx_count,
    SUM(CASE WHEN t.deleted_at IS NULL THEN t.amount_cents ELSE 0 END) AS total_cents
FROM categories c
LEFT JOIN transactions t ON t.category_id = c.id
GROUP BY c.id;

INSERT INTO schema_migrations (version, name) VALUES (2, 'views')
    ON CONFLICT (version) DO NOTHING;
