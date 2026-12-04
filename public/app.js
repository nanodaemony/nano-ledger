/* =====================================================================
   Nano Ledger · 原型交互
   ---------------------------------------------------------------------
   这个文件的目的不只是"看起来像"，而是验证三件事：
     1. 字段够不够用（每条流水都要能渲染成一行，并能回填到编辑页）
     2. 聚合口径（首页 / 流水 / 统计三处数字必须永远一致）
     3. 交互路径（记一笔最少 3 步；新增分类不打断记账）
   所有金额在内部一律用「分」的整数，只在渲染时除以 100。
   ===================================================================== */

(function () {
  'use strict';

  const TODAY = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const STORE_KEY = 'nano-ledger-app-cache-v1';

  /* ---------------- 状态 ---------------- */
  const state = {
    screen: 'login',
    month: TODAY.slice(0, 7),
    statsType: 'expense',
    catType: 'expense',
    filter: { type: 'all', parentId: null, keyword: '' },
    add: null,
    categories: [],
    transactions: []
  };

  /* ---------------- 工具 ---------------- */
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));

  /** 分 → "1,234.56" */
  function money(cents, withSign) {
    const neg = cents < 0;
    const n = Math.abs(cents) / 100;
    const s = n.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return (neg ? '-' : withSign === '+' ? '+' : '') + s;
  }
  /** 元 → 分（只在这里做一次浮点运算，而且立刻四舍五入） */
  const toCents = (yuan) => Math.round(Number(yuan) * 100);

  const pad = (n) => String(n).padStart(2, '0');
  function ymd(date) { return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate()); }
  function parseYmd(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }
  function addDays(s, n) { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); }
  function daysInMonth(month) { const [y, m] = month.split('-').map(Number); return new Date(y, m, 0).getDate(); }
  function monthLabel(month) { const [y, m] = month.split('-').map(Number); return y + '年' + m + '月'; }
  function shiftMonth(month, delta) {
    const [y, m] = month.split('-').map(Number);
    const d = new Date(y, m - 1 + delta, 1);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1);
  }
  function monthRange(month) {
    const next = shiftMonth(month, 1);
    return [month + '-01', next + '-01'];
  }
  function weekdayLabel(ymdStr) {
    const w = ['日', '一', '二', '三', '四', '五', '六'][parseYmd(ymdStr).getDay()];
    const d = parseYmd(ymdStr);
    return (d.getMonth() + 1) + '月' + d.getDate() + '日 星期' + w;
  }
  function shortDate(ymdStr) {
    const d = parseYmd(ymdStr);
    return (d.getMonth() + 1) + '月' + d.getDate() + '日';
  }
  function relativeDay(ymdStr) {
    if (ymdStr === TODAY) return '今天';
    if (ymdStr === addDays(TODAY, -1)) return '昨天';
    if (ymdStr === addDays(TODAY, -2)) return '前天';
    return shortDate(ymdStr);
  }
  const PAYMENTS = { wechat: '微信', alipay: '支付宝', bank_card: '银行卡', credit_card: '信用卡', cash: '现金', other: '其他' };

  // 原型固定使用 Asia/Shanghai。数据库与接口统一存 UTC Z；
  // 用户看到的日期时间仍按本地时区渲染。正式实现时 USER_TZ 来自 users.timezone。
  let USER_TZ = 'Asia/Shanghai';
  function zonedDateTimeToUtc(date, time) {
    return new Date(date + 'T' + time + ':00').toISOString();
  }
  function timeInUserTz(iso) {
    return new Intl.DateTimeFormat('zh-CN', {
      timeZone: USER_TZ, hour: '2-digit', minute: '2-digit', hour12: false
    }).format(new Date(iso));
  }

  /* ---------------- 数据访问（这里就是将来后端 SQL 的位置） ---------------- */
  const used = () => state.transactions.filter((t) => !t.deletedAt);
  const inMonth = (month, type) => used().filter((t) => t.occurredDate.slice(0, 7) === month && (!type || t.type === type));

  function totals(list) {
    let expense = 0, income = 0, count = 0;
    for (const t of list) {
      count++;
      if (t.type === 'expense') expense += t.amountCents; else income += t.amountCents;
    }
    return { expense, income, balance: income - expense, count };
  }

  function byParent(list) {
    const map = new Map();
    for (const t of list) {
      const key = t.parentCategoryId;
      if (!map.has(key)) {
        const c = cat(key);
        map.set(key, { id: key, name: c ? c.name : '未分类', icon: c ? c.icon : '❓', color: c ? c.color : '#94A3B8', cents: 0, count: 0 });
      }
      const row = map.get(key);
      row.cents += t.amountCents;
      row.count++;
    }
    return Array.from(map.values()).sort((a, b) => b.cents - a.cents);
  }

  function byChild(list) {
    const map = new Map();
    for (const t of list) {
      if (!map.has(t.categoryId)) {
        const c = cat(t.categoryId);
        map.set(t.categoryId, { id: t.categoryId, name: c ? c.name : '未分类', icon: c ? c.icon : '❓', cents: 0, count: 0, parentId: t.parentCategoryId });
      }
      const row = map.get(t.categoryId);
      row.cents += t.amountCents;
      row.count++;
    }
    return Array.from(map.values()).sort((a, b) => b.cents - a.cents);
  }

  function byDay(list, month) {
    const days = daysInMonth(month);
    const arr = new Array(days).fill(0);
    for (const t of list) {
      const d = Number(t.occurredDate.slice(8, 10));
      if (d >= 1 && d <= days) arr[d - 1] += t.amountCents;
    }
    return arr;
  }

  const cat = (id) => state.categories.find((c) => c.id === id);
  const parents = (type, includeArchived) => state.categories.filter((c) => !c.parentId && c.type === type && (includeArchived || !c.isArchived)).sort((a, b) => a.sortOrder - b.sortOrder);
  const children = (parentId) => state.categories.filter((c) => c.parentId === parentId && !c.isArchived).sort((a, b) => a.sortOrder - b.sortOrder);
  const allChildren = (parentId) => state.categories.filter((c) => c.parentId === parentId).sort((a, b) => a.sortOrder - b.sortOrder);
  const defaultChild = (parentId) => state.categories.find((c) => c.parentId === parentId && c.isDefault === 1);

  /* ---------------- API / 持久化 ---------------- */
  async function api(path, options = {}) {
    const init = {
      method: options.method || 'GET',
      credentials: 'same-origin',
      headers: { 'x-requested-with': 'fetch', ...(options.headers || {}) }
    };
    if (options.body !== undefined) {
      init.headers['content-type'] = 'application/json';
      init.body = JSON.stringify(options.body);
    }
    const res = await fetch(path, init);
    if (res.status === 401 && !path.includes('/auth/login')) {
      show('login');
      throw new Error('登录已过期');
    }
    const payload = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(payload.error?.message || '请求失败');
    return payload.data;
  }

  function cacheLocal() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({
        categories: state.categories, transactions: state.transactions, revision: state.revision
      }));
    } catch (e) { /* 隐私模式下忽略 */ }
  }

  let syncRunning = false;
  let syncAgain = false;
  function save() {
    cacheLocal();
    syncNow();
  }
  async function syncNow() {
    if (syncRunning) { syncAgain = true; return; }
    syncRunning = true;
    try {
      do {
        syncAgain = false;
        const data = await api('/api/sync', {
          method: 'POST',
          body: { expected_revision: state.revision || 0, categories: state.categories, transactions: state.transactions }
        });
        state.revision = data.revision;
        cacheLocal();
      } while (syncAgain);
    } catch (e) {
      toast(e.message || '同步失败，请检查网络');
      if (String(e.message).includes('刷新')) await bootstrap({ keepScreen: true }).catch(() => {});
    } finally {
      syncRunning = false;
    }
  }

  async function bootstrap(opts = {}) {
    const data = await api('/api/bootstrap');
    state.categories = data.categories;
    state.transactions = data.transactions;
    state.revision = data.revision;
    USER_TZ = data.user.timezone || USER_TZ;
    cacheLocal();
    if (!opts.keepScreen) routeInitial();
    else refreshMonthViews();
  }

  /* ---------------- 浮层：toast / dialog / sheet ---------------- */
  let toastTimer;
  function toast(msg) {
    const el = $('#toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 1900);
  }

  function confirmDialog({ title, text, okText = '确定', danger = false, onOk }) {
    $('#dialog-title').textContent = title;
    $('#dialog-text').textContent = text || '';
    const ok = $('#dialog-ok');
    ok.textContent = okText;
    ok.className = danger ? 'danger' : 'ok';
    $('#overlay').classList.add('show');
    $('#dialog').classList.add('show');
    ok.onclick = () => { closeFloat(); onOk && onOk(); };
  }

  function openSheet({ title, desc, html, onMount }) {
    $('#sheet-title').textContent = title;
    $('#sheet-desc').textContent = desc || '';
    $('#sheet-body').innerHTML = html || '';
    $('#overlay').classList.add('show');
    $('#sheet').classList.add('show');
    if (onMount) onMount($('#sheet-body'));
  }

  function closeFloat() {
    $('#overlay').classList.remove('show');
    $('#sheet').classList.remove('show');
    $('#dialog').classList.remove('show');
  }

  /* ---------------- 路由 ---------------- */
  const SCREENS = ['login', 'home', 'add', 'list', 'stats', 'categories', 'me'];
  const TAB_OF = { home: 'home', list: 'list', stats: 'stats', me: 'me' };

  function show(name, opts) {
    opts = opts || {};
    if (SCREENS.indexOf(name) === -1) name = 'home';
    state.screen = name;
    $$('.screen').forEach((s) => s.classList.toggle('active', s.id === 'screen-' + name));
    const target = $('#screen-' + name);
    $('#device').classList.toggle('tabbed', target.dataset.tabbed === '1');
    $$('.tab').forEach((b) => b.classList.toggle('on', b.dataset.tab === TAB_OF[name]));
    $$('#screen-index button').forEach((b) => b.classList.toggle('on', b.dataset.jump === name));
    closeFloat();
    cancelPull(true);

    if (name === 'home') renderHome();
    if (name === 'list') renderList();
    if (name === 'stats') renderStats();
    if (name === 'categories') renderCategories();
    if (name === 'add') renderAdd();

    if (!opts.keepScroll) {
      const body = $('.screen-body', target);
      if (body) body.scrollTop = 0;
    }
  }

  /* ---------------- 首页 ---------------- */
  function renderHome() {
    const m = state.month;
    $('#home-month').textContent = monthLabel(m);
    const t = totals(inMonth(m));
    $('#home-expense').textContent = money(t.expense);
    $('#home-income').textContent = '¥' + money(t.income);
    $('#home-balance').textContent = '¥' + money(t.balance);
    const dayN = m === TODAY.slice(0, 7) ? Number(TODAY.slice(8, 10)) : daysInMonth(m);
    $('#home-avg').textContent = '¥' + money(Math.round(t.expense / Math.max(dayN, 1)));
    $('#home-hero-cap').textContent = m === TODAY.slice(0, 7) ? '本月支出' : monthLabel(m) + '支出';

    const todayTx = used().filter((x) => x.occurredDate === TODAY);
    const todayTotals = totals(todayTx);
    $('#home-today-exp').textContent = '¥' + money(todayTotals.expense);
    $('#home-today-inc').textContent = '¥' + money(todayTotals.income);

    // 快捷分类：usage_count 优先，冷启动按 sort_order
    const quick = state.categories
      .filter((c) => c.parentId && c.type === 'expense' && !c.isArchived)
      .sort((a, b) => {
        if (b.usageCount !== a.usageCount) return b.usageCount - a.usageCount;   // 1. 记账次数多的在前
        const al = a.lastUsedAt || '', bl = b.lastUsedAt || '';
        if (al !== bl) return al < bl ? 1 : -1;                                   // 2. 最近用过的在前
        return a.sortOrder - b.sortOrder;                                         // 3. 最后按人工排序
      })
      .slice(0, 9);
    $('#home-quick').innerHTML = quick.map((c) => {
      const p = cat(c.parentId);
      return `<button data-act="quick-add" data-cat="${c.id}">
        <span class="q-ico" style="background:${hexA(p ? p.color : '#999', .14)}">${c.icon || '•'}</span>
        <span>${esc(c.name)}</span>
      </button>`;
    }).join('');

    const recent = inMonth(m).sort(sortDesc).slice(0, 6);
    $('#home-recent').innerHTML = recent.length
      ? '<div class="tx-list">' + recent.map(txRow).join('') + '</div>'
      : '<div class="empty">这个月还没有记录<br>点底部「＋」记下第一笔</div>';
  }

  function hexA(hex, a) {
    const h = (hex || '#94A3B8').replace('#', '');
    const n = parseInt(h.length === 3 ? h.split('').map((x) => x + x).join('') : h, 16);
    return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
  }

  const sortDesc = (a, b) => (a.occurredAt < b.occurredAt ? 1 : a.occurredAt > b.occurredAt ? -1 : (a.id < b.id ? 1 : -1));

  function txRow(t) {
    const p = cat(t.parentCategoryId);
    const c = cat(t.categoryId);
    const sign = t.type === 'expense' ? '-' : '+';
    // 副标题：小类（与大类同名就省略）+ 商家 + 支付方式；备注已经在标题里，不重复
    const sub = [c && c.name !== (p && p.name) ? c.name : '', t.merchant,
                 t.paymentMethod ? PAYMENTS[t.paymentMethod] : ''].filter(Boolean).join(' · ');
    return `<button class="tx" data-act="edit" data-id="${t.id}">
      <span class="ico" style="background:${hexA(p ? p.color : '#94a3b8', .13)}">${(c && c.icon) || (p && p.icon) || '•'}</span>
      <span class="mid">
        <span class="n">${esc(p ? p.name : '未分类')}${t.note ? `<span style="font-weight:400;color:var(--ink-3);font-size:12px">${esc(t.note)}</span>` : ''}</span>
        <span class="s">${esc(sub || '—')}</span>
      </span>
      <span class="amt ${t.type === 'expense' ? 'exp' : 'inc'}"><small>${sign}¥</small>${money(t.amountCents)}</span>
    </button>`;
  }

  /* ---------------- 流水页 ---------------- */
  function renderList() {
    const m = state.month;
    $('#list-month').textContent = monthLabel(m);
    const monthAll = inMonth(m);
    const t = totals(monthAll);
    $('#list-exp').textContent = '¥' + money(t.expense);
    $('#list-inc').textContent = '¥' + money(t.income);

    // 筛选条：全部 / 支出 / 收入 / 各大类
    const chips = [];
    chips.push({ id: 'all', label: '全部', on: state.filter.type === 'all' && !state.filter.parentId });
    chips.push({ id: 'expense', label: '支出', on: state.filter.type === 'expense' && !state.filter.parentId });
    chips.push({ id: 'income', label: '收入', on: state.filter.type === 'income' && !state.filter.parentId });
    ['expense', 'income'].forEach((type) => {
      parents(type).forEach((p) => {
        chips.push({ id: 'p:' + p.id, label: p.icon + ' ' + p.name, on: state.filter.parentId === p.id });
      });
    });
    $('#list-filters').innerHTML = chips.map((c) =>
      `<button class="chip ${c.on ? 'on' : ''}" data-act="filter" data-id="${c.id}">${esc(c.label)}</button>`
    ).join('');

    // 过滤
    let rows = monthAll;
    if (state.filter.type !== 'all' && !state.filter.parentId) rows = rows.filter((r) => r.type === state.filter.type);
    if (state.filter.parentId) rows = rows.filter((r) => r.parentCategoryId === state.filter.parentId);
    const kw = state.filter.keyword.trim();
    if (kw) rows = rows.filter((r) => (r.note || '').includes(kw) || (r.merchant || '').includes(kw));
    rows = rows.sort(sortDesc);

    $('#list-count').textContent = rows.length + ' 笔';

    if (!rows.length) {
      $('#list-body').innerHTML = '<div class="empty"><div class="big">🧾</div>' +
        (monthAll.length ? '没有符合筛选条件的记录' : '这个月还没有记录<br>点击底部「＋」记下第一笔吧') + '</div>';
      return;
    }

    // 按日期分组
    const groups = [];
    rows.forEach((r) => {
      const last = groups[groups.length - 1];
      if (!last || last.date !== r.occurredDate) groups.push({ date: r.occurredDate, items: [r] });
      else last.items.push(r);
    });

    $('#list-body').innerHTML = groups.map((g) => {
      const sum = totals(g.items);
      const sumTxt = [
        sum.expense ? `<span style="color:var(--expense)">支出 ¥${money(sum.expense)}</span>` : '',
        sum.income ? `<span style="color:var(--income)">收入 ¥${money(sum.income)}</span>` : ''
      ].filter(Boolean).join(' · ');
      return `<div class="tx-group">
        <div class="tx-date"><span>${weekdayLabel(g.date)}</span><span class="sum">${sumTxt}</span></div>
        <div class="tx-list">${g.items.map(txRow).join('')}</div>
      </div>`;
    }).join('');
  }

  /* ---------------- 统计页 ---------------- */
  const OTHER_COLOR = '#CBD5E1';

  function renderStats() {
    const m = state.month;
    const type = state.statsType;
    $('#stats-month').textContent = monthLabel(m);

    const t = totals(inMonth(m));
    $('#stats-exp').textContent = '¥' + money(t.expense);
    $('#stats-inc').textContent = '¥' + money(t.income);
    const bal = $('#stats-bal');
    bal.textContent = '¥' + money(t.balance);
    bal.className = 'v ' + (t.balance >= 0 ? 'pos' : 'neg');
    $('#stats-k1').textContent = '支出';
    $$('#stats-type-seg button').forEach((b) => b.classList.toggle('on', b.dataset.type === type));
    $('#stats-type-seg').className = 'seg ' + (type === 'expense' ? 'on-exp' : 'on-inc');

    const list = inMonth(m, type);
    const total = totals(list)[type === 'expense' ? 'expense' : 'income'];

    // 大类构成（占比 < 2% 折叠为「其他」）
    const groups = byParent(list);
    const kept = [];
    const folded = [];
    groups.forEach((g) => {
      const pct = total ? (g.cents / total) * 100 : 0;
      if (pct < 2 && groups.length > 1) folded.push(g); else kept.push(g);
    });
    const view = kept.map((g) => ({ ...g }));
    if (folded.length) {
      view.push({
        id: '__other', name: '其他 ' + folded.length + ' 项', icon: '…', color: OTHER_COLOR,
        cents: folded.reduce((s, x) => s + x.cents, 0), count: folded.reduce((s, x) => s + x.count, 0),
        folded
      });
    }

    $('#stats-donut-title').textContent = type === 'expense' ? '支出构成' : '收入构成';
    $('#stats-donut-sub').textContent = '按大类';
    renderDonut(view, total, type);
    $('#stats-legend').innerHTML = view.slice(0, 5).map((g) => {
      const pct = total ? (g.cents / total) * 100 : 0;
      return `<div class="item" data-act="drill" data-id="${g.id}" style="cursor:pointer">
        <span class="dot" style="background:${g.color}"></span>
        <span class="nm">${esc(g.name)}</span>
        <span class="pc">${pct.toFixed(1)}%</span>
      </div>`;
    }).join('');

    // 排行（小类 Top 6 + 大类口径切换说明）
    const childRows = byChild(list);
    const maxChild = childRows.length ? childRows[0].cents : 1;
    $('#stats-rank-title').textContent = type === 'expense' ? '类别排行' : '收入来源排行';
    $('#stats-rank').innerHTML = childRows.slice(0, 6).map((r) => {
      const pct = total ? (r.cents / total) * 100 : 0;
      const p = cat(r.parentId);
      return `<button class="rank-row" data-act="drill" data-id="${r.parentId}">
        <span class="top">
          <span class="nm">${r.icon} ${esc(r.name)}</span>
          <span style="font-size:11px;color:var(--ink-3)">${r.count} 笔</span>
          <span class="spacer"></span>
          <span class="amt">¥${money(r.cents)}</span>
          <span class="pc">${pct.toFixed(1)}%</span>
        </span>
        <span class="rank-bar"><i style="width:${Math.max(2, (r.cents / maxChild) * 100)}%;background:${p ? p.color : '#94A3B8'}"></i></span>
      </button>`;
    }).join('') || '<div class="empty">本月暂无数据</div>';

    // 每日趋势
    const daily = byDay(list, m);
    const max = Math.max.apply(null, daily.concat([1]));
    const peakIdx = daily.indexOf(Math.max.apply(null, daily));
    const todayIdx = m === TODAY.slice(0, 7) ? Number(TODAY.slice(8, 10)) - 1 : -1;
    $('#stats-trend').innerHTML = daily.map((v, i) => {
      const h = v ? Math.max(6, Math.round((v / max) * 100)) : 2;
      const cls = ['b', v ? 'has' : '', i === peakIdx && v ? 'peak' : '', i === todayIdx ? 'today' : ''].join(' ');
      return `<span class="${cls}" style="height:${h}%" title="${i + 1}日 ¥${money(v)}"></span>`;
    }).join('');
    $('#stats-trend-axis').innerHTML = daily.map((v, i) =>
      `<span>${(i + 1) % 5 === 0 || i === 0 ? (i + 1) : ''}</span>`
    ).join('');

    const peakVal = daily[peakIdx] || 0;
    $('#stats-trend-peak').textContent = peakVal ? '峰值 ' + peakIdx + 1 + '日 ¥' + money(peakVal) : '';
    $('#stats-trend-sub').textContent = type === 'expense' ? '按天' : '按天（收入）';

    const spent = daily.reduce((a, b) => a + b, 0);
    const rest = daily.filter((v, i) => i !== peakIdx);
    const restAvg = rest.length ? rest.reduce((a, b) => a + b, 0) / rest.filter((v) => v > 0).length : 0;
    $('#stats-insight').innerHTML = type === 'expense' && peakVal
      ? `本月最大单日支出出现在 <b>${peakIdx + 1} 日</b>（¥${money(peakVal)}），其余记账日平均 ¥${money(Math.round(restAvg || 0))}。
         ${total && peakVal / total > 0.3 ? '单日占比超过 30%，多半是房租/学费这类固定大额，看趋势时可以先剔除。' : '整体支出比较平稳。'}`
      : '本月暂无支出记录。';
  }

  function renderDonut(view, total, type) {
    const size = 132, thickness = 17;
    const r = (size - thickness) / 2;
    const c = 2 * Math.PI * r;
    let off = 0;
    const segs = view.filter((g) => g.cents > 0).map((g) => {
      const len = total ? (g.cents / total) * c : 0;
      const gap = len > 14 ? 2 : 0;
      const draw = Math.max(len - gap, 0.5);
      const seg = `<circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none"
        stroke="${g.color}" stroke-width="${thickness}" stroke-linecap="butt"
        stroke-dasharray="${draw} ${c - draw}" stroke-dashoffset="${-off}"></circle>`;
      off += len;
      return seg;
    }).join('');
    const center = `<div class="center">
        <div class="k">${type === 'expense' ? '总支出' : '总收入'}</div>
        <div class="v">¥${(total / 100).toLocaleString('zh-CN', { maximumFractionDigits: 0 })}</div>
      </div>`;
    $('#stats-donut').innerHTML = `<svg width="${size}" height="${size}">
        <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="#F1F3F6" stroke-width="${thickness}"></circle>
        ${segs}
      </svg>${center}`;
  }

  function drill(parentId) {
    const m = state.month, type = state.statsType;
    if (parentId === '__other') {
      const list = inMonth(m, type);
      const total = totals(list)[type === 'expense' ? 'expense' : 'income'];
      const folded = byParent(list).filter((g) => total && (g.cents / total) * 100 < 2);
      openSheet({
        title: '被折叠的小占比大类',
        desc: '占比低于 2% 的分类合并显示，点开仍可看到明细',
        html: folded.map((g) => `<button class="sheet-row" data-act="drill" data-id="${g.id}">
            <span class="ico">${g.icon}</span><span>${esc(g.name)}</span><span class="spacer"></span>
            <span style="color:var(--ink-3);font-size:12.5px">¥${money(g.cents)}</span></button>`).join('')
      });
      return;
    }
    const p = cat(parentId);
    if (!p) return;
    const list = inMonth(m, type).filter((t) => t.parentCategoryId === parentId);
    const sub = byChild(list);
    const total = totals(list)[type === 'expense' ? 'expense' : 'income'];
    const max = sub.length ? sub[0].cents : 1;
    openSheet({
      title: p.icon + ' ' + p.name,
      desc: monthLabel(m) + ' · ' + sub.length + ' 个小类 · 合计 ¥' + money(total),
      html: sub.map((r) => `<button class="sheet-row" data-act="drill-sub" data-parent="${parentId}" data-id="${r.id}">
          <span class="ico">${r.icon}</span>
          <span style="flex:1">${esc(r.name)}<div style="font-size:11px;color:var(--ink-3);margin-top:2px">${r.count} 笔</div></span>
          <span style="font-weight:600;font-variant-numeric:tabular-nums">¥${money(r.cents)}</span>
          <span style="color:var(--ink-3);font-size:11.5px;width:42px;text-align:right">${(r.cents / total * 100).toFixed(0)}%</span>
        </button>`).join('') +
        `<div style="margin-top:14px"><button class="btn btn-ghost" data-act="drill-list" data-parent="${parentId}" style="background:#f4f6f8">查看该大类流水（${list.length} 笔）</button></div>`
    });
  }

  /* ---------------- 分类管理 ---------------- */
  const ICON_POOL = ['🏷️', '🐱', '🎁', '🍰', '🎧', '🧸', '🚲', '🌿', '🪴', '🍵', '🎹', '🧩'];
  const COLOR_POOL = ['#F59E0B', '#EF4444', '#3B82F6', '#8B5CF6', '#10B981', '#6366F1', '#06B6D4', '#EC4899', '#84CC16', '#F97316'];

  function renderCategories() {
    const type = state.catType;
    $$('#cat-type-seg button').forEach((b) => b.classList.toggle('on', b.dataset.type === type));

    const body = $('#cat-body');
    const list = parents(type, true);
    body.innerHTML = list.map((p) => {
      const kids = allChildren(p.id);
      const active = kids.filter((k) => !k.isArchived);
      const usedCount = used().filter((t) => t.parentCategoryId === p.id).length;
      return `<div class="cat-card ${p.isArchived ? 'arch' : ''}" data-parent="${p.id}">
        <div class="cat-card-head">
          <div class="ico" style="background:${hexA(p.color, .14)}">${p.icon || '🏷️'}</div>
          <div>
            <div class="nm">${esc(p.name)}</div>
            <div class="cnt">${active.length} 个小类 · 已用 ${usedCount} 笔</div>
          </div>
          <span class="spacer"></span>
          <button class="edit" data-act="cat-menu" data-id="${p.id}">编辑</button>
        </div>
        <div class="sub-chips">
          ${kids.map((k) => `<button class="sub-chip ${k.isArchived ? 'arch' : ''}" data-act="sub-menu" data-id="${k.id}">
              ${k.icon || ''} ${esc(k.name)}${k.isDefault ? '<span class="bd">兜底</span>' : ''}
            </button>`).join('')}
          <button class="sub-chip add" data-act="add-sub" data-id="${p.id}">＋ 新增小类</button>
        </div>
        <div class="add-cat-row" style="display:none" data-add-row="${p.id}">
          <input placeholder="输入小类名称，回车保存" maxlength="12">
          <button data-act="save-sub" data-id="${p.id}">保存</button>
        </div>
      </div>`;
    }).join('');
  }

  function addSubInline(parentId) {
    const card = $('[data-parent="' + parentId + '"]');
    const row = card && card.querySelector('[data-add-row]');
    if (!row) return;
    row.style.display = 'flex';
    const input = row.querySelector('input');
    input.value = '';
    input.focus();
    input.onkeydown = (e) => { if (e.key === 'Enter') saveSub(parentId); };
  }

  function saveSub(parentId) {
    const card = $('[data-parent="' + parentId + '"]');
    const input = card.querySelector('[data-add-row] input');
    const name = input.value.trim();
    if (!name) { toast('请输入小类名称'); return; }
    if (state.categories.some((c) => c.parentId === parentId && c.name === name)) {
      toast('同层已有同名小类'); return;
    }
    const p = cat(parentId);
    const siblings = allChildren(parentId);
    const nextSort = siblings.length ? siblings[siblings.length - 1].sortOrder + 10 : 10;
    state.categories.push({
      id: 'cat_' + Date.now().toString(36),
      parentId: parentId, type: p.type, name: name,
      icon: ICON_POOL[Math.floor(Math.random() * ICON_POOL.length)],
      color: null, sortOrder: nextSort, isDefault: 0, isSystem: 0,
      isArchived: 0, usageCount: 0, lastUsedAt: null
    });
    save();
    renderCategories();
    toast('已新增小类「' + name + '」');
  }

  function openAddSubSheet(parentId) {
    const p = cat(parentId);
    if (!p) return;
    let icon = ICON_POOL[0];
    openSheet({
      title: '新增小类',
      desc: '保存后会自动选中，当前输入的金额和备注不会丢失',
      html: `<input id="new-sub-name" placeholder="小类名称，如：演出票务" maxlength="12"
              style="width:100%;border:1px solid var(--line);border-radius:10px;padding:12px;font:inherit;font-size:14px;outline:none">
             <div style="margin:12px 0 8px;font-size:12px;color:var(--ink-3)">图标</div>
             <div id="new-sub-icons" style="display:flex;gap:8px;flex-wrap:wrap"></div>
             <button class="btn btn-primary" id="save-new-sub" style="margin-top:16px">保存并选中</button>`,
      onMount: (root) => {
        const icons = root.querySelector('#new-sub-icons');
        icons.innerHTML = ICON_POOL.map((ic, i) =>
          `<button type="button" data-icon="${ic}" aria-label="图标 ${ic}" style="width:36px;height:36px;border-radius:12px;border:2px solid ${i === 0 ? 'var(--primary)' : 'transparent'};background:#f4f6f8;font-size:18px;cursor:pointer">${ic}</button>`
        ).join('');
        icons.onclick = (e) => {
          const b = e.target.closest('[data-icon]');
          if (!b) return;
          icon = b.dataset.icon;
          icons.querySelectorAll('button').forEach((x) => x.style.borderColor = x === b ? 'var(--primary)' : 'transparent');
        };
        const input = root.querySelector('#new-sub-name');
        input.focus();
        const submit = () => {
          const name = input.value.trim();
          if (!name) { toast('请输入小类名称'); return; }
          if (state.categories.some((c) => c.parentId === parentId && c.name === name)) { toast('同层已有同名小类'); return; }
          const siblings = allChildren(parentId);
          const nextSort = siblings.length ? siblings[siblings.length - 1].sortOrder + 10 : 10;
          const id = 'cat_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
          state.categories.push({
            id: id, parentId: parentId, type: p.type, name: name, icon: icon,
            color: null, sortOrder: nextSort, isDefault: 0, isSystem: 0,
            isArchived: 0, usageCount: 0, lastUsedAt: null
          });
          save();
          closeFloat();
          if (state.add) {
            state.add.parentId = parentId;
            state.add.categoryId = id;
            renderAdd();
          }
          toast('已新增小类「' + name + '」');
        };
        root.querySelector('#save-new-sub').onclick = submit;
        input.onkeydown = (e) => { if (e.key === 'Enter') submit(); };
      }
    });
  }

  /* ---------------- 记账页 ---------------- */
  function newAddState(type, presetCategoryId) {
    const st = {
      id: null, type: type || 'expense', amount: '',
      parentId: null, categoryId: null,
      date: TODAY, time: '12:35', note: '', merchant: '', payment: null
    };
    if (presetCategoryId) {
      const c = cat(presetCategoryId);
      if (c) { st.categoryId = c.id; st.parentId = c.parentId; }
    } else {
      // 默认停在「最常用」的大类上，但不预选小类：
      // 允许用户「只选大类就保存」，后端落到该大类的兜底小类（PRD 6.3 校验规则）
      const mostUsed = parents(st.type)
        .map((p) => ({ p, score: children(p.id).reduce((s, k) => s + (k.usageCount || 0), 0), order: p.sortOrder }))
        .sort((a, b) => (b.score - a.score) || (a.order - b.order))[0];
      st.parentId = mostUsed ? mostUsed.p.id : null;
      st.categoryId = null;
    }
    return st;
  }

  function normalizedNoteText(s) {
    return String(s || '').toLowerCase().replace(/\s+/g, '');
  }

  function noteMatchedCategory(note, type) {
    const text = normalizedNoteText(note);
    if (!text) return null;
    const kids = state.categories.filter((c) => c.parentId && c.type === type && !c.isArchived);
    const exact = kids.filter((c) => normalizedNoteText(c.name) === text);
    if (exact.length === 1) return exact[0];
    const hits = kids.filter((c) => {
      const name = normalizedNoteText(c.name);
      return name && text.includes(name);
    });
    const longest = hits.reduce((n, c) => Math.max(n, normalizedNoteText(c.name).length), 0);
    const best = hits.filter((c) => normalizedNoteText(c.name).length === longest);
    return best.length === 1 ? best[0] : null;
  }

  function autoPickCategoryFromNote() {
    const a = state.add;
    if (!a || a.id) return false;
    const c = noteMatchedCategory(a.note, a.type);
    if (!c || a.categoryId === c.id) return false;
    a.parentId = c.parentId;
    a.categoryId = c.id;
    return true;
  }

  function openAdd(opts) {
    opts = opts || {};
    if (opts.editId) {
      const t = state.transactions.find((x) => x.id === opts.editId);
      if (!t) return;
      state.add = {
        id: t.id, type: t.type, amount: (t.amountCents / 100).toFixed(2),
        parentId: t.parentCategoryId, categoryId: t.categoryId,
        date: t.occurredDate, time: timeInUserTz(t.occurredAt), note: t.note || '',
        merchant: t.merchant || '', payment: t.paymentMethod || 'wechat'
      };
    } else if (opts.presetCategoryId) {
      state.add = newAddState('expense', opts.presetCategoryId);
    } else {
      state.add = newAddState('expense');
    }
    show('add');
  }

  function renderAdd() {
    const a = state.add;
    if (!a) return;
    $$('#add-type-seg button').forEach((b) => b.classList.toggle('on', b.dataset.type === a.type));
    $('#add-type-seg').className = 'seg ' + (a.type === 'expense' ? 'on-exp' : 'on-inc');
    $('#add-del-btn').style.visibility = a.id ? 'visible' : 'hidden';
    $('#add-cap').textContent = a.type === 'expense' ? '支出金额' : '收入金额';
    $('#btn-save-again').style.display = a.id ? 'none' : '';

    const val = $('#add-amount');
    val.textContent = a.amount || '0.00';
    val.className = 'val ' + (a.amount ? (a.type === 'expense' ? 'exp' : 'inc') : 'placeholder');

    // 大类横向胶囊：记账时「其他」固定放最后，分类管理仍保留原始排序
    const addParents = parents(a.type).filter((p) => !p.isArchived)
      .sort((x, y) => Number(x.name === '其他') - Number(y.name === '其他'));
    $('#add-pills').innerHTML = addParents.map((p) =>
      `<button class="pill ${p.id === a.parentId ? 'on' : ''}" data-act="pick-parent" data-id="${p.id}">
        <span>${p.icon}</span>${esc(p.name)}
      </button>`
    ).join('') + `<button class="pill dashed" data-act="add-parent-inline">＋ 新增大类</button>`;

    // 小类宫格（4 列）
    const kids = a.parentId ? children(a.parentId) : [];
    $('#add-grid').innerHTML = kids.map((k) =>
      `<button class="cat-cell ${k.id === a.categoryId ? 'on' : ''}" data-act="pick-child" data-id="${k.id}">
        <span class="ico">${k.icon || '•'}</span><span class="nm">${esc(k.name)}</span>
      </button>`
    ).join('') + `<button class="cat-cell dashed" data-act="add-sub-inline"><span class="ico">＋</span><span class="nm">新增小类</span></button>`;

    const p = a.parentId ? cat(a.parentId) : null;
    const c = a.categoryId ? cat(a.categoryId) : null;
    const def = a.parentId ? defaultChild(a.parentId) : null;
    $('#add-picked').textContent = c ? (p ? p.name + ' / ' : '') + c.name
      : (p ? p.name + ' / 未细分' : '未选择');
    const hint = $('#add-hint');
    if (p && !c && def) {
      hint.style.display = '';
      hint.innerHTML = '不选小类也可以保存，会自动记入「' + esc(p.name) + ' / ' + esc(def.name) + '」。';
    } else if (p && !c) {
      hint.style.display = '';
      hint.textContent = '请选择一个小类，或点「新增小类」新建一个。';
    } else {
      hint.style.display = 'none';
    }

    $('#add-date').textContent = relativeDay(a.date) + ' ' + a.time;
    const payEl = $('#add-pay');
    if (payEl) payEl.textContent = PAYMENTS[a.payment] || '未选择';
    $('#add-note').value = a.note || '';
    const merchantInput = $('#add-merchant');
    if (merchantInput) merchantInput.value = a.merchant || '';
    $('#btn-save').disabled = !(Number(a.amount) > 0 && a.parentId);
  }

  function keypadInput(k) {
    const a = state.add;
    if (!a) return;
    let v = a.amount;
    if (k === 'del') { v = v.slice(0, -1); }
    else if (k === '.') { if (!v.includes('.')) v = (v || '0') + '.'; }
    else {
      const parts = v.split('.');
      if (parts[1] && parts[1].length >= 2) return;      // 最多两位小数
      if (!parts[1] && parts[0].length >= 7) return;     // 整数最多 7 位
      if (v === '0') v = k; else v = v + k;
    }
    a.amount = v;
    renderAdd();
  }

  function saveTransaction(again) {
    const a = state.add;
    if (!(Number(a.amount) > 0)) { toast('请输入大于 0 的金额'); return; }
    if (!a.parentId) { toast('请选择一个分类'); return; }
    if (!a.categoryId) {                  // PRD 6.3：未选小类 → 自动落到「其他 / 未细分」
      const d = defaultChild(a.parentId) || children(a.parentId)[0];
      if (!d) { toast('这个大类下还没有小类'); return; }
      a.categoryId = d.id;
    }

    const cents = toCents(a.amount);
    if (cents > 999999999) { toast('金额超出上限'); return; }

    const target = a.id ? state.transactions.find((t) => t.id === a.id) : null;
    if (target) {
      Object.assign(target, {
        type: a.type, amountCents: cents, categoryId: a.categoryId, parentCategoryId: a.parentId,
        occurredDate: a.date, occurredAt: zonedDateTimeToUtc(a.date, a.time),
        note: a.note || null, merchant: a.merchant || null, paymentMethod: a.payment, updatedAt: new Date().toISOString()
      });
    } else {
      const id = 'tx_' + Date.now().toString(36);
      state.transactions.push({
        id: id, type: a.type, amountCents: cents,
        categoryId: a.categoryId, parentCategoryId: a.parentId,
        occurredDate: a.date, occurredAt: zonedDateTimeToUtc(a.date, a.time),
        note: a.note || null, merchant: a.merchant || null, paymentMethod: a.payment,
        clientToken: id, deletedAt: null
      });
      // 相当于 UPDATE categories SET usage_count = usage_count+1, last_used_at = now
      const c = cat(a.categoryId);
      if (c) { c.usageCount = (c.usageCount || 0) + 1; c.lastUsedAt = new Date().toISOString(); }
    }
    save();
    state.month = a.date.slice(0, 7);
    toast(target ? '已更新' : '已记录');

    if (again && !target) {
      const keep = { type: a.type, parentId: a.parentId, categoryId: a.categoryId, date: a.date, time: a.time, payment: a.payment };
      state.add = Object.assign(newAddState(keep.type), { parentId: keep.parentId, categoryId: keep.categoryId, date: keep.date, time: keep.time, amount: '' });
      renderAdd();
    } else {
      show('home');
    }
  }

  /* ---------------- 事件分发 ---------------- */
  document.addEventListener('click', function (e) {
    const el = e.target.closest('[data-act],[data-tab],[data-jump]');
    if (!el) return;
    const act = el.dataset.act;

    if (el.dataset.tab) { show(el.dataset.tab); return; }
    if (el.dataset.jump) { show(el.dataset.jump); return; }

    switch (act) {
      case 'add': openAdd({}); break;
      case 'quick-add': openAdd({ presetCategoryId: el.dataset.cat }); break;
      case 'go-stats': show('stats'); break;
      case 'go-list': show('list'); break;
      case 'go-categories': show('categories'); break;
      case 'back': show('home'); break;

      case 'prev-month': state.month = shiftMonth(state.month, -1); refreshMonthViews(); break;
      case 'next-month': state.month = shiftMonth(state.month, 1); refreshMonthViews(); break;
      case 'pick-month': openMonthSheet(); break;

      case 'filter': {
        const id = el.dataset.id;
        if (id === 'all') { state.filter.type = 'all'; state.filter.parentId = null; }
        else if (id === 'expense' || id === 'income') { state.filter.type = id; state.filter.parentId = null; }
        else if (id.indexOf('p:') === 0) { state.filter.parentId = id.slice(2); state.filter.type = 'all'; }
        renderList();
        break;
      }

      case 'edit': openAdd({ editId: el.dataset.id }); break;

      case 'pick-parent': {
        state.add.parentId = el.dataset.id;
        state.add.categoryId = null;      // 交给用户选小类；不选就走兜底
        renderAdd();
        break;
      }
      case 'pick-child': state.add.categoryId = el.dataset.id; renderAdd(); break;

      case 'add-parent-inline':
      case 'add-parent': openAddParentSheet(); break;
      case 'add-sub-inline': openAddSubSheet(state.add.parentId); break;
      case 'add-sub': addSubInline(el.dataset.id); break;
      case 'save-sub': saveSub(el.dataset.id); break;

      case 'add-cancel': show('home'); break;
      case 'add-delete': {
        const a = state.add;
        if (!a || !a.id) break;
        confirmDialog({
          title: '删除这条记录？', text: '删除后首页与统计会立刻更新。数据库里是软删除，误删可恢复。',
          okText: '删除', danger: true,
          onOk: () => {
            const t = state.transactions.find((x) => x.id === a.id);
            if (t) t.deletedAt = new Date().toISOString();
            save(); toast('已删除'); show('list');
          }
        });
        break;
      }

      case 'pick-date': openDateSheet(); break;
      case 'pick-pay': openPaySheet(); break;

      case 'drill': drill(el.dataset.id); break;
      case 'drill-sub': {
        const list = inMonth(state.month, state.statsType).filter((t) => t.categoryId === el.dataset.id);
        const c = cat(el.dataset.id);
        openSheet({
          title: (c ? c.icon + ' ' + c.name : '小类') + ' · ' + list.length + ' 笔',
          desc: '合计 ¥' + money(list.reduce((s, t) => s + t.amountCents, 0)),
          html: list.sort(sortDesc).map((t) => `<button class="sheet-row" data-act="edit-sheet" data-id="${t.id}">
              <span class="ico">${t.occurredDate.slice(8, 10)}日</span>
              <span style="flex:1">${esc(t.note || '—')}<div style="font-size:11px;color:var(--ink-3)">${timeInUserTz(t.occurredAt)}</div></span>
              <span style="font-weight:600">¥${money(t.amountCents)}</span>
            </button>`).join('')
        });
        break;
      }
      case 'edit-sheet': openAdd({ editId: el.dataset.id }); break;
      case 'drill-list': {
        const pid = el.dataset.parent;
        state.filter = { type: 'all', parentId: pid, keyword: '' };
        state.screen = 'list';
        closeFloat();
        show('list');
        break;
      }

      case 'cat-menu': openCategorySheet(el.dataset.id, 'parent'); break;
      case 'sub-menu': openCategorySheet(el.dataset.id, 'child'); break;

      case 'soon': toast('这个功能排在 v1.1'); break;
      case 'password': openPasswordSheet(); break;
      case 'export': openExportSheet(); break;
      case 'backup': openSheet({
        title: '数据备份',
        desc: '服务端每天 03:00 用 sqlite3 .backup 做一份，保留 30 天',
        html: `<div class="sheet-row"><span class="ico">🗂</span><span>最近备份<div style="font-size:11px;color:var(--ink-3)">2026-12-20 03:00 · 4.2 MB</div></span><span class="spacer"></span><span style="color:var(--income);font-size:12px">正常</span></div>
          <div class="sheet-row"><span class="ico">☁️</span><span>异地同步<div style="font-size:11px;color:var(--ink-3)">每日同步到对象存储</div></span><span class="spacer"></span><span style="color:var(--income);font-size:12px">正常</span></div>
          <div class="sheet-row"><span class="ico">⬇️</span><span>下载一份快照</span><span class="spacer"></span><span style="color:var(--ink-3);font-size:12px">v1.1</span></div>`
      }); break;
      case 'about': openSheet({
        title: '关于 Nano Ledger',
        desc: 'v1.0.0 · 记录每一笔，看懂每一月',
        html: `<div class="sheet-row"><span class="ico">🗄</span><span>数据存放</span><span class="spacer"></span><span style="color:var(--ink-3);font-size:12px">自有服务器 SQLite</span></div>
          <div class="sheet-row"><span class="ico">🔒</span><span>隐私</span><span class="spacer"></span><span style="color:var(--ink-3);font-size:12px">不接第三方</span></div>
          <div class="sheet-row"><span class="ico">📱</span><span>安装到主屏幕</span><span class="spacer"></span><span style="color:var(--primary);font-size:12px">Safari 分享 → 添加到主屏幕</span></div>`
      }); break;
      case 'logout':
        confirmDialog({
          title: '退出登录？', text: '当前设备的服务端会话会立即失效。',
          okText: '退出',
          onOk: async () => {
            try { await api('/api/auth/logout', { method: 'POST', body: {} }); } catch (e) {}
            show('login');
          }
        });
        break;
      case 'reset':
        confirmDialog({
          title: '重新同步数据？', text: '会从服务器重新读取分类和流水，本机未完成的输入会被覆盖。',
          okText: '同步',
          onOk: async () => {
            try {
              await bootstrap({ keepScreen: true });
              toast('已从服务器同步');
            } catch (e) { toast(e.message || '同步失败'); }
          }
        });
        break;

      case 'dialog-cancel': closeFloat(); break;
    }
  });

  function openPasswordSheet() {
    openSheet({
      title: '修改密码',
      desc: '服务端保存 scrypt 哈希；修改成功后其他设备会话会失效',
      html: `<input id="pw-old" type="password" placeholder="当前密码" autocomplete="current-password"
              style="width:100%;border:1px solid var(--line);border-radius:10px;padding:12px;font:inherit;font-size:14px;outline:none">
             <input id="pw-new" type="password" placeholder="新密码（至少 8 位）" autocomplete="new-password"
              style="width:100%;border:1px solid var(--line);border-radius:10px;padding:12px;font:inherit;font-size:14px;outline:none;margin-top:10px">
             <input id="pw-confirm" type="password" placeholder="再输入一次" autocomplete="new-password"
              style="width:100%;border:1px solid var(--line);border-radius:10px;padding:12px;font:inherit;font-size:14px;outline:none;margin-top:10px">
             <button class="btn btn-primary" id="pw-save" style="margin-top:16px">保存新密码</button>`,
      onMount: (root) => {
        root.querySelector('#pw-save').onclick = async () => {
          const oldPassword = root.querySelector('#pw-old').value;
          const next = root.querySelector('#pw-new').value;
          const confirm = root.querySelector('#pw-confirm').value;
          if (!oldPassword) { toast('请输入当前密码'); return; }
          if (next.length < 8) { toast('密码至少 8 位'); return; }
          if (next !== confirm) { toast('两次输入不一致'); return; }
          try {
            await api('/api/auth/password', { method: 'POST', body: { old_password: oldPassword, new_password: next } });
            closeFloat();
            toast('密码已更新');
          } catch (e) { toast(e.message || '修改失败'); }
        };
      }
    });
  }

  function csvEscape(value) {
    const s = String(value == null ? '' : value);
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  function transactionsCsv(rows) {
    const header = ['id', 'type', 'amount', 'parent_category', 'category', 'occurred_date', 'occurred_at', 'note', 'merchant', 'payment_method'];
    const lines = rows.sort(sortDesc).map((t) => {
      const p = cat(t.parentCategoryId);
      const c = cat(t.categoryId);
      return [
        t.id,
        t.type,
        (t.amountCents / 100).toFixed(2),
        p ? p.name : '',
        c ? c.name : '',
        t.occurredDate,
        t.occurredAt,
        t.note || '',
        t.merchant || '',
        t.paymentMethod || ''
      ].map(csvEscape).join(',');
    });
    return header.join(',') + '\n' + lines.join('\n');
  }

  function downloadText(filename, text, mime) {
    const blob = new Blob([text], { type: mime || 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function openExportSheet() {
    const monthRows = inMonth(state.month);
    openSheet({
      title: '导出 CSV',
      desc: '导出字段与数据库 transactions / categories 对齐；UTF-8，可直接用表格软件打开',
      html: `<button class="sheet-row" data-export="month"><span class="ico">🗓</span><span>导出当前月份<div style="font-size:11px;color:var(--ink-3)">${monthLabel(state.month)} · ${monthRows.length} 笔</div></span><span class="spacer"></span><span>›</span></button>
        <button class="sheet-row" data-export="all"><span class="ico">🗂</span><span>导出全部流水<div style="font-size:11px;color:var(--ink-3)">${used().length} 笔</div></span><span class="spacer"></span><span>›</span></button>`,
      onMount: (root) => {
        root.querySelectorAll('[data-export]').forEach((btn) => {
          btn.onclick = () => {
            const all = btn.dataset.export === 'all';
            const url = '/api/export/transactions.csv' + (all ? '' : '?month=' + encodeURIComponent(state.month));
            const a = document.createElement('a');
            a.href = url;
            a.download = `nano-ledger-${all ? 'all' : state.month}.csv`;
            document.body.appendChild(a);
            a.click();
            a.remove();
            closeFloat();
            toast('已开始导出');
          };
        });
      }
    });
  }

  function openMonthSheet(selectedYear) {
    const year = Number(selectedYear || state.month.slice(0, 4));
    const months = Array.from({ length: 12 }, (_, i) => `${year}-${pad(i + 1)}`);
    openSheet({
      title: '选择月份',
      desc: '左右切换年份，点击月份查看',
      html: `<div class="month-year-nav">
          <button data-year-step="-1" aria-label="上一年">‹</button>
          <span class="year-label">${year}年</span>
          <button data-year-step="1" aria-label="下一年">›</button>
        </div>
        <div class="month-grid">${months.map((m) =>
          `<button class="month-cell ${m === state.month ? 'on' : ''}" data-pick-month="${m}">${Number(m.slice(5))}月</button>`
        ).join('')}</div>`,
      onMount: (root) => {
        root.querySelectorAll('[data-year-step]').forEach((b) => {
          b.onclick = () => openMonthSheet(year + Number(b.dataset.yearStep));
        });
        root.querySelectorAll('[data-pick-month]').forEach((b) => {
          b.onclick = () => {
            state.month = b.dataset.pickMonth;
            refreshMonthViews();
            closeFloat();
          };
        });
      }
    });
  }

  function refreshMonthViews() {
    if (state.screen === 'home') renderHome();
    if (state.screen === 'list') renderList();
    if (state.screen === 'stats') renderStats();
  }

  /* ---------------- 下拉刷新 ---------------- */
  const PULL_START = 8;
  const PULL_THRESHOLD = 72;
  const PULL_HOLD = 70;
  const PULL_MAX = 112;
  const pull = {
    body: null,
    startX: 0,
    startY: 0,
    candidate: false,
    active: false,
    refreshing: false,
    distance: 0,
    job: 0,
    hideTimer: 0
  };

  async function pullRefreshData() {
    await bootstrap({ keepScreen: true });
    if (state.screen === 'categories') renderCategories();
  }

  function pullEl() { return $('#pull-refresh'); }
  function pullBodyOffset(body, distance, animated) {
    body.style.transition = animated ? 'transform .24s cubic-bezier(.2, .9, .28, 1)' : 'none';
    body.style.transform = distance > 0 ? `translateY(${distance}px)` : '';
  }
  function pullIndicator(distance, mode) {
    const el = pullEl();
    clearTimeout(pull.hideTimer);
    el.classList.add('visible');
    el.classList.toggle('loading', mode === 'loading');
    el.classList.toggle('done', mode === 'done');
    el.classList.toggle('error', mode === 'error');
    el.setAttribute('aria-hidden', 'false');
    el.style.setProperty('--pr-angle', `${Math.round(distance * 5)}deg`);
    $('.pr-check', el).textContent = mode === 'error' ? '!' : '✓';
    $('.pr-text', el).textContent = mode === 'loading' ? '正在刷新…'
      : mode === 'done' ? '已刷新'
      : mode === 'error' ? '刷新失败'
      : distance >= PULL_THRESHOLD ? '松开刷新' : '下拉刷新';

    if (mode === 'pull') {
      const progress = Math.min(distance / PULL_THRESHOLD, 1);
      el.style.opacity = String(Math.min(1, .35 + distance / 42));
      el.style.transform = `translate(-50%, ${Math.min(distance - 34, 30)}px) scale(${.76 + progress * .24})`;
    } else {
      el.style.opacity = '1';
      el.style.transform = 'translate(-50%, 0) scale(1)';
    }
  }
  function hidePullIndicator(instant) {
    const el = pullEl();
    clearTimeout(pull.hideTimer);
    el.style.opacity = '0';
    el.style.transform = 'translate(-50%, -22px) scale(.72)';
    el.setAttribute('aria-hidden', 'true');
    const clear = () => {
      el.classList.remove('visible', 'loading', 'done', 'error');
      el.style.removeProperty('--pr-angle');
    };
    if (instant) clear();
    else pull.hideTimer = setTimeout(clear, 220);
  }
  function cancelPull(instant) {
    pull.job++;
    pull.candidate = false;
    pull.active = false;
    pull.refreshing = false;
    pull.distance = 0;
    if (pull.body) pullBodyOffset(pull.body, 0, !instant);
    pull.body = null;
    hidePullIndicator(instant);
  }
  function finishPull(job, ok) {
    if (job !== pull.job) return;
    pullIndicator(PULL_HOLD, ok ? 'done' : 'error');
    setTimeout(() => {
      if (job !== pull.job) return;
      pull.refreshing = false;
      pull.distance = 0;
      if (pull.body) pullBodyOffset(pull.body, 0, true);
      pull.body = null;
      hidePullIndicator(false);
    }, ok ? 560 : 760);
  }
  async function runPullRefresh(body) {
    const job = ++pull.job;
    pull.refreshing = true;
    pull.active = false;
    pull.candidate = false;
    pull.distance = PULL_HOLD;
    pull.body = body;
    pullBodyOffset(body, PULL_HOLD, true);
    pullIndicator(PULL_HOLD, 'loading');
    try {
      await pullRefreshData();
      finishPull(job, true);
    } catch (e) {
      if (String(e.message || '').indexOf('登录已过期') === -1) toast(e.message || '刷新失败');
      finishPull(job, false);
    }
  }
  function initPullRefresh() {
    $$('.screen-body').forEach((body) => {
      body.addEventListener('touchstart', (e) => {
        if (pull.refreshing || e.touches.length !== 1 || body.scrollTop > 0 || !body.closest('.screen').classList.contains('active')) return;
        pull.body = body;
        pull.startX = e.touches[0].clientX;
        pull.startY = e.touches[0].clientY;
        pull.candidate = true;
        pull.active = false;
        pull.distance = 0;
      }, { passive: true });

      body.addEventListener('touchmove', (e) => {
        if (!pull.candidate || pull.body !== body || pull.refreshing || e.touches.length !== 1) return;
        const dx = e.touches[0].clientX - pull.startX;
        const dy = e.touches[0].clientY - pull.startY;
        if (dy > 0 && Math.abs(dx) > dy) {
          pull.candidate = false;
          return;
        }
        if (body.scrollTop > 0 || dy <= 0) {
          if (!pull.active) pull.candidate = false;
          return;
        }
        if (dy < PULL_START && !pull.active) return;
        e.preventDefault();
        pull.active = true;
        pull.distance = Math.min(PULL_MAX, dy * .58);
        pullBodyOffset(body, pull.distance, false);
        pullIndicator(pull.distance, 'pull');
      }, { passive: false });

      const release = () => {
        if (!pull.candidate || pull.body !== body || pull.refreshing) return;
        const distance = pull.distance;
        pull.candidate = false;
        pull.active = false;
        if (pull.active || distance > 0) {
          if (distance >= PULL_THRESHOLD) runPullRefresh(body);
          else {
            pull.distance = 0;
            pullBodyOffset(body, 0, true);
            hidePullIndicator(false);
            pull.body = null;
          }
        }
      };
      body.addEventListener('touchend', release, { passive: true });
      body.addEventListener('touchcancel', () => {
        if (!pull.refreshing && pull.body === body) cancelPull(false);
      }, { passive: true });
    });
  }

  /* ---------------- 各类底部选择器 ---------------- */
  function openAddParentSheet() {
    const type = state.add ? state.add.type : state.catType;
    openSheet({
      title: '新增大类',
      desc: '新建后会自动带一个「其他 · 未细分」兜底小类',
      html: `<input id="np-name" placeholder="大类名称，如：宠物" maxlength="12"
              style="width:100%;border:1px solid var(--line);border-radius:10px;padding:12px;font:inherit;font-size:14px;outline:none">
             <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px" id="np-colors"></div>
             <button class="btn btn-primary" id="np-save" style="margin-top:16px">保存并选中</button>`,
      onMount: (root) => {
        let color = COLOR_POOL[Math.floor(Math.random() * COLOR_POOL.length)];
        root.querySelector('#np-colors').innerHTML = COLOR_POOL.map((c) =>
          `<button data-c="${c}" style="width:28px;height:28px;border-radius:9px;border:2px solid ${c === color ? '#101828' : 'transparent'};background:${c};cursor:pointer"></button>`
        ).join('');
        root.querySelector('#np-colors').onclick = (e) => {
          const b = e.target.closest('[data-c]');
          if (!b) return;
          color = b.dataset.c;
          $$('[data-c]', root).forEach((x) => x.style.borderColor = x.dataset.c === color ? '#101828' : 'transparent');
        };
        root.querySelector('#np-save').onclick = () => {
          const name = root.querySelector('#np-name').value.trim();
          if (!name) { toast('请输入大类名称'); return; }
          if (state.categories.some((c) => !c.parentId && c.type === type && c.name === name)) { toast('已有同名大类'); return; }
          const pid = 'cat_' + Date.now().toString(36);
          const icon = ICON_POOL[Math.floor(Math.random() * ICON_POOL.length)];
          state.categories.push({
            id: pid, parentId: null, type: type, name: name, icon: icon, color: color,
            sortOrder: (parents(type).length + 1) * 10, isDefault: 0, isSystem: 0, isArchived: 0, usageCount: 0, lastUsedAt: null
          });
          state.categories.push({
            id: pid + '_other', parentId: pid, type: type, name: '其他' + name.slice(0, 2), icon: '📦',
            color: null, sortOrder: 10, isDefault: 1, isSystem: 0, isArchived: 0, usageCount: 0, lastUsedAt: null
          });
          save();
          closeFloat();
          if (state.add) { state.add.parentId = pid; state.add.categoryId = pid + '_other'; renderAdd(); }
          else renderCategories();
          toast('已新增大类「' + name + '」');
        };
      }
    });
  }

  function refreshCategoryViews() {
    if (state.screen === 'categories') renderCategories();
    else if (state.screen === 'add') renderAdd();
  }

  function siblingCategories(c) {
    return state.categories
      .filter((x) => x.type === c.type && (x.parentId || null) === (c.parentId || null))
      .sort((a, b) => a.sortOrder - b.sortOrder);
  }

  function moveCategory(c, delta) {
    const siblings = siblingCategories(c);
    const index = siblings.findIndex((x) => x.id === c.id);
    const other = siblings[index + delta];
    if (!other) { toast(delta < 0 ? '已经在最前面了' : '已经在最后面了'); return; }
    const tmp = c.sortOrder;
    c.sortOrder = other.sortOrder;
    other.sortOrder = tmp;
    save();
    closeFloat();
    refreshCategoryViews();
    toast('已调整顺序');
  }

  function openStyleSheet(c) {
    let icon = c.icon || ICON_POOL[0];
    let color = c.color || (cat(c.parentId) || {}).color || COLOR_POOL[0];
    const isParent = !c.parentId;
    openSheet({
      title: '编辑分类样式',
      desc: isParent ? '颜色会用于统计图表；小类默认继承大类颜色' : '小类可不设置颜色，默认继承大类',
      html: `<div style="font-size:12px;color:var(--ink-3);margin-bottom:8px">图标</div>
        <div id="style-icons" style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px"></div>
        <div style="font-size:12px;color:var(--ink-3);margin-bottom:8px">颜色</div>
        <div id="style-colors" style="display:flex;gap:8px;flex-wrap:wrap"></div>
        <button class="btn btn-primary" id="style-save" style="margin-top:16px">保存样式</button>`,
      onMount: (root) => {
        const icons = root.querySelector('#style-icons');
        const colors = root.querySelector('#style-colors');
        const draw = () => {
          icons.innerHTML = ICON_POOL.map((ic) =>
            `<button type="button" data-icon="${ic}" style="width:36px;height:36px;border-radius:12px;border:2px solid ${ic === icon ? 'var(--primary)' : 'transparent'};background:#f4f6f8;font-size:18px;cursor:pointer">${ic}</button>`
          ).join('');
          colors.innerHTML = COLOR_POOL.map((co) =>
            `<button type="button" data-color="${co}" aria-label="颜色 ${co}" style="width:30px;height:30px;border-radius:10px;border:2px solid ${co === color ? '#101828' : 'transparent'};background:${co};cursor:pointer"></button>`
          ).join('');
        };
        draw();
        icons.onclick = (e) => {
          const b = e.target.closest('[data-icon]');
          if (!b) return;
          icon = b.dataset.icon;
          draw();
        };
        colors.onclick = (e) => {
          const b = e.target.closest('[data-color]');
          if (!b) return;
          color = b.dataset.color;
          draw();
        };
        root.querySelector('#style-save').onclick = () => {
          c.icon = icon;
          c.color = isParent ? color : (color === ((cat(c.parentId) || {}).color) ? null : color);
          save();
          closeFloat();
          refreshCategoryViews();
          toast('已保存分类样式');
        };
      }
    });
  }

  function deleteLeafCategory(c, usedCount) {
    if (c.isDefault) { toast('兜底小类不能删除'); return; }
    if (usedCount > 0) {
      openSheet({
        title: '不能直接删除',
        desc: `「${c.name}」已经有 ${usedCount} 笔流水。删掉会让历史统计少掉这些钱。`,
        html: `<button class="sheet-row" data-fix="archive"><span class="ico">📦</span><span>归档，历史保留（推荐）</span></button>
          <button class="sheet-row" data-fix="move"><span class="ico">🔀</span><span>迁移到「${esc((cat(c.parentId) || {}).name || '')} / 其他」后删除</span></button>`,
        onMount: (root) => {
          root.querySelector('[data-fix="archive"]').onclick = () => {
            c.isArchived = 1; save(); closeFloat(); refreshCategoryViews(); toast('已归档');
          };
          root.querySelector('[data-fix="move"]').onclick = () => {
            const target = defaultChild(c.parentId);
            if (!target) { toast('找不到兜底分类'); return; }
            state.transactions.forEach((t) => {
              if (t.categoryId === c.id) {
                const oldUsage = cat(t.categoryId);
                if (oldUsage) oldUsage.usageCount = Math.max(0, (oldUsage.usageCount || 0) - 1);
                t.categoryId = target.id;
                t.parentCategoryId = target.parentId;
                target.usageCount = (target.usageCount || 0) + 1;
              }
            });
            state.categories = state.categories.filter((x) => x.id !== c.id);
            save(); closeFloat(); refreshCategoryViews(); toast('已迁移并删除');
          };
        }
      });
    } else {
      confirmDialog({
        title: '删除这个小类？', text: '它还没有任何流水，删除不会影响统计。',
        okText: '删除', danger: true,
        onOk: () => {
          state.categories = state.categories.filter((x) => x.id !== c.id);
          save(); closeFloat(); refreshCategoryViews(); toast('已删除');
        }
      });
    }
  }

  function migrateParentCategory(source, targetParent) {
    const target = defaultChild(targetParent.id);
    if (!target) { toast('目标大类没有兜底小类'); return; }
    state.transactions.forEach((t) => {
      if (t.parentCategoryId === source.id) {
        t.categoryId = target.id;
        t.parentCategoryId = targetParent.id;
      }
    });
    state.categories = state.categories.filter((x) => x.id !== source.id && x.parentId !== source.id);
    save(); closeFloat(); refreshCategoryViews();
    toast('已迁移到「' + targetParent.name + '」并删除原大类');
  }

  function deleteParentCategory(c, usedCount) {
    if (usedCount === 0) {
      confirmDialog({
        title: '删除这个大类？', text: '它没有任何流水。大类下的全部小类也会一起删除。',
        okText: '删除', danger: true,
        onOk: () => {
          state.categories = state.categories.filter((x) => x.id !== c.id && x.parentId !== c.id);
          save(); closeFloat(); refreshCategoryViews(); toast('已删除大类');
        }
      });
      return;
    }
    openSheet({
      title: '大类已有流水',
      desc: `「${c.name}」已用 ${usedCount} 笔。推荐归档；也可以把全部流水迁移到其他大类。`,
      html: `<button class="sheet-row" data-fix="archive"><span class="ico">📦</span><span>归档，历史保留（推荐）</span></button>
        <div style="margin:14px 0 8px;font-size:12px;color:var(--ink-3)">迁移到</div>
        ${parents(c.type, true).filter((x) => x.id !== c.id && !x.isArchived).map((target) =>
          `<button class="sheet-row" data-fix-move="${target.id}"><span class="ico">${target.icon || '🏷️'}</span><span>${esc(target.name)}</span><span class="spacer"></span><span style="color:var(--ink-3);font-size:12px">落入「其他/未细分」</span></button>`
        ).join('')}`,
      onMount: (root) => {
        root.querySelector('[data-fix="archive"]').onclick = () => {
          c.isArchived = 1; save(); closeFloat(); refreshCategoryViews(); toast('已归档大类');
        };
        root.querySelectorAll('[data-fix-move]').forEach((btn) => {
          btn.onclick = () => {
            const target = cat(btn.dataset.fixMove);
            if (target) migrateParentCategory(c, target);
          };
        });
      }
    });
  }

  function openCategorySheet(id, kind) {
    const c = cat(id);
    if (!c) return;
    const isParent = kind === 'parent';
    const usedCount = isParent
      ? used().filter((t) => t.parentCategoryId === id).length
      : used().filter((t) => t.categoryId === id).length;
    const siblings = siblingCategories(c);
    const index = siblings.findIndex((x) => x.id === id);
    const canDelete = !(c.isDefault && !isParent);
    openSheet({
      title: (c.icon || '') + ' ' + c.name,
      desc: isParent
        ? `大类 · ${allChildren(id).length} 个小类 · 已用 ${usedCount} 笔${c.isArchived ? ' · 已归档' : ''}`
        : `小类 · 已用 ${usedCount} 笔${c.isDefault ? ' · 兜底分类（未细分）' : ''}${c.isArchived ? ' · 已归档' : ''}`,
      html: `<button class="sheet-row" data-sheet="rename" data-id="${id}"><span class="ico">✏️</span><span>重命名</span></button>
        <button class="sheet-row" data-sheet="style" data-id="${id}"><span class="ico">🎨</span><span>图标与颜色</span></button>
        <button class="sheet-row" data-sheet="move-up" data-id="${id}" ${index <= 0 ? 'disabled style="opacity:.35"' : ''}><span class="ico">↑</span><span>上移</span></button>
        <button class="sheet-row" data-sheet="move-down" data-id="${id}" ${index === siblings.length - 1 ? 'disabled style="opacity:.35"' : ''}><span class="ico">↓</span><span>下移</span></button>
        ${canDelete ? `<button class="sheet-row" data-sheet="archive" data-id="${id}"><span class="ico">📦</span><span>${c.isArchived ? '恢复使用' : '归档（不删除历史）'}</span></button>` : ''}
        ${canDelete ? `<button class="sheet-row danger" data-sheet="delete" data-id="${id}"><span class="ico">🗑</span><span>删除${isParent ? '大类' : '小类'}</span></button>` : ''}`,
      onMount: (root) => {
        root.querySelectorAll('[data-sheet]').forEach((btn) => {
          btn.onclick = () => {
            const action = btn.dataset.sheet;
            if (action === 'rename') {
              openSheet({
                title: '重命名',
                desc: '改名不会影响已有流水的统计口径',
                html: `<input id="rn" value="${esc(c.name)}" maxlength="12"
                        style="width:100%;border:1px solid var(--line);border-radius:10px;padding:12px;font:inherit;font-size:14px;outline:none">
                       <button class="btn btn-primary" id="rn-save" style="margin-top:14px">保存</button>`,
                onMount: (r2) => {
                  const input = r2.querySelector('#rn');
                  input.focus(); input.select();
                  r2.querySelector('#rn-save').onclick = () => {
                    const v = input.value.trim();
                    if (!v) { toast('名称不能为空'); return; }
                    const duplicated = state.categories.some((x) => x.id !== c.id && x.type === c.type && (x.parentId || null) === (c.parentId || null) && x.name === v);
                    if (duplicated) { toast('同层已有同名分类'); return; }
                    c.name = v; save(); closeFloat(); refreshCategoryViews();
                    toast('已重命名');
                  };
                }
              });
            }
            if (action === 'style') openStyleSheet(c);
            if (action === 'move-up') moveCategory(c, -1);
            if (action === 'move-down') moveCategory(c, 1);
            if (action === 'archive') {
              c.isArchived = c.isArchived ? 0 : 1;
              save(); closeFloat(); refreshCategoryViews();
              toast(c.isArchived ? '已归档，历史统计不变' : '已恢复');
            }
            if (action === 'delete') {
              if (isParent) deleteParentCategory(c, usedCount);
              else deleteLeafCategory(c, usedCount);
            }
          };
        });
      }
    });
  }

  function openDateSheet() {
    const a = state.add;
    const opts = [[TODAY, '今天'], [addDays(TODAY, -1), '昨天'], [addDays(TODAY, -2), '前天']];
    openSheet({
      title: '选择日期时间',
      desc: '可快速选最近三天，也可以补记任意历史日期',
      html: opts.map(([d, label]) =>
        `<button class="sheet-row ${a.date === d ? 'on' : ''}" data-d="${d}">
          <span class="ico">🗓</span><span>${label}</span><span class="spacer"></span>
          <span style="color:var(--ink-3);font-size:12.5px">${d}</span></button>`
      ).join('') +
        `<div style="margin-top:14px;font-size:12px;color:var(--ink-3);margin-bottom:8px">自定义日期时间</div>
         <div style="display:grid;grid-template-columns:1.35fr 1fr;gap:8px">
           <input type="date" id="dt-date" value="${a.date}" style="border:1px solid var(--line);border-radius:10px;padding:11px;font:inherit;font-size:14px;min-height:44px">
           <input type="time" id="dt-time" value="${a.time}" style="border:1px solid var(--line);border-radius:10px;padding:11px;font:inherit;font-size:14px;min-height:44px">
         </div>
         <button class="btn btn-primary" id="dt-save" style="margin-top:14px">使用这个日期时间</button>`,
      onMount: (root) => {
        root.querySelectorAll('[data-d]').forEach((b) => b.onclick = () => {
          a.date = b.dataset.d;
          const dateInput = root.querySelector('#dt-date');
          if (dateInput) dateInput.value = a.date;
          renderAdd();
          closeFloat();
        });
        root.querySelector('#dt-save').onclick = () => {
          const d = root.querySelector('#dt-date').value;
          const t = root.querySelector('#dt-time').value || '12:00';
          if (!d) { toast('请选择日期'); return; }
          a.date = d;
          a.time = t;
          renderAdd();
          closeFloat();
        };
      }
    });
  }

  function openPaySheet() {
    const a = state.add;
    openSheet({
      title: '支付方式',
      desc: 'v1.0 可以不填，数据库已预留字段',
      html: Object.keys(PAYMENTS).map((k) =>
        `<button class="sheet-row ${a.payment === k ? 'on' : ''}" data-p="${k}">
          <span class="ico">${({ wechat: '💬', alipay: '🅰️', bank_card: '🏦', credit_card: '💳', cash: '💵', other: '•' })[k]}</span>
          <span>${PAYMENTS[k]}</span><span class="spacer"></span>${a.payment === k ? '<span style="color:var(--primary)">✓</span>' : ''}
        </button>`).join(''),
      onMount: (root) => {
        root.querySelectorAll('[data-p]').forEach((b) => b.onclick = () => { a.payment = b.dataset.p; renderAdd(); closeFloat(); });
      }
    });
  }

  /* ---------------- 输入绑定 ---------------- */
  $('#keypad').addEventListener('click', (e) => {
    const k = e.target.closest('[data-k]');
    if (k) keypadInput(k.dataset.k);
  });
  $('#btn-save').addEventListener('click', () => saveTransaction(false));
  $('#btn-save-again').addEventListener('click', () => saveTransaction(true));
  $('#add-note').addEventListener('input', (e) => {
    state.add.note = e.target.value;
    if (autoPickCategoryFromNote()) renderAdd();
  });
  const merchantInput = $('#add-merchant');
  if (merchantInput) merchantInput.addEventListener('input', (e) => { state.add.merchant = e.target.value; });
  $('#add-type-seg').addEventListener('click', (e) => {
    const b = e.target.closest('[data-type]');
    if (!b) return;
    state.add.type = b.dataset.type;
    const p = parents(b.dataset.type)[0];
    state.add.parentId = p ? p.id : null;
    state.add.categoryId = null;
    renderAdd();
  });
  $('#stats-type-seg').addEventListener('click', (e) => {
    const b = e.target.closest('[data-type]');
    if (!b) return;
    state.statsType = b.dataset.type;
    renderStats();
  });
  $('#cat-type-seg').addEventListener('click', (e) => {
    const b = e.target.closest('[data-type]');
    if (!b) return;
    state.catType = b.dataset.type;
    renderCategories();
  });
  $('#list-search').addEventListener('input', (e) => {
    state.filter.keyword = e.target.value;
    const val = e.target.value;
    renderList();
    const input = $('#list-search');
    input.value = val;                 // renderList 重建了筛选条，不重建搜索框，但仍需保证光标
    input.focus();
  });
  $('#overlay').addEventListener('click', closeFloat);
  $('#btn-login').addEventListener('click', async () => {
    const username = $('#login-user').value.trim();
    const password = $('#login-pass').value;
    if (!username || !password) { toast('请输入用户名和密码'); return; }
    try {
      await api('/api/auth/login', { method: 'POST', body: { username, password } });
      await bootstrap();
      toast('登录成功');
    } catch (e) { toast(e.message || '登录失败'); }
  });

  $('#home-greet').textContent = (function () {
    const h = new Date().getHours();
    if (h < 6) return '夜深了';
    if (h < 11) return '早上好';
    if (h < 14) return '中午好';
    if (h < 18) return '下午好';
    return '晚上好';
  })();

  initPullRefresh();

  /* ---------------- 启动 ---------------- */
  function routeInitial() {
    const params = new URLSearchParams(location.search);
    if (params.get('month')) state.month = params.get('month');
    if (params.get('type')) { state.statsType = params.get('type'); state.catType = params.get('type'); }
    const initial = params.get('screen');
    if (initial === 'add') openAdd({ presetCategoryId: params.get('cat') || undefined });
    else show(SCREENS.indexOf(initial) > -1 && initial !== 'login' ? initial : 'home');
  }
  bootstrap().catch(() => show('login'));
})();
