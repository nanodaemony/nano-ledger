-- =====================================================================
-- Nano Ledger · seed/001_default_data.sql
-- 初始化：默认用户 + 预置分类（支出 9 个大类 / 收入 5 个大类，共 105 个分类）
-- 可重复执行（INSERT OR IGNORE），不会覆盖你后来改过的名字、颜色、排序。
-- 执行：sqlite3 data/ledger.db < db/seed/001_default_data.sql
-- ⚠️ 首次部署后请立刻改掉默认口令，见 docs/DATABASE.md 第 9 节。
-- =====================================================================

PRAGMA foreign_keys = ON;

-- ---------------------------------------------------------------------
-- 默认用户（单人使用）。password_hash 初始为不可登录的占位值，
-- 必须用 CLI/接口设置为真实 argon2id 哈希后才能登录。
-- ---------------------------------------------------------------------
INSERT INTO users (id, username, password_hash, display_name, timezone, currency)
VALUES ('usr_me', 'nano', '!disabled', 'nano', 'Asia/Shanghai', 'CNY')
    ON CONFLICT (id) DO NOTHING;

-- ---------------------------------------------------------------------
-- 支出分类（按参考 App 截图整理）
-- 约定：小类 id = 大类 id 后缀 + 语义后缀；is_default=1 的是兜底小类
-- ---------------------------------------------------------------------
-- 其他
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_other', 'usr_me', NULL, 'expense', '其他', '🗂️', '#94A3B8', 10, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_other_uncat', 'usr_me', 'exp_other', 'expense', '其他支出', '📦', NULL, 10, 1, 1);

-- 购物消费
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_shopping', 'usr_me', NULL, 'expense', '购物消费', '🛍️', '#F59E0B', 20, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_shopping_daily_home', 'usr_me', 'exp_shopping', 'expense', '日常家居', '🏠', NULL, 10, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_shopping_beauty', 'usr_me', 'exp_shopping', 'expense', '个护美妆', '💄', NULL, 20, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_shopping_digital', 'usr_me', 'exp_shopping', 'expense', '手机数码', '📱', NULL, 30, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_shopping_virtual', 'usr_me', 'exp_shopping', 'expense', '虚拟充值', '💳', NULL, 40, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_shopping_appliance', 'usr_me', 'exp_shopping', 'expense', '生活电器', '🔌', NULL, 50, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_shopping_watch', 'usr_me', 'exp_shopping', 'expense', '配饰腕表', '⌚', NULL, 60, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_shopping_baby', 'usr_me', 'exp_shopping', 'expense', '母婴玩具', '🍼', NULL, 70, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_shopping_clothing', 'usr_me', 'exp_shopping', 'expense', '服饰运动', '👟', NULL, 80, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_shopping_pet', 'usr_me', 'exp_shopping', 'expense', '宠物用品', '🐾', NULL, 90, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_shopping_office', 'usr_me', 'exp_shopping', 'expense', '办公用品', '🗂️', NULL, 100, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_shopping_renovation', 'usr_me', 'exp_shopping', 'expense', '装修装饰', '🛠️', NULL, 110, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_shopping_other', 'usr_me', 'exp_shopping', 'expense', '其他购物', '📦', NULL, 120, 1, 1);

-- 食品餐饮
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_food', 'usr_me', NULL, 'expense', '食品餐饮', '🍜', '#EF4444', 30, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_food_fruit', 'usr_me', 'exp_food', 'expense', '水果', '🍎', NULL, 10, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_food_dining', 'usr_me', 'exp_food', 'expense', '下馆子', '🍽️', NULL, 20, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_food_milktea', 'usr_me', 'exp_food', 'expense', '奶茶', '🧋', NULL, 30, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_food_coffee', 'usr_me', 'exp_food', 'expense', '咖啡', '☕', NULL, 40, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_food_takeout', 'usr_me', 'exp_food', 'expense', '外卖', '🥡', NULL, 50, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_food_breakfast', 'usr_me', 'exp_food', 'expense', '早餐', '🍳', NULL, 60, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_food_lunch', 'usr_me', 'exp_food', 'expense', '午餐', '🍱', NULL, 70, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_food_dinner', 'usr_me', 'exp_food', 'expense', '晚餐', '🍲', NULL, 80, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_food_drink', 'usr_me', 'exp_food', 'expense', '饮料酒水', '🥤', NULL, 90, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_food_snack', 'usr_me', 'exp_food', 'expense', '休闲零食', '🍿', NULL, 100, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_food_grocery', 'usr_me', 'exp_food', 'expense', '生鲜食品', '🥬', NULL, 110, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_food_treat', 'usr_me', 'exp_food', 'expense', '请客吃饭', '🥂', NULL, 120, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_food_seasoning', 'usr_me', 'exp_food', 'expense', '粮油调味', '🧂', NULL, 130, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_food_other', 'usr_me', 'exp_food', 'expense', '其他餐饮', '📦', NULL, 140, 1, 1);

-- 出行交通
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_transport', 'usr_me', NULL, 'expense', '出行交通', '🚇', '#3B82F6', 40, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_transport_taxi', 'usr_me', 'exp_transport', 'expense', '打车', '🚕', NULL, 10, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_transport_public', 'usr_me', 'exp_transport', 'expense', '公共交通', '🚌', NULL, 20, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_transport_parking', 'usr_me', 'exp_transport', 'expense', '停车费', '🅿️', NULL, 30, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_transport_fuel', 'usr_me', 'exp_transport', 'expense', '加油', '⛽', NULL, 40, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_transport_train', 'usr_me', 'exp_transport', 'expense', '火车', '🚄', NULL, 50, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_transport_flight', 'usr_me', 'exp_transport', 'expense', '飞机', '✈️', NULL, 60, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_transport_maintain', 'usr_me', 'exp_transport', 'expense', '保养修车', '🔧', NULL, 70, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_transport_other', 'usr_me', 'exp_transport', 'expense', '其他交通', '📦', NULL, 80, 1, 1);

-- 休闲娱乐
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_leisure', 'usr_me', NULL, 'expense', '休闲娱乐', '🎮', '#8B5CF6', 50, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_leisure_travel', 'usr_me', 'exp_leisure', 'expense', '旅游度假', '✈️', NULL, 10, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_leisure_movie', 'usr_me', 'exp_leisure', 'expense', '电影唱歌', '🎬', NULL, 20, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_leisure_fitness', 'usr_me', 'exp_leisure', 'expense', '运动健身', '🏋️', NULL, 30, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_leisure_massage', 'usr_me', 'exp_leisure', 'expense', '足浴按摩', '🦶', NULL, 40, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_leisure_boardgame', 'usr_me', 'exp_leisure', 'expense', '棋牌桌游', '🀄', NULL, 50, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_leisure_bar', 'usr_me', 'exp_leisure', 'expense', '酒吧', '🍸', NULL, 60, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_leisure_show', 'usr_me', 'exp_leisure', 'expense', '演出', '🎤', NULL, 70, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_leisure_other', 'usr_me', 'exp_leisure', 'expense', '其他娱乐', '📦', NULL, 80, 1, 1);

-- 居家生活
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_home', 'usr_me', NULL, 'expense', '居家生活', '🏠', '#0EA5E9', 60, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_home_express', 'usr_me', 'exp_home', 'expense', '快递', '📦', NULL, 10, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_home_social', 'usr_me', 'exp_home', 'expense', '社保', '🛡️', NULL, 20, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_home_cat', 'usr_me', 'exp_home', 'expense', '猫', '🐱', NULL, 30, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_home_telecom', 'usr_me', 'exp_home', 'expense', '话费宽带', '📱', NULL, 40, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_home_electric', 'usr_me', 'exp_home', 'expense', '电费', '⚡', NULL, 50, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_home_water', 'usr_me', 'exp_home', 'expense', '水费', '💧', NULL, 60, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_home_gas', 'usr_me', 'exp_home', 'expense', '燃气费', '🔥', NULL, 70, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_home_property', 'usr_me', 'exp_home', 'expense', '物业费', '🏢', NULL, 80, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_home_rent', 'usr_me', 'exp_home', 'expense', '房租还贷', '🏠', NULL, 90, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_home_parking', 'usr_me', 'exp_home', 'expense', '车位费', '🚗', NULL, 100, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_home_clean', 'usr_me', 'exp_home', 'expense', '家政清洁', '🧹', NULL, 110, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_home_other', 'usr_me', 'exp_home', 'expense', '其他居家', '📦', NULL, 120, 1, 1);

-- 文化教育
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_education', 'usr_me', NULL, 'expense', '文化教育', '📚', '#6366F1', 70, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_education_member', 'usr_me', 'exp_education', 'expense', '会员费', '💳', NULL, 10, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_education_tuition', 'usr_me', 'exp_education', 'expense', '学费', '🎓', NULL, 20, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_education_book', 'usr_me', 'exp_education', 'expense', '书报杂志', '📚', NULL, 30, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_education_exam', 'usr_me', 'exp_education', 'expense', '培训考试', '📝', NULL, 40, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_education_other', 'usr_me', 'exp_education', 'expense', '其他教育', '📦', NULL, 50, 1, 1);

-- 送礼人情
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_gift', 'usr_me', NULL, 'expense', '送礼人情', '🎁', '#EC4899', 80, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_gift_elder', 'usr_me', 'exp_gift', 'expense', '孝敬长辈', '👵', NULL, 10, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_gift_present', 'usr_me', 'exp_gift', 'expense', '礼物', '🎁', NULL, 20, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_gift_lend', 'usr_me', 'exp_gift', 'expense', '借出', '🤝', NULL, 30, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_gift_redpacket', 'usr_me', 'exp_gift', 'expense', '红包', '🧧', NULL, 40, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_gift_reward', 'usr_me', 'exp_gift', 'expense', '打赏', '☕', NULL, 50, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_gift_other', 'usr_me', 'exp_gift', 'expense', '其他人情', '📦', NULL, 60, 1, 1);

-- 健康医疗
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_health', 'usr_me', NULL, 'expense', '健康医疗', '🏥', '#EF4444', 90, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_health_insurance', 'usr_me', 'exp_health', 'expense', '保险', '🛡️', NULL, 10, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_health_supplement', 'usr_me', 'exp_health', 'expense', '滋补保健', '💊', NULL, 20, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_health_hospital', 'usr_me', 'exp_health', 'expense', '医院', '🏥', NULL, 30, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_health_medicine', 'usr_me', 'exp_health', 'expense', '买药', '💊', NULL, 40, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('exp_health_other', 'usr_me', 'exp_health', 'expense', '其他医疗', '📦', NULL, 50, 1, 1);

-- ---------------------------------------------------------------------
-- 收入分类
-- ---------------------------------------------------------------------
-- 工作收入
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('inc_job', 'usr_me', NULL, 'income', '工作收入', '💼', '#16A34A', 10, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('inc_job_salary', 'usr_me', 'inc_job', 'income', '工资薪金', '💵', NULL, 10, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('inc_job_bonus', 'usr_me', 'inc_job', 'income', '奖金绩效', '🏅', NULL, 20, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('inc_job_allowance', 'usr_me', 'inc_job', 'income', '补贴津贴', '🎫', NULL, 30, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('inc_job_reimburse', 'usr_me', 'inc_job', 'income', '报销到账', '🧾', NULL, 40, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('inc_job_other', 'usr_me', 'inc_job', 'income', '其他工作收入', '📦', NULL, 50, 1, 1);

-- 副业收入
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('inc_side', 'usr_me', NULL, 'income', '副业收入', '💻', '#0D9488', 20, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('inc_side_parttime', 'usr_me', 'inc_side', 'income', '兼职收入', '🕒', NULL, 10, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('inc_side_consult', 'usr_me', 'inc_side', 'income', '咨询服务', '💬', NULL, 20, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('inc_side_content', 'usr_me', 'inc_side', 'income', '内容创作', '🎥', NULL, 30, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('inc_side_ecommerce', 'usr_me', 'inc_side', 'income', '电商销售', '📦', NULL, 40, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('inc_side_other', 'usr_me', 'inc_side', 'income', '其他副业收入', '📦', NULL, 50, 1, 1);

-- 投资理财
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('inc_invest', 'usr_me', NULL, 'income', '投资理财', '📈', '#0EA5E9', 30, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('inc_invest_interest', 'usr_me', 'inc_invest', 'income', '利息收益', '🏦', NULL, 10, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('inc_invest_dividend', 'usr_me', 'inc_invest', 'income', '分红收益', '💰', NULL, 20, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('inc_invest_fund', 'usr_me', 'inc_invest', 'income', '基金收益', '📊', NULL, 30, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('inc_invest_stock', 'usr_me', 'inc_invest', 'income', '股票收益', '📈', NULL, 40, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('inc_invest_other', 'usr_me', 'inc_invest', 'income', '其他投资收益', '📦', NULL, 50, 1, 1);

-- 转账红包
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('inc_transfer', 'usr_me', NULL, 'income', '转账红包', '🧧', '#F97316', 40, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('inc_transfer_redpacket', 'usr_me', 'inc_transfer', 'income', '红包收入', '🧧', NULL, 10, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('inc_transfer_transfer', 'usr_me', 'inc_transfer', 'income', '亲友转账', '👨‍👩‍👧', NULL, 20, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('inc_transfer_refund', 'usr_me', 'inc_transfer', 'income', '退款返还', '↩️', NULL, 30, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('inc_transfer_other', 'usr_me', 'inc_transfer', 'income', '其他转账收入', '📦', NULL, 40, 1, 1);

-- 其他收入
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('inc_other_cat', 'usr_me', NULL, 'income', '其他收入', '✨', '#94A3B8', 50, 0, 1);
INSERT OR IGNORE INTO categories
    (id, user_id, parent_id, type, name, icon, color, sort_order, is_default, is_system)
VALUES ('inc_other_cat_uncat', 'usr_me', 'inc_other_cat', 'income', '其他收入', '✨', NULL, 10, 1, 1);

-- 常用分类权重：给最高频的几个小类一个初始热度，让首页快捷记账不缺内容
UPDATE categories SET usage_count = 12, last_used_at = strftime('%Y-%m-%dT%H:%M:%SZ','now')
 WHERE id IN ('exp_food_dining', 'exp_transport_public', 'exp_food_takeout',
               'exp_shopping_daily_home', 'exp_food_coffee', 'inc_job_salary')
   AND usage_count = 0;

