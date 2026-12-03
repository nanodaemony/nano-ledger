# Nano Ledger API 契约（v1.0 草案）

本文定义后端实现时应遵守的接口边界。当前原型不直接请求后端，但页面行为按这些接口设计。

## 1. 通用约定

- Base URL：`/api`
- 认证：`POST /auth/login` 成功后，服务端通过 HttpOnly Cookie 下发 session token
- 请求与响应：`application/json; charset=utf-8`
- 金额：请求体可以使用 `amount`（元，字符串）或 `amount_cents`（分，整数）；服务端内部一律存 `amount_cents`
- 时间：
  - `occurred_date`：用户本地日期，`YYYY-MM-DD`
  - `occurred_at`：UTC ISO 时间，`YYYY-MM-DDTHH:mm:ssZ`
- 幂等：新增流水必须携带 `client_token`；重复提交返回同一流水或 `409`
- 数据隔离：所有查询都必须按当前登录用户的 `user_id` 过滤

### 统一响应

成功：

```json
{ "data": {} }
```

失败：

```json
{ "error": { "code": "VALIDATION_ERROR", "message": "金额必须大于 0", "fields": { "amount": "invalid" } } }
```

常用错误码：

| HTTP | code | 说明 |
|---:|---|---|
| 400 | `VALIDATION_ERROR` | 参数校验失败 |
| 401 | `UNAUTHORIZED` | 未登录或 session 失效 |
| 403 | `FORBIDDEN` | 访问其他用户数据 |
| 404 | `NOT_FOUND` | 资源不存在或已删除 |
| 409 | `CONFLICT` | 幂等冲突 / 分类被使用不能删除 |
| 429 | `RATE_LIMITED` | 登录或写操作过于频繁 |
| 500 | `INTERNAL_ERROR` | 服务端异常 |

---

## 2. 认证

### `POST /auth/login`

请求：

```json
{ "username": "nano", "password": "nano-ledger" }
```

响应：

```json
{ "data": { "user": { "id": "usr_me", "username": "nano", "display_name": "Nano" } } }
```

说明：

- 服务端校验 `users.password_hash`
- 成功后创建 `sessions`，Cookie 只保存随机 token，不保存 hash
- 失败统一返回 `401`，不要区分「用户不存在」和「密码错误」

### `POST /auth/logout`

响应：

```json
{ "data": { "ok": true } }
```

说明：删除当前 `sessions` 记录并清除 Cookie。

### `GET /auth/me`

响应：

```json
{ "data": { "user": { "id": "usr_me", "username": "nano", "display_name": "Nano", "timezone": "Asia/Shanghai", "currency": "CNY" } } }
```

### `POST /auth/password`

请求：

```json
{ "old_password": "old", "new_password": "new-password-123" }
```

说明：

- 新密码至少 8 位
- 成功后建议使其他 session 失效，仅保留当前 session

---

### `GET /bootstrap`

前端启动时一次性获取当前用户、分类树/平铺数据和全部有效流水：

```json
{
  "data": {
    "user": { "id": "usr_me", "username": "nano", "timezone": "Asia/Shanghai" },
    "categories": [],
    "transactions": [],
    "revision": 12
  }
}
```

### `POST /sync`

当前移动端内部使用的小状态同步接口。请求携带上一次 `revision`；不一致时返回 `409`，前端重新拉取，避免旧页面覆盖新数据。

```json
{
  "expected_revision": 12,
  "categories": [],
  "transactions": []
}
```

响应：

```json
{ "data": { "ok": true, "revision": 13 } }
```

说明：这是单人单设备 MVP 的内部接口；对外集成仍优先使用下面的细粒度分类/流水接口。

---

## 3. 分类

### `GET /categories?type=expense&include_archived=1`

响应：

```json
{
  "data": [
    {
      "id": "cat_food",
      "type": "expense",
      "name": "食品餐饮",
      "icon": "🍜",
      "color": "#f97316",
      "sort_order": 20,
      "is_archived": 0,
      "children": [
        { "id": "cat_food_breakfast", "name": "早餐", "is_default": 0, "is_archived": 0, "usage_count": 12 }
      ]
    }
  ]
}
```

规则：

- 返回两级树
- 默认不包含已归档分类；`include_archived=1` 用于分类管理页
- `is_default=1` 是兜底小类，不展示成普通用户分类语义时需特别标记

### `POST /categories`

请求：

```json
{ "type": "expense", "name": "宠物", "icon": "🐶", "color": "#22c55e" }
```

说明：

- 创建大类时，服务端必须同步创建 `其他{大类名}` 兜底小类
- `sort_order` 建议追加到末尾，步长 10

创建小类：

```json
{ "type": "expense", "parent_id": "cat_food", "name": "夜宵" }
```

### `PATCH /categories/:id`

可修改字段：

```json
{ "name": "餐饮美食", "icon": "🍱", "color": "#ef4444", "sort_order": 30 }
```

限制：

- 不允许修改 `type`
- 不允许把小类改成大类或反过来
- `parent_id` 修改如要支持，需要另行定义迁移接口；v1.0 不建议开放

### `POST /categories/:id/archive`

响应：

```json
{ "data": { "id": "cat_xxx", "is_archived": 1 } }
```

规则：

- 小类归档：只影响新记账选择，不影响历史统计
- 大类归档：建议同步归档其全部小类
- 恢复大类时不自动恢复已被单独归档的小类

### `POST /categories/:id/restore`

恢复归档分类。

### `DELETE /categories/:id?target_category_id=cat_other`

删除规则：

- 无任何流水引用：物理删除
- 有流水引用：必须传 `target_category_id`，先把流水迁移到目标小类再删除
- 兜底小类不能删除
- 服务端应在事务内完成迁移与删除

---

## 4. 流水

### `GET /transactions`

查询参数：

| 参数 | 示例 | 说明 |
|---|---|---|
| `month` | `2026-12` | 按 `occurred_date` 过滤 |
| `type` | `expense` | `expense` / `income` / 省略表示全部 |
| `parent_category_id` | `cat_food` | 按大类过滤 |
| `category_id` | `cat_food_breakfast` | 按小类过滤 |
| `keyword` | `咖啡` | 搜索 `note` / `merchant` |
| `limit` / `cursor` | `50` | 分页，默认按 `occurred_at DESC` |

响应：

```json
{
  "data": [
    {
      "id": "tx_001",
      "type": "expense",
      "amount_cents": 3650,
      "amount": "36.50",
      "category_id": "cat_food_dinner",
      "parent_category_id": "cat_food",
      "category_name": "晚餐",
      "parent_category_name": "食品餐饮",
      "occurred_date": "2026-12-20",
      "occurred_at": "2026-12-20T12:30:00Z",
      "note": "演唱会",
      "merchant": "大麦网",
      "payment_method": "alipay"
    }
  ],
  "next_cursor": null
}
```

### `POST /transactions`

请求：

```json
{
  "client_token": "01JZX...",
  "type": "expense",
  "amount": "36.50",
  "category_id": "cat_food_dinner",
  "occurred_date": "2026-12-20",
  "occurred_at": "2026-12-20T12:30:00Z",
  "note": "演唱会",
  "merchant": "大麦网",
  "payment_method": "alipay"
}
```

规则：

- `client_token` 必填，唯一索引防重复提交
- `category_id` 必须是当前用户的未归档叶子小类
- 服务端冗余写入 `parent_category_id`
- `occurred_date` 必须由 `occurred_at` + 用户时区计算，不能信任客户端单独传入
- 默认不允许未来日期超过今天 +1 天

幂等冲突：

- 如果 `client_token` 已存在且请求内容一致：返回原流水，`200`
- 如果 `client_token` 已存在但内容不同：`409 CONFLICT`

### `GET /transactions/:id`

返回单条流水详情。

### `PATCH /transactions/:id`

允许修改：

- `type`（可选；修改时必须同步校验分类类型）
- `amount`
- `category_id`
- `occurred_at`
- `note`
- `merchant`
- `payment_method`

服务端重新计算：

- `amount_cents`
- `occurred_date`
- `parent_category_id`
- `updated_at`

### `DELETE /transactions/:id`

软删除：

```json
{ "data": { "id": "tx_001", "deleted_at": "2026-12-20T13:00:00Z" } }
```

所有默认查询都必须排除 `deleted_at IS NOT NULL`。

---

## 5. 统计

### `GET /stats/monthly?month=2026-12`

响应：

```json
{
  "data": {
    "month": "2026-12",
    "expense_cents": 753180,
    "income_cents": 860000,
    "net_cents": 106820,
    "expense_count": 43,
    "income_count": 5
  }
}
```

### `GET /stats/categories?month=2026-12&type=expense`

响应：

```json
{
  "data": [
    {
      "parent_category_id": "cat_food",
      "name": "食品餐饮",
      "icon": "🍜",
      "color": "#f97316",
      "amount_cents": 210000,
      "count": 18,
      "ratio": 0.2789,
      "children": [
        { "category_id": "cat_food_dinner", "name": "晚餐", "amount_cents": 90000, "count": 7, "ratio": 0.1195 }
      ]
    }
  ]
}
```

### `GET /stats/daily?month=2026-12&type=expense`

响应：

```json
{ "data": [ { "date": "2026-12-01", "amount_cents": 10500, "count": 3 } ] }
```

统计口径：

- 只统计 `deleted_at IS NULL`
- 按 `occurred_date` 过滤月份
- 大类统计优先使用流水上的 `parent_category_id` 冗余字段

---

## 6. 导出

### `GET /export/transactions.csv?month=2026-12`

响应：`text/csv; charset=utf-8`

导出字段：

```text
id,type,amount,parent_category,category,occurred_date,occurred_at,note,merchant,payment_method
```

说明：前端原型已实现同样的字段顺序和 UTF-8 BOM。

---

## 7. v1.1 预留

- `GET/POST/PATCH /budgets`
- `GET /export/backup.zip`
- `POST /import/transactions`
- `GET /stats/yearly`
- `POST /auth/logout-all`

当前只建表和预留接口，不进入 v1.0 验收。
