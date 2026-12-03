-- =====================================================================
-- Nano Ledger · seed/002_demo_data.sql  【可选】演示数据
-- 用途：本地开发时让首页 / 统计页立刻有图表可看。生产库不要执行。
-- 执行：sqlite3 data/ledger.db < db/seed/002_demo_data.sql
-- 清理：sqlite3 data/ledger.db "DELETE FROM transactions WHERE id LIKE 'tx%';"
-- =====================================================================

PRAGMA foreign_keys = ON;

INSERT OR IGNORE INTO transactions
    (id, user_id, type, amount_cents, category_id, parent_category_id,
     occurred_at, occurred_date, note, payment_method)
VALUES ('tx0001','usr_me','expense',1800,'exp_food_coffee','exp_food','2026-12-01T00:12:00Z','2026-12-01','瑞幸咖啡','wechat');
INSERT OR IGNORE INTO transactions
    (id, user_id, type, amount_cents, category_id, parent_category_id,
     occurred_at, occurred_date, note, payment_method)
VALUES ('tx0002','usr_me','expense',3200,'exp_food_dining','exp_food','2026-12-01T04:30:00Z','2026-12-01','午餐 · 沙县小吃','wechat');
INSERT OR IGNORE INTO transactions
    (id, user_id, type, amount_cents, category_id, parent_category_id,
     occurred_at, occurred_date, note, payment_method)
VALUES ('tx0003','usr_me','expense',600,'exp_transport_public','exp_transport','2026-12-01T10:40:00Z','2026-12-01','地铁通勤','alipay');
INSERT OR IGNORE INTO transactions
    (id, user_id, type, amount_cents, category_id, parent_category_id,
     occurred_at, occurred_date, note, payment_method)
VALUES ('tx0004','usr_me','expense',2990,'exp_shopping_daily_home','exp_shopping','2026-12-01T12:05:00Z','2026-12-01','纸巾、洗衣液','alipay');
INSERT OR IGNORE INTO transactions
    (id, user_id, type, amount_cents, category_id, parent_category_id,
     occurred_at, occurred_date, note, payment_method)
VALUES ('tx0005','usr_me','expense',1500,'exp_food_coffee','exp_food','2026-12-02T01:00:00Z','2026-12-02','便利店咖啡','wechat');
INSERT OR IGNORE INTO transactions
    (id, user_id, type, amount_cents, category_id, parent_category_id,
     occurred_at, occurred_date, note, payment_method)
VALUES ('tx0006','usr_me','expense',2850,'exp_food_takeout','exp_food','2026-12-02T04:10:00Z','2026-12-02','黄焖鸡米饭','wechat');
INSERT OR IGNORE INTO transactions
    (id, user_id, type, amount_cents, category_id, parent_category_id,
     occurred_at, occurred_date, note, payment_method)
VALUES ('tx0007','usr_me','expense',8630,'exp_food_grocery','exp_food','2026-12-02T11:20:00Z','2026-12-02','盒马 · 一周食材','wechat');
INSERT OR IGNORE INTO transactions
    (id, user_id, type, amount_cents, category_id, parent_category_id,
     occurred_at, occurred_date, note, payment_method)
VALUES ('tx0008','usr_me','expense',2500,'exp_education_member','exp_education','2026-12-02T13:00:00Z','2026-12-02','视频会员月费','alipay');
INSERT OR IGNORE INTO transactions
    (id, user_id, type, amount_cents, category_id, parent_category_id,
     occurred_at, occurred_date, note, payment_method)
VALUES ('tx0009','usr_me','expense',600,'exp_transport_public','exp_transport','2026-12-03T00:30:00Z','2026-12-03','地铁通勤','alipay');
INSERT OR IGNORE INTO transactions
    (id, user_id, type, amount_cents, category_id, parent_category_id,
     occurred_at, occurred_date, note, payment_method)
VALUES ('tx0010','usr_me','expense',3650,'exp_food_dining','exp_food','2026-12-03T04:20:00Z','2026-12-03','午餐','wechat');
INSERT OR IGNORE INTO transactions
    (id, user_id, type, amount_cents, category_id, parent_category_id,
     occurred_at, occurred_date, note, payment_method)
VALUES ('tx0011','usr_me','expense',4580,'exp_health_medicine','exp_health','2026-12-03T07:00:00Z','2026-12-03','感冒药','alipay');
INSERT OR IGNORE INTO transactions
    (id, user_id, type, amount_cents, category_id, parent_category_id,
     occurred_at, occurred_date, note, payment_method)
VALUES ('tx0012','usr_me','expense',4800,'exp_food_dining','exp_food','2026-12-04T04:00:00Z','2026-12-04','同事聚餐','wechat');
INSERT OR IGNORE INTO transactions
    (id, user_id, type, amount_cents, category_id, parent_category_id,
     occurred_at, occurred_date, note, payment_method)
VALUES ('tx0013','usr_me','expense',8900,'exp_leisure_movie','exp_leisure','2026-12-04T11:00:00Z','2026-12-04','电影票 ×2','wechat');
INSERT OR IGNORE INTO transactions
    (id, user_id, type, amount_cents, category_id, parent_category_id,
     occurred_at, occurred_date, note, payment_method)
VALUES ('tx0014','usr_me','expense',21860,'exp_home_electric','exp_home','2026-12-05T02:00:00Z','2026-12-05','11月电费','alipay');
INSERT OR IGNORE INTO transactions
    (id, user_id, type, amount_cents, category_id, parent_category_id,
     occurred_at, occurred_date, note, payment_method)
VALUES ('tx0015','usr_me','expense',2600,'exp_food_takeout','exp_food','2026-12-05T04:30:00Z','2026-12-05','外卖','wechat');
INSERT OR IGNORE INTO transactions
    (id, user_id, type, amount_cents, category_id, parent_category_id,
     occurred_at, occurred_date, note, payment_method)
VALUES ('tx0016','usr_me','expense',39900,'exp_shopping_clothing','exp_shopping','2026-12-05T12:00:00Z','2026-12-05','羽绒服','bank_card');
INSERT OR IGNORE INTO transactions
    (id, user_id, type, amount_cents, category_id, parent_category_id,
     occurred_at, occurred_date, note, payment_method)
VALUES ('tx0017','usr_me','expense',3200,'exp_transport_taxi','exp_transport','2026-12-06T01:30:00Z','2026-12-06','打车去医院','wechat');
INSERT OR IGNORE INTO transactions
    (id, user_id, type, amount_cents, category_id, parent_category_id,
     occurred_at, occurred_date, note, payment_method)
VALUES ('tx0018','usr_me','expense',15600,'exp_health_hospital','exp_health','2026-12-06T03:00:00Z','2026-12-06','门诊挂号','bank_card');
INSERT OR IGNORE INTO transactions
    (id, user_id, type, amount_cents, category_id, parent_category_id,
     occurred_at, occurred_date, note, payment_method)
VALUES ('tx0019','usr_me','expense',6800,'exp_food_dining','exp_food','2026-12-06T10:30:00Z','2026-12-06','火锅','wechat');
INSERT OR IGNORE INTO transactions
    (id, user_id, type, amount_cents, category_id, parent_category_id,
     occurred_at, occurred_date, note, payment_method)
VALUES ('tx0020','usr_me','expense',2200,'exp_food_dining','exp_food','2026-12-07T04:00:00Z','2026-12-07','简餐','wechat');
INSERT OR IGNORE INTO transactions
    (id, user_id, type, amount_cents, category_id, parent_category_id,
     occurred_at, occurred_date, note, payment_method)
VALUES ('tx0021','usr_me','expense',2380,'exp_food_snack','exp_food','2026-12-07T13:00:00Z','2026-12-07','水果','alipay');
INSERT OR IGNORE INTO transactions
    (id, user_id, type, amount_cents, category_id, parent_category_id,
     occurred_at, occurred_date, note, payment_method)
VALUES ('tx0022','usr_me','expense',600,'exp_transport_public','exp_transport','2026-12-08T00:00:00Z','2026-12-08','地铁通勤','alipay');
INSERT OR IGNORE INTO transactions
    (id, user_id, type, amount_cents, category_id, parent_category_id,
     occurred_at, occurred_date, note, payment_method)
VALUES ('tx0023','usr_me','expense',3500,'exp_food_dining','exp_food','2026-12-08T04:30:00Z','2026-12-08','午餐','wechat');
INSERT OR IGNORE INTO transactions
    (id, user_id, type, amount_cents, category_id, parent_category_id,
     occurred_at, occurred_date, note, payment_method)
VALUES ('tx0024','usr_me','expense',7900,'exp_education_book','exp_education','2026-12-08T11:30:00Z','2026-12-08','专业书 2 本','alipay');
INSERT OR IGNORE INTO transactions
    (id, user_id, type, amount_cents, category_id, parent_category_id,
     occurred_at, occurred_date, note, payment_method)
VALUES ('tx0025','usr_me','expense',3100,'exp_food_takeout','exp_food','2026-12-09T04:00:00Z','2026-12-09','外卖','wechat');
INSERT OR IGNORE INTO transactions
    (id, user_id, type, amount_cents, category_id, parent_category_id,
     occurred_at, occurred_date, note, payment_method)
VALUES ('tx0026','usr_me','expense',6800,'exp_home_clean','exp_home','2026-12-09T12:00:00Z','2026-12-09','洗护补货','alipay');
INSERT OR IGNORE INTO transactions
    (id, user_id, type, amount_cents, category_id, parent_category_id,
     occurred_at, occurred_date, note, payment_method)
VALUES ('tx0027','usr_me','income',800000,'inc_job_salary','inc_job','2026-12-10T02:00:00Z','2026-12-10','12月工资','bank_card');
INSERT OR IGNORE INTO transactions
    (id, user_id, type, amount_cents, category_id, parent_category_id,
     occurred_at, occurred_date, note, payment_method)
VALUES ('tx0028','usr_me','expense',4200,'exp_food_dining','exp_food','2026-12-10T04:30:00Z','2026-12-10','发薪日午餐','wechat');
INSERT OR IGNORE INTO transactions
    (id, user_id, type, amount_cents, category_id, parent_category_id,
     occurred_at, occurred_date, note, payment_method)
VALUES ('tx0029','usr_me','expense',320000,'exp_home_rent','exp_home','2026-12-10T11:00:00Z','2026-12-10','12月房租','bank_card');
INSERT OR IGNORE INTO transactions
    (id, user_id, type, amount_cents, category_id, parent_category_id,
     occurred_at, occurred_date, note, payment_method)
VALUES ('tx0030','usr_me','expense',1900,'exp_food_coffee','exp_food','2026-12-11T01:00:00Z','2026-12-11','咖啡','wechat');
INSERT OR IGNORE INTO transactions
    (id, user_id, type, amount_cents, category_id, parent_category_id,
     occurred_at, occurred_date, note, payment_method)
VALUES ('tx0031','usr_me','expense',3000,'exp_food_dining','exp_food','2026-12-11T04:00:00Z','2026-12-11','午餐','wechat');
INSERT OR IGNORE INTO transactions
    (id, user_id, type, amount_cents, category_id, parent_category_id,
     occurred_at, occurred_date, note, payment_method)
VALUES ('tx0032','usr_me','expense',18900,'exp_gift_present','exp_gift','2026-12-11T10:00:00Z','2026-12-11','朋友生日礼物','wechat');
INSERT OR IGNORE INTO transactions
    (id, user_id, type, amount_cents, category_id, parent_category_id,
     occurred_at, occurred_date, note, payment_method)
VALUES ('tx0033','usr_me','expense',4500,'exp_food_dining','exp_food','2026-12-12T04:30:00Z','2026-12-12','午餐','wechat');
INSERT OR IGNORE INTO transactions
    (id, user_id, type, amount_cents, category_id, parent_category_id,
     occurred_at, occurred_date, note, payment_method)
VALUES ('tx0034','usr_me','expense',12900,'exp_shopping_digital','exp_shopping','2026-12-12T07:00:00Z','2026-12-12','移动电源','alipay');
INSERT OR IGNORE INTO transactions
    (id, user_id, type, amount_cents, category_id, parent_category_id,
     occurred_at, occurred_date, note, payment_method)
VALUES ('tx0035','usr_me','expense',19900,'exp_leisure_fitness','exp_leisure','2026-12-13T02:00:00Z','2026-12-13','健身房月卡','alipay');
INSERT OR IGNORE INTO transactions
    (id, user_id, type, amount_cents, category_id, parent_category_id,
     occurred_at, occurred_date, note, payment_method)
VALUES ('tx0036','usr_me','expense',5500,'exp_food_dining','exp_food','2026-12-13T04:00:00Z','2026-12-13','午餐','wechat');
INSERT OR IGNORE INTO transactions
    (id, user_id, type, amount_cents, category_id, parent_category_id,
     occurred_at, occurred_date, note, payment_method)
VALUES ('tx0037','usr_me','expense',6800,'exp_leisure_boardgame','exp_leisure','2026-12-13T08:00:00Z','2026-12-13','手办','alipay');
INSERT OR IGNORE INTO transactions
    (id, user_id, type, amount_cents, category_id, parent_category_id,
     occurred_at, occurred_date, note, payment_method)
VALUES ('tx0038','usr_me','expense',2900,'exp_food_takeout','exp_food','2026-12-14T04:00:00Z','2026-12-14','外卖','wechat');
INSERT OR IGNORE INTO transactions
    (id, user_id, type, amount_cents, category_id, parent_category_id,
     occurred_at, occurred_date, note, payment_method)
VALUES ('tx0039','usr_me','expense',11240,'exp_food_grocery','exp_food','2026-12-14T12:00:00Z','2026-12-14','超市采购','alipay');
INSERT OR IGNORE INTO transactions
    (id, user_id, type, amount_cents, category_id, parent_category_id,
     occurred_at, occurred_date, note, payment_method)
VALUES ('tx0040','usr_me','expense',600,'exp_transport_public','exp_transport','2026-12-15T00:30:00Z','2026-12-15','地铁通勤','alipay');
INSERT OR IGNORE INTO transactions
    (id, user_id, type, amount_cents, category_id, parent_category_id,
     occurred_at, occurred_date, note, payment_method)
VALUES ('tx0041','usr_me','expense',3800,'exp_food_dining','exp_food','2026-12-15T04:30:00Z','2026-12-15','午餐','wechat');
INSERT OR IGNORE INTO transactions
    (id, user_id, type, amount_cents, category_id, parent_category_id,
     occurred_at, occurred_date, note, payment_method)
VALUES ('tx0042','usr_me','expense',20000,'exp_transport_fuel','exp_transport','2026-12-15T13:00:00Z','2026-12-15','加油','bank_card');
INSERT OR IGNORE INTO transactions
    (id, user_id, type, amount_cents, category_id, parent_category_id,
     occurred_at, occurred_date, note, payment_method)
VALUES ('tx0043','usr_me','expense',3300,'exp_food_dining','exp_food','2026-12-16T04:00:00Z','2026-12-16','午餐','wechat');
INSERT OR IGNORE INTO transactions
    (id, user_id, type, amount_cents, category_id, parent_category_id,
     occurred_at, occurred_date, note, payment_method)
VALUES ('tx0044','usr_me','expense',20000,'exp_gift_redpacket','exp_gift','2026-12-16T11:30:00Z','2026-12-16','同事结婚红包','wechat');
INSERT OR IGNORE INTO transactions
    (id, user_id, type, amount_cents, category_id, parent_category_id,
     occurred_at, occurred_date, note, payment_method)
VALUES ('tx0045','usr_me','expense',2500,'exp_food_coffee','exp_food','2026-12-17T01:00:00Z','2026-12-17','咖啡 + 甜点','alipay');
INSERT OR IGNORE INTO transactions
    (id, user_id, type, amount_cents, category_id, parent_category_id,
     occurred_at, occurred_date, note, payment_method)
VALUES ('tx0046','usr_me','expense',2750,'exp_food_takeout','exp_food','2026-12-17T04:00:00Z','2026-12-17','外卖','wechat');
INSERT OR IGNORE INTO transactions
    (id, user_id, type, amount_cents, category_id, parent_category_id,
     occurred_at, occurred_date, note, payment_method)
VALUES ('tx0047','usr_me','expense',29900,'exp_education_exam','exp_education','2026-12-17T12:00:00Z','2026-12-17','线上课程','alipay');
INSERT OR IGNORE INTO transactions
    (id, user_id, type, amount_cents, category_id, parent_category_id,
     occurred_at, occurred_date, note, payment_method)
VALUES ('tx0048','usr_me','expense',4000,'exp_food_dining','exp_food','2026-12-18T04:30:00Z','2026-12-18','午餐','wechat');
INSERT OR IGNORE INTO transactions
    (id, user_id, type, amount_cents, category_id, parent_category_id,
     occurred_at, occurred_date, note, payment_method)
VALUES ('tx0049','usr_me','expense',4500,'exp_transport_taxi','exp_transport','2026-12-18T10:00:00Z','2026-12-18','打车去车站','wechat');
INSERT OR IGNORE INTO transactions
    (id, user_id, type, amount_cents, category_id, parent_category_id,
     occurred_at, occurred_date, note, payment_method)
VALUES ('tx0050','usr_me','expense',52000,'exp_transport_train','exp_transport','2026-12-18T10:30:00Z','2026-12-18','高铁票 · 出差','alipay');
INSERT OR IGNORE INTO transactions
    (id, user_id, type, amount_cents, category_id, parent_category_id,
     occurred_at, occurred_date, note, payment_method)
VALUES ('tx0051','usr_me','expense',6600,'exp_food_dining','exp_food','2026-12-19T03:00:00Z','2026-12-19','出差午餐','wechat');
INSERT OR IGNORE INTO transactions
    (id, user_id, type, amount_cents, category_id, parent_category_id,
     occurred_at, occurred_date, note, payment_method)
VALUES ('tx0052','usr_me','expense',2200,'exp_food_coffee','exp_food','2026-12-19T07:00:00Z','2026-12-19','咖啡','alipay');
INSERT OR IGNORE INTO transactions
    (id, user_id, type, amount_cents, category_id, parent_category_id,
     occurred_at, occurred_date, note, payment_method)
VALUES ('tx0053','usr_me','expense',16800,'exp_shopping_beauty','exp_shopping','2026-12-20T02:00:00Z','2026-12-20','面霜','alipay');
INSERT OR IGNORE INTO transactions
    (id, user_id, type, amount_cents, category_id, parent_category_id,
     occurred_at, occurred_date, note, payment_method)
VALUES ('tx0054','usr_me','expense',5800,'exp_food_dining','exp_food','2026-12-20T04:00:00Z','2026-12-20','午餐','wechat');
INSERT OR IGNORE INTO transactions
    (id, user_id, type, amount_cents, category_id, parent_category_id,
     occurred_at, occurred_date, note, payment_method)
VALUES ('tx0055','usr_me','income',60000,'inc_side_content','inc_side','2026-12-20T12:00:00Z','2026-12-20','稿件稿费','alipay');
INSERT OR IGNORE INTO transactions
    (id, user_id, type, amount_cents, category_id, parent_category_id,
     occurred_at, occurred_date, note, payment_method)
VALUES ('tx0056','usr_me','expense',3600,'exp_food_dining','exp_food','2026-11-03T04:20:00Z','2026-11-03','午餐','wechat');
INSERT OR IGNORE INTO transactions
    (id, user_id, type, amount_cents, category_id, parent_category_id,
     occurred_at, occurred_date, note, payment_method)
VALUES ('tx0057','usr_me','expense',17640,'exp_home_electric','exp_home','2026-11-05T02:00:00Z','2026-11-05','10月电费','alipay');
INSERT OR IGNORE INTO transactions
    (id, user_id, type, amount_cents, category_id, parent_category_id,
     occurred_at, occurred_date, note, payment_method)
VALUES ('tx0058','usr_me','expense',26800,'exp_shopping_clothing','exp_shopping','2026-11-08T07:00:00Z','2026-11-08','毛衣','bank_card');
INSERT OR IGNORE INTO transactions
    (id, user_id, type, amount_cents, category_id, parent_category_id,
     occurred_at, occurred_date, note, payment_method)
VALUES ('tx0059','usr_me','income',800000,'inc_job_salary','inc_job','2026-11-10T02:00:00Z','2026-11-10','11月工资','bank_card');
INSERT OR IGNORE INTO transactions
    (id, user_id, type, amount_cents, category_id, parent_category_id,
     occurred_at, occurred_date, note, payment_method)
VALUES ('tx0060','usr_me','expense',320000,'exp_home_rent','exp_home','2026-11-10T11:00:00Z','2026-11-10','11月房租','bank_card');
INSERT OR IGNORE INTO transactions
    (id, user_id, type, amount_cents, category_id, parent_category_id,
     occurred_at, occurred_date, note, payment_method)
VALUES ('tx0061','usr_me','expense',89000,'exp_leisure_travel','exp_leisure','2026-11-12T01:00:00Z','2026-11-12','周末短途旅行','bank_card');
INSERT OR IGNORE INTO transactions
    (id, user_id, type, amount_cents, category_id, parent_category_id,
     occurred_at, occurred_date, note, payment_method)
VALUES ('tx0062','usr_me','expense',13400,'exp_food_grocery','exp_food','2026-11-15T10:00:00Z','2026-11-15','超市采购','alipay');
INSERT OR IGNORE INTO transactions
    (id, user_id, type, amount_cents, category_id, parent_category_id,
     occurred_at, occurred_date, note, payment_method)
VALUES ('tx0063','usr_me','expense',32000,'exp_transport_train','exp_transport','2026-11-18T03:00:00Z','2026-11-18','高铁票','alipay');
INSERT OR IGNORE INTO transactions
    (id, user_id, type, amount_cents, category_id, parent_category_id,
     occurred_at, occurred_date, note, payment_method)
VALUES ('tx0064','usr_me','income',80000,'inc_job_bonus','inc_job','2026-11-20T02:00:00Z','2026-11-20','季度奖金','bank_card');
INSERT OR IGNORE INTO transactions
    (id, user_id, type, amount_cents, category_id, parent_category_id,
     occurred_at, occurred_date, note, payment_method)
VALUES ('tx0065','usr_me','expense',58000,'exp_health_hospital','exp_health','2026-11-22T01:30:00Z','2026-11-22','年度体检','bank_card');
INSERT OR IGNORE INTO transactions
    (id, user_id, type, amount_cents, category_id, parent_category_id,
     occurred_at, occurred_date, note, payment_method)
VALUES ('tx0066','usr_me','expense',30000,'exp_gift_present','exp_gift','2026-11-25T11:00:00Z','2026-11-25','请客吃饭','wechat');
INSERT OR IGNORE INTO transactions
    (id, user_id, type, amount_cents, category_id, parent_category_id,
     occurred_at, occurred_date, note, payment_method)
VALUES ('tx0067','usr_me','expense',9800,'exp_leisure_movie','exp_leisure','2026-11-28T12:00:00Z','2026-11-28','演出票','alipay');

