-- =====================================================================
-- Nano Ledger · 001_init.sql
-- 基础表结构（表 / 索引 / 约束 / 触发器）
-- ---------------------------------------------------------------------
-- 目标库：SQLite >= 3.37（使用了 STRICT 表、部分索引、表达式索引）
-- 执行：  sqlite3 data/ledger.db < db/migrations/001_init.sql
-- 连接参数（应用每次建连都要设置）：
--     PRAGMA foreign_keys = ON;
--     PRAGMA journal_mode = WAL;
--     PRAGMA busy_timeout = 5000;
-- ---------------------------------------------------------------------
-- 全局约定
--   1. 主键统一 TEXT，由应用层生成 ULID（时间有序、可离线生成、便于合并备份）。
--   2. 金额统一用「分」为单位的 INTEGER（amount_cents），永不用 REAL/DECIMAL。
--      展示层做 /100 并保留两位小数；接口层用字符串 "36.50" 传输。
--   3. 时间统一 ISO-8601 字符串。*_at 字段存 UTC（形如 2026-12-03T04:35:00Z），
--      transactions.occurred_date 存「用户本地日期」（形如 2026-12-03），
--      月度统计直接按 occurred_date 做范围查询，不依赖时区函数。
--   4. 所有业务表都带 user_id，任何查询必须显式带上 user_id（数据隔离的下限）。
--   5. 业务删除：流水用软删除 deleted_at；分类用归档 is_archived。
-- =====================================================================

PRAGMA foreign_keys = ON;

-- ---------------------------------------------------------------------
-- 1. 迁移记录
-- 应用启动时比对 MAX(version)，决定是否执行后续迁移文件。
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS schema_migrations (
    version     INTEGER PRIMARY KEY,
    name        TEXT    NOT NULL,
    applied_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
) STRICT;

-- ---------------------------------------------------------------------
-- 2. 用户
-- MVP 只会有 1 行，但保留完整用户模型：未来多人 / 家庭账本无需改表。
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
    id              TEXT NOT NULL PRIMARY KEY,
    username        TEXT NOT NULL COLLATE NOCASE,          -- 登录名，大小写不敏感
    password_hash   TEXT NOT NULL,                         -- argon2id / bcrypt，禁止明文
    display_name    TEXT,
    timezone        TEXT NOT NULL DEFAULT 'Asia/Shanghai', -- IANA 时区，决定 occurred_date
    currency        TEXT NOT NULL DEFAULT 'CNY',           -- ISO-4217，MVP 固定 CNY
    is_active       INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    last_login_at   TEXT,
    created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    updated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
) STRICT;

CREATE UNIQUE INDEX IF NOT EXISTS ux_users_username ON users (username);

-- ---------------------------------------------------------------------
-- 3. 登录会话
-- 存的是 token 的 SHA-256 摘要，不是 token 明文：数据库泄漏也无法直接登录。
-- 用服务端会话表（而非纯 JWT）是为了支持「退出登录 / 全设备下线」即时生效。
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS sessions (
    token_hash      TEXT NOT NULL PRIMARY KEY,             -- sha256(raw token) 的 hex
    user_id         TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    expires_at      TEXT NOT NULL,                         -- UTC ISO-8601
    created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    last_seen_at    TEXT,
    user_agent      TEXT,
    ip              TEXT
) STRICT;

CREATE INDEX IF NOT EXISTS ix_sessions_user   ON sessions (user_id, expires_at);
CREATE INDEX IF NOT EXISTS ix_sessions_expire ON sessions (expires_at);

-- ---------------------------------------------------------------------
-- 4. 分类（固定两级：大类 parent_id IS NULL，小类 parent_id = 大类 id）
-- 支出 / 收入是两套独立的树，用 type 区分。
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS categories (
    id           TEXT NOT NULL PRIMARY KEY,
    user_id      TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    parent_id    TEXT REFERENCES categories (id) ON DELETE RESTRICT,  -- 有大类的分类不允许删大类
    type         TEXT NOT NULL CHECK (type IN ('expense', 'income')),
    name         TEXT NOT NULL,
    icon         TEXT,                                    -- emoji 或内置图标名，如 "🍜"
    color        TEXT,                                    -- #RRGGBB；小类为空时继承大类颜色
    sort_order   INTEGER NOT NULL DEFAULT 0,              -- 同层排序，步长 10 便于插入
    is_default   INTEGER NOT NULL DEFAULT 0 CHECK (is_default IN (0, 1)),
                 -- 1 = 该大类下的「其他 / 未细分」兜底小类；每个大类有且只有一个
    is_system    INTEGER NOT NULL DEFAULT 0 CHECK (is_system IN (0, 1)),
                 -- 1 = 预置分类（允许改名/改色/排序，但种子脚本会保护其 id）
    is_archived  INTEGER NOT NULL DEFAULT 0 CHECK (is_archived IN (0, 1)),
                 -- 1 = 归档：不出现在记账页，但历史流水与统计保持不变
    usage_count  INTEGER NOT NULL DEFAULT 0,              -- 记账次数，用于「常用分类」排序
    last_used_at TEXT,
    created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    updated_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    CHECK (parent_id IS NULL OR parent_id <> id)
) STRICT;

-- 常用查询：按类型取整棵分类树（记账页 / 分类管理页一次拉完）
CREATE INDEX IF NOT EXISTS ix_categories_tree
    ON categories (user_id, type, parent_id, is_archived, sort_order);

-- 名称唯一：SQLite 的唯一索引把 NULL 视为互不相等，所以大类、小类要分开建部分索引
CREATE UNIQUE INDEX IF NOT EXISTS ux_categories_root_name
    ON categories (user_id, type, name) WHERE parent_id IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS ux_categories_child_name
    ON categories (user_id, parent_id, name) WHERE parent_id IS NOT NULL;

-- 每个大类只能有一个兜底小类
CREATE UNIQUE INDEX IF NOT EXISTS ux_categories_default_per_parent
    ON categories (parent_id) WHERE is_default = 1;

-- 强制「只有两级」+「父子同类型同用户」
CREATE TRIGGER IF NOT EXISTS trg_categories_depth_insert
BEFORE INSERT ON categories
WHEN NEW.parent_id IS NOT NULL
BEGIN
    SELECT RAISE(ABORT, '分类最多两级：父级必须是大类')
    WHERE (SELECT parent_id FROM categories WHERE id = NEW.parent_id) IS NOT NULL;
    SELECT RAISE(ABORT, '父子分类必须同用户、同类型')
    WHERE NOT EXISTS (
        SELECT 1 FROM categories p
        WHERE p.id = NEW.parent_id AND p.user_id = NEW.user_id AND p.type = NEW.type
    );
    SELECT RAISE(ABORT, '只有小类才能标记为兜底小类')
    WHERE NEW.is_default = 1 AND NEW.parent_id IS NULL;
END;

CREATE TRIGGER IF NOT EXISTS trg_categories_depth_update
BEFORE UPDATE OF parent_id, type, user_id ON categories
WHEN NEW.parent_id IS NOT NULL
BEGIN
    SELECT RAISE(ABORT, '分类最多两级：父级必须是大类')
    WHERE (SELECT parent_id FROM categories WHERE id = NEW.parent_id) IS NOT NULL;
    SELECT RAISE(ABORT, '父子分类必须同用户、同类型')
    WHERE NOT EXISTS (
        SELECT 1 FROM categories p
        WHERE p.id = NEW.parent_id AND p.user_id = NEW.user_id AND p.type = NEW.type
    );
    SELECT RAISE(ABORT, '分类不能挂到自己下面')
    WHERE NEW.parent_id = NEW.id;
END;

-- 大类的 parent_id 一旦有子分类就不能改（防止树被打散）
CREATE TRIGGER IF NOT EXISTS trg_categories_no_orphan_update
BEFORE UPDATE OF parent_id ON categories
WHEN OLD.parent_id IS NOT NULL AND NEW.parent_id IS NULL
BEGIN
    SELECT RAISE(ABORT, '小类不能变成大类');
END;

-- ---------------------------------------------------------------------
-- 5. 流水（核心表）
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS transactions (
    id                  TEXT NOT NULL PRIMARY KEY,
    user_id             TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    type                TEXT NOT NULL CHECK (type IN ('expense', 'income')),

    -- 金额：正数，单位「分」，上限 ¥9,999,999.99，防误输入
    amount_cents        INTEGER NOT NULL
                        CHECK (amount_cents > 0 AND amount_cents <= 999999999),

    -- 分类：category_id 必须是「小类」（叶子），parent_category_id 冗余存大类。
    -- 冗余的价值：月度大类占比一条索引即可聚合，无需 JOIN；且分类被调整归属后，
    -- 历史流水的统计口径仍按「记账当时」的大类口径，不会悄悄改写历史。
    category_id         TEXT NOT NULL REFERENCES categories (id) ON DELETE RESTRICT,
    parent_category_id  TEXT NOT NULL REFERENCES categories (id) ON DELETE RESTRICT,

    -- 时间：occurred_at = UTC 瞬间；occurred_date = 用户本地日历日（月度统计只用它）
    occurred_at         TEXT NOT NULL CHECK (length(occurred_at) >= 19),
    occurred_date       TEXT NOT NULL CHECK (occurred_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),

    note                TEXT,
    merchant            TEXT,
    payment_method      TEXT CHECK (payment_method IS NULL OR payment_method IN
                            ('cash', 'wechat', 'alipay', 'bank_card', 'credit_card', 'other')),

    -- 幂等键：手机端重复点击「保存」/ 断网重试时，同一个 client_token 只会落一条
    client_token        TEXT,

    created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    deleted_at          TEXT                               -- 软删除，NULL = 有效
) STRICT;
-- 说明：「日期不能晚于今天」属于业务策略（PRD 16 节允许未来记账与否），
-- 且 SQLite 的 CHECK 不允许 date('now') 这类非确定性函数，因此在接口层校验。

-- 流水页：某用户按日期倒序分页
CREATE INDEX IF NOT EXISTS ix_tx_user_date
    ON transactions (user_id, occurred_date DESC, id DESC) WHERE deleted_at IS NULL;

-- 首页 / 月度汇总：月份范围 + 类型
CREATE INDEX IF NOT EXISTS ix_tx_user_date_type
    ON transactions (user_id, occurred_date, type) WHERE deleted_at IS NULL;

-- 统计页：按大类聚合
CREATE INDEX IF NOT EXISTS ix_tx_user_parent
    ON transactions (user_id, parent_category_id, occurred_date) WHERE deleted_at IS NULL;

-- 分类下钻 / 分类页流水数
CREATE INDEX IF NOT EXISTS ix_tx_user_category
    ON transactions (user_id, category_id, occurred_date) WHERE deleted_at IS NULL;

-- 备注搜索（LIKE '%关键词%' 走不到索引，个人数据量下够用；
-- 数据量上万后再引入 FTS5，见 docs/DATABASE.md 第 8 节）
CREATE UNIQUE INDEX IF NOT EXISTS ux_tx_client_token
    ON transactions (user_id, client_token) WHERE client_token IS NOT NULL;

-- 写入 / 修改时校验分类归属，防止接口层漏校验导致「餐饮」出现在收入里
CREATE TRIGGER IF NOT EXISTS trg_tx_validate_category_insert
BEFORE INSERT ON transactions
BEGIN
    SELECT RAISE(ABORT, '分类不存在、不属于该用户，或类型不匹配')
    WHERE NOT EXISTS (
        SELECT 1 FROM categories c
        WHERE c.id = NEW.category_id
          AND c.user_id = NEW.user_id
          AND c.type = NEW.type
          AND c.parent_id IS NOT NULL
    );
    SELECT RAISE(ABORT, 'parent_category_id 必须等于分类所属大类')
    WHERE (SELECT parent_id FROM categories WHERE id = NEW.category_id) IS NOT NEW.parent_category_id;
    SELECT RAISE(ABORT, '不能为已归档的分类记账')
    WHERE (SELECT is_archived FROM categories WHERE id = NEW.category_id) = 1;
END;

CREATE TRIGGER IF NOT EXISTS trg_tx_validate_category_update
BEFORE UPDATE OF category_id, parent_category_id, type, user_id ON transactions
BEGIN
    SELECT RAISE(ABORT, '分类不存在、不属于该用户，或类型不匹配')
    WHERE NOT EXISTS (
        SELECT 1 FROM categories c
        WHERE c.id = NEW.category_id
          AND c.user_id = NEW.user_id
          AND c.type = NEW.type
          AND c.parent_id IS NOT NULL
    );
    SELECT RAISE(ABORT, 'parent_category_id 必须等于分类所属大类')
    WHERE (SELECT parent_id FROM categories WHERE id = NEW.category_id) IS NOT NEW.parent_category_id;
END;

-- ---------------------------------------------------------------------
-- 6. 预算（v1.1 使用，先建表占位；MVP 不写数据也不影响其他表）
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS budgets (
    id           TEXT NOT NULL PRIMARY KEY,
    user_id      TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    month        TEXT NOT NULL CHECK (month GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]'),
    category_id  TEXT REFERENCES categories (id) ON DELETE CASCADE,  -- NULL = 当月总预算
    amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0),
    created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    updated_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
) STRICT;

-- 同一个月、同一范围只能有一条预算（用 ifnull 把 NULL 归一化后做唯一约束）
CREATE UNIQUE INDEX IF NOT EXISTS ux_budgets_scope
    ON budgets (user_id, month, ifnull(category_id, ''));

-- ---------------------------------------------------------------------
-- 7. 用户偏好（key-value，避免每加一个开关都要迁移表结构）
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS user_settings (
    user_id    TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    key        TEXT NOT NULL,
    value      TEXT,
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    PRIMARY KEY (user_id, key)
) STRICT;

INSERT INTO schema_migrations (version, name) VALUES (1, 'init')
    ON CONFLICT (version) DO NOTHING;
