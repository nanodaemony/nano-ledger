#!/usr/bin/env python3
# 浏览器端到端冒烟：临时数据库 + 系统 Chrome，不污染真实数据。
import json
import os
import subprocess
import tempfile
import time
import urllib.request
from pathlib import Path

try:
    from playwright.sync_api import sync_playwright
except Exception as e:
    print('SKIP e2e: 未安装 Python playwright')
    raise SystemExit(0)

ROOT = Path(__file__).resolve().parents[1]
PORT = 8892
BASE = f'http://127.0.0.1:{PORT}'
tmp = tempfile.TemporaryDirectory()
env = os.environ.copy()
env.update({
    'PORT': str(PORT),
    'LEDGER_DB': str(Path(tmp.name) / 'ledger.db'),
    'LEDGER_DEMO': '1',
    'LEDGER_PASSWORD': 'nano-ledger',
})
server = subprocess.Popen(['node', 'server/app.mjs'], cwd=ROOT, env=env,
                          stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True)

def wait_ready():
    for _ in range(50):
        try:
            if urllib.request.urlopen(BASE + '/api/health', timeout=.5).status == 200:
                return
        except Exception:
            time.sleep(.1)
    raise RuntimeError('server did not start: ' + server.stderr.read())

checks = []
def check(name, ok, extra=''):
    checks.append(ok)
    print(('PASS' if ok else 'FAIL'), name, ('→ ' + str(extra) if extra else ''))

try:
    wait_ready()
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='chrome', headless=True)
        page = browser.new_page(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto(BASE, wait_until='load')
        page.wait_for_selector('#screen-login.active')
        check('未登录先进入登录页', True)

        page.fill('#login-user', 'nano')
        page.fill('#login-pass', 'bad-password')
        page.click('#btn-login')
        page.wait_for_timeout(300)
        check('错误密码留在登录页', page.locator('#screen-login.active').count() == 1)

        page.fill('#login-pass', 'nano-ledger')
        page.click('#btn-login')
        page.wait_for_selector('#screen-home.active')
        before = page.locator('#home-expense').inner_text()
        check('登录进入首页', True, before)

        pull_metrics = page.evaluate("""() => {
            const body = document.querySelector('#screen-home .screen-body');
            const touchAt = (y) => new Touch({ identifier: 1, target: body, clientX: 195, clientY: y });
            const emit = (type, touches) => body.dispatchEvent(new TouchEvent(type, {
                bubbles: true, cancelable: true, touches, changedTouches: touches
            }));
            emit('touchstart', [touchAt(160)]);
            emit('touchmove', [touchAt(292)]);
            const indicator = document.querySelector('#pull-refresh');
            return {
                transform: body.style.transform,
                text: indicator.querySelector('.pr-text').textContent,
                visible: indicator.classList.contains('visible'),
                opacity: indicator.style.opacity
            };
        }""")
        check('下拉时显示刷新指示器', pull_metrics['visible'] and float(pull_metrics['opacity']) > .8, pull_metrics)
        check('下拉时页面内容跟手移动', pull_metrics['transform'].startswith('translateY('), pull_metrics['transform'])
        check('下拉达到阈值提示松开刷新', pull_metrics['text'] == '松开刷新', pull_metrics['text'])
        page.evaluate("""() => {
            const body = document.querySelector('#screen-home .screen-body');
            body.dispatchEvent(new TouchEvent('touchend', {
                bubbles: true, cancelable: true, touches: [], changedTouches: []
            }));
        }""")
        page.wait_for_selector('#pull-refresh.done', timeout=3000)
        check('下拉刷新完成反馈', page.locator('#pull-refresh .pr-text').inner_text() == '已刷新', page.locator('#pull-refresh .pr-text').inner_text())
        page.wait_for_function("!document.querySelector('#pull-refresh').classList.contains('visible')", timeout=3000)
        check('刷新指示器自动收起', True)

        page.click('#home-month')
        page.wait_for_selector('.month-grid')
        check('月份弹窗显示 12 个月', page.locator('.month-cell').count() == 12, page.locator('.month-cell').count())
        check('月份弹窗默认当前年', page.locator('.year-label').inner_text() == '2026年', page.locator('.year-label').inner_text())
        page.click('[data-year-step="1"]')
        page.wait_for_timeout(150)
        check('月份弹窗切换年份', page.locator('.year-label').inner_text() == '2027年', page.locator('.year-label').inner_text())
        page.click('[data-pick-month="2027-01"]')
        page.wait_for_timeout(200)
        check('跨年份快速选择月份', page.locator('#home-month').inner_text() == '2027年1月', page.locator('#home-month').inner_text())
        page.click('#home-month')
        page.wait_for_selector('.month-grid')
        page.click('[data-year-step="-1"]')
        page.wait_for_timeout(150)
        page.click('[data-pick-month="2026-12"]')
        page.wait_for_timeout(200)
        check('首页快捷记账显示 9 个', page.locator('#home-quick button').count() == 9, page.locator('#home-quick button').count())
        page.locator('#home-quick button').first.click()
        page.wait_for_selector('#screen-add.active')
        check('快捷记账预选小类', '/' in page.locator('#add-picked').inner_text(), page.locator('#add-picked').inner_text())
        page.click('[data-act="add-cancel"]')
        page.wait_for_selector('#screen-home.active')

        page.click('[data-act="add"]')
        page.wait_for_selector('#screen-add.active')
        pill_names = [x.split('\n')[-1].strip() for x in page.locator('#add-pills .pill:not(.dashed)').all_inner_texts()]
        check('记账页其他大类在最后', pill_names[-1] == '其他', pill_names)
        pill_metrics = page.locator('#add-pills').evaluate('''(el) => ({
            rows: new Set([...el.querySelectorAll('.pill')].map((x) => Math.round(x.getBoundingClientRect().top))).size,
            clientWidth: el.clientWidth,
            scrollWidth: el.scrollWidth
        })''')
        check('记账页大类多行展示且无横向滚动', pill_metrics['rows'] > 1 and pill_metrics['scrollWidth'] <= pill_metrics['clientWidth'], pill_metrics)
        page.fill('#add-note', '奶茶')
        page.wait_for_timeout(150)
        check('备注关键词自动匹配小类', '食品餐饮 / 奶茶' in page.locator('#add-picked').inner_text(), page.locator('#add-picked').inner_text())
        check('底部只有保存一个按钮', page.locator('#btn-save-again').count() == 0 and page.locator('#btn-save').is_visible(),
              page.locator('#btn-save-again').count())
        page.fill('#add-note', 'E2E 测试')
        for key in ['1', '2', '.', '3', '4']:
            page.click(f'[data-k="{key}"]')
        page.fill('#add-note', 'E2E 测试')
        page.click('#btn-save')
        page.wait_for_timeout(500)
        check('保存后停留在记账页可继续记', page.locator('#screen-add.active').count() == 1,
              page.locator('.screen.active').get_attribute('id') if page.locator('.screen.active').count() else 'none')
        check('保存后金额已清空', page.locator('#add-amount').inner_text().strip() == '0.00',
              page.locator('#add-amount').inner_text())
        page.click('[data-act="add-cancel"]')
        page.wait_for_selector('#screen-home.active')
        page.wait_for_timeout(800)
        after = page.locator('#home-expense').inner_text()
        check('记账后首页金额更新', before != after, f'{before} → {after}')

        page.reload(wait_until='load')
        page.wait_for_selector('#screen-home.active')
        check('刷新后数据仍在', page.locator('#home-expense').inner_text() == after)

        page.click('[data-tab="list"]')
        page.wait_for_selector('#screen-list.active')
        check('流水页包含备注', 'E2E 测试' in page.locator('#list-body').inner_text())

        page.click('[data-tab="me"]')
        page.wait_for_selector('#screen-me.active')
        page.click('[data-act="go-categories"]')
        page.wait_for_selector('#screen-categories.active')
        check('分类管理显示 9 个支出大类', page.locator('.cat-card').count() == 9, page.locator('.cat-card').count())
        page.locator('[data-act="add-sub"]').first.click()
        page.wait_for_selector('.add-cat-row input')
        page.fill('.add-cat-row input', 'E2E小类')
        page.click('[data-act="save-sub"]')
        page.wait_for_timeout(800)
        check('前端新增小类', 'E2E小类' in page.locator('#screen-categories').inner_text())
        page.goto(f'{BASE}/?screen=categories', wait_until='load')
        page.wait_for_selector('#screen-categories.active')
        check('刷新后小类仍在', 'E2E小类' in page.locator('#screen-categories').inner_text())

        for screen in ['home', 'list', 'stats', 'categories', 'me']:
            page.goto(f'{BASE}/?screen={screen}', wait_until='load')
            page.wait_for_timeout(400)
            metrics = page.evaluate("""() => ({
                active: document.querySelector('.screen.active')?.id,
                scrollWidth: document.documentElement.scrollWidth,
                clientWidth: document.documentElement.clientWidth,
                bodyScrollWidth: document.body.scrollWidth
            })""")
            check(f'{screen} 无横向溢出', metrics['scrollWidth'] <= 390 and metrics['bodyScrollWidth'] <= 390, metrics)

        check('无浏览器 JS 错误', len(errors) == 0, errors[:2])
        browser.close()
finally:
    server.terminate()
    try:
        server.wait(timeout=3)
    except subprocess.TimeoutExpired:
        server.kill()
    tmp.cleanup()

if not all(checks):
    raise SystemExit(1)
print(f'PASS {len(checks)} 项 E2E 检查')
