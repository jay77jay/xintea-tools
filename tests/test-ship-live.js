// 2026-12-24：按了「出貨開始」沒有反應，同仁又按一次 → 按鈕下面即時顯示進度、同時段執行中不能再送
// 在真的瀏覽器裡跑（假 Firebase，不碰正式資料）。用法：NM=order-batcher/tests/node_modules 路徑 node test-ship-live.js
'use strict';
const fs = require('fs'), path = require('path');
const OB = path.join(__dirname, '..', '..', 'order-batcher', 'tests');
const NM = process.env.NM || path.join(OB, 'node_modules');
const { chromium } = require(path.join(NM, 'playwright'));
const html = fs.readFileSync(path.join(__dirname, '..', 'xintea-ship.html'), 'utf8');
let bad = 0; const check = (n, ok, i) => { if (!ok) bad++; console.log(`${ok ? '✅' : '❌'} ${n}${ok || i === undefined ? '' : '（' + i + '）'}`); };
const FAKE = `(() => { const jobs = window.JOBS = [], subs = []; window.DELAY = 300; window.FAIL = false;
  const snap = () => ({ docs: jobs.map((d) => ({ id: d.id, data: () => d })), forEach(f) { this.docs.forEach(f); }, docChanges: () => [], size: jobs.length, empty: !jobs.length });
  window.PUSH = () => subs.forEach((f) => f(snap()));
  const q = { where: () => q, orderBy: () => q, limit: () => q, onSnapshot: (f) => { subs.push(f); setTimeout(() => f(snap())); return () => {}; },
    doc: (id) => ({ onSnapshot: (f) => { setTimeout(() => f({ exists: true, id, data: () => id === '_worker' ? { at: new Date().toISOString(), version: 't' } : { gates: {}, admins: [] } })); return () => {}; }, set: async () => {} }),
    add: async (d) => { await new Promise((r) => setTimeout(r, window.DELAY)); if (window.FAIL) throw new Error('斷線'); jobs.push(Object.assign({ id: 'j' + jobs.length }, d)); window.PUSH(); } };
  const auth = () => ({ onAuthStateChanged: (f) => setTimeout(() => f({ email: 't@t.t', displayName: '測試同仁' })) }); auth.GoogleAuthProvider = function () {};
  window.firebase = { initializeApp() {}, auth, firestore: () => ({ collection: () => q }) }; })();`;
(async () => {
  const root = path.join(process.env.LOCALAPPDATA || '', 'ms-playwright');
  const d = fs.existsSync(root) ? fs.readdirSync(root).filter((x) => /^chromium-\d+$/.test(x)).sort().pop() : null;
  const b = await chromium.launch(fs.existsSync(chromium.executablePath()) ? {} : { executablePath: path.join(root, d, 'chrome-win64/chrome.exe') });
  const p = await b.newPage({ viewport: { width: 1300, height: 800 } }); const errs = [], dlg = [];
  p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (x) => { dlg.push(x.message()); x.accept(); });
  await p.route('**/*', (r) => r.request().url() === 'http://t.local/' ? r.fulfill({ contentType: 'text/html; charset=utf-8', body: html }) : r.fulfill({ contentType: 'application/javascript', body: /firebase-app/.test(r.request().url()) ? FAKE : '' }));
  await p.goto('http://t.local/'); await p.waitForFunction(() => !document.getElementById('start1').disabled, null, { timeout: 5000 });
  const live = (n = 1) => p.evaluate((n) => document.getElementById('live' + n).innerText, n), dis = () => p.evaluate(() => document.getElementById('start1').disabled), n = () => p.evaluate(() => JOBS.length);
  const label = (v) => p.selectOption('#label', v);
  check('還沒按：沒有進度', await live() === '');
  await label('上午'); await p.click('#start1'); await p.waitForTimeout(100);
  check('送出中：有提示、按鈕鎖住', /送出中/.test(await live()) && await dis(), await live());
  await p.waitForTimeout(500);
  check('排隊中：按鈕下面說已送出', /已送出/.test(await live()) && await p.locator('#live1').isVisible(), await live());
  check('同一個時段不能再送', await dis() && /已經在運行/.test(await p.innerText('#why1')), await p.innerText('#why1'));
  await p.evaluate(() => { Object.assign(JOBS[0], { status: 'running', partial: { step: 'BPM 物流表', steps: { 'BPM 總表': { ok: true } } } }); PUSH(); });
  check('執行中：寫已經開始運行、步驟條標出目前步驟', /已經開始運行/.test(await live()) && /🔵.*BPM 物流表/.test(await p.innerText('#steps1')), await p.innerText('#steps1'));
  if (process.env.SHOT) { await p.locator('#card1').scrollIntoViewIfNeeded(); await p.screenshot({ path: process.env.SHOT }); }
  await label('下午'); check('換時段照舊可以送', !(await dis()));
  await p.check('#dry1'); await label('上午'); check('試跑不擋', !(await dis())); await p.uncheck('#dry1');
  await p.evaluate(() => { JOBS[0].ask = { id: 'a', kind: 'pick', msg: '選哪天', options: ['停止'] }; PUSH(); }); check('等回答：提示去回答', /等你回答/.test(await live()), await live());
  await p.evaluate(() => { delete JOBS[0].ask; JOBS[0].status = 'done'; JOBS[0].result = {}; PUSH(); });
  check('做完：顯示跑完；同時段照舊只提醒不擋', /已經跑完/.test(await live()) && !(await dis()), await live());
  await p.evaluate(() => { JOBS[0].status = 'error'; JOBS[0].error = 'x'; PUSH(); }); check('失敗：顯示沒跑完、可以重按', /沒有跑完/.test(await live()) && !(await dis()), await live());
  const c = await n(); await p.evaluate(() => { FAIL = true; }); await p.click('#start1'); await p.waitForTimeout(600);
  check('送出失敗：跳訊息、沒有工作、按鈕恢復', dlg.some((x) => /送出失敗/.test(x)) && await n() === c && !(await dis()));
  await p.evaluate(() => { FAIL = false; JOBS.push({ id: 's', type: 'b2cShip', status: 'running', createdAt: new Date().toISOString(), mmdd: '1224', by: '測' }); PUSH(); });
  check('第 2 段也有進度', /已經開始運行/.test(await live(2)), await live(2));
  check('沒有程式錯誤', !errs.length, errs.join('；')); await b.close(); console.log(bad ? `❌ ${bad} 項失敗` : '✅ 全部通過'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
