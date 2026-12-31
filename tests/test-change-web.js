// 改單通知卡片＋現場回報多做幾盒（規格第 40 節）。真的瀏覽器、假 Firebase，全部網路請求攔下來，不碰正式資料
// 用法：NM=order-batcher/tests/node_modules 路徑 node test-change-web.js <放 b2c-start.js 的 B2B 資料夾>
'use strict';
const fs = require('fs'), path = require('path');
const { chromium } = require(path.join(process.env.NM || path.join(__dirname, '..', '..', 'order-batcher', 'tests', 'node_modules'), 'playwright'));
const B2B = path.resolve(process.argv[2]);
let bad = 0; const check = (n, ok, i) => { if (!ok) bad++; console.log(`${ok ? '✅' : '❌'} ${n}${ok || i === undefined ? '' : '（' + JSON.stringify(i) + '）'}`); };
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const AUTH = `const auth = () => ({ onAuthStateChanged: (f) => setTimeout(() => f({ email: 't@t.t', displayName: '測試同仁' })), currentUser: { email: 't@t.t' } }); auth.GoogleAuthProvider = function () {};`;
const SHIP = `(() => { ${AUTH} const jobs = window.JOBS = [], subs = [], chg = []; window.CHG = null; window.PUSH = () => { subs.forEach((f) => f()); chg.forEach((f) => f({ exists: !!CHG, data: () => CHG })); };
  const snap = (t) => ({ docs: jobs.filter((d) => t(d.type)).map((d) => ({ id: d.id, data: () => d })), empty: !jobs.length });
  const mk = (t) => ({ where: (a, o, v) => mk((x) => (o === 'in' ? v.includes(x) : x === v)), orderBy: () => mk(() => false), limit: () => mk(() => false), onSnapshot: (f) => { const g = () => f(snap(t)); subs.push(g); setTimeout(g); return () => {}; },
    doc: (id) => ({ onSnapshot: (f) => { if (id === '_changes') chg.push(f); setTimeout(() => f(id === '_changes' ? { exists: !!CHG, data: () => CHG } : { exists: true, id, data: () => id === '_worker' ? { at: new Date().toISOString(), version: 't' } : { gates: {}, admins: [] } })); return () => {}; } }),
    add: async (d) => { jobs.push(Object.assign({ id: 'j' + jobs.length }, d)); PUSH(); } });
  window.firebase = { initializeApp() {}, auth, firestore: () => ({ collection: () => mk(() => true) }) }; })();`;
const GIFT = `(() => { ${AUTH} const kv = window.KV = {}; const doc = (id) => ({ get: async () => ({ exists: id in kv, data: () => kv[id] }), set: async (v) => { if (window.FAILKV && id.includes(FAILKV)) throw new Error('斷線'); kv[id] = v; } });
  const q = { doc, orderBy: () => q, where: () => q, limit: () => q, get: async () => ({ docs: [], forEach() {}, empty: true }), onSnapshot: () => () => {} };
  window.firebase = { initializeApp() {}, auth, firestore: () => ({ collection: () => q }) }; })();`;
(async () => {
  const root = path.join(process.env.LOCALAPPDATA || '', 'ms-playwright'), d = fs.existsSync(root) ? fs.readdirSync(root).filter((x) => /^chromium-\d+$/.test(x)).sort().pop() : null;
  const b = await chromium.launch(fs.existsSync(chromium.executablePath()) ? {} : { executablePath: path.join(root, d, 'chrome-win64/chrome.exe') });
  const open = async (url, html, fake, vp) => { const p = await b.newPage({ viewport: vp }); p.errs = []; p.dlg = []; p.on('pageerror', (e) => p.errs.push(e.message)); p.on('dialog', (x) => { p.dlg.push(x.message()); x.accept(); });
    await p.route('**/*', (r) => r.request().url().split('?')[0] === url ? r.fulfill({ contentType: 'text/html; charset=utf-8', body: html }) : r.fulfill({ contentType: 'application/javascript', body: /firebase-app/.test(r.request().url()) ? fake : '' }));
    await p.goto(url); return p; };

  // ---- 出貨頁 ----
  const p = await open('http://t.local/', read('xintea-ship.html'), SHIP, { width: 390, height: 844 });
  await p.waitForTimeout(500);
  check('沒有改單：不顯示卡片', !(await p.isVisible('#chg')));
  await p.evaluate(() => { CHG = { notices: [{ id: 'a', kind: 'delete', order: '20990101000000001', no: '20990101000000001', sgNo: '9001', why: '品項 AA1×10 → AA1×8' }, { id: 'b', kind: 'docs', order: '20990101000000002', why: '地址有改，請確認訂單明細、託運單要不要換' }, { id: 'c', kind: 'shipped', order: '20990101000000003', why: '心茶改單，但這張已經出貨' }],
    boxes: [{ sku: 'AA1', name: '測試禮盒', qty: 8, pairs: [{ prevUploadedAt: 'x', latestUploadedAt: 'y' }], orders: ['20990101000000004'] }, { sku: 'AA2', name: '測試禮盒二', qty: 3, pairs: [], orders: [] }] }; PUSH(); });
  const t = await p.innerText('#chgBox');
  check('列出要刪的原訂單、要換的單據、已出貨、禮盒', /請到 SG 刪除原訂單（1 張）/.test(t) && /#9001/.test(t) && /AA1×10 → AA1×8/.test(t) && /可能要換/.test(t) && /已經出貨/.test(t) && /可能多做的禮盒（2 種）/.test(t), t);
  check('要刪的原訂單沒有「處理好了」可以按掉', await p.locator('#chgBox button:has-text("處理好了")').count() === 2);
  if (process.env.SHOT) await p.locator('#chg').screenshot({ path: process.env.SHOT });
  check('手機寬度沒有左右捲動', await p.evaluate(() => document.getElementById('chg').scrollWidth <= document.getElementById('chg').clientWidth + 1));
  await p.locator('#chgBox button:has-text("送出")').first().click(); check('沒填盒數：不送', await p.evaluate(() => JOBS.length) === 0 && /請填/.test(p.dlg.join()), p.dlg);
  await p.fill('#box_AA1', '5'); await p.evaluate(() => PUSH()); check('正在填的數字不會被重新整理洗掉', await p.inputValue('#box_AA1') === '5');
  await p.locator('#chgBox button:has-text("送出")').first().click(); await p.waitForTimeout(150);
  const j = await p.evaluate(() => JOBS[0]); check('送出現場回報', j && j.type === 'b2cChange' && j.boxes[0].qty === 5 && j.boxes[0].pairs.length === 1, j);
  check('登記中不能再送', await p.locator('#chgBox button:has-text("登記中")').isDisabled());
  await p.evaluate(() => { JOBS[0].status = 'error'; JOBS[0].error = '禮盒工具存檔失敗'; PUSH(); }); check('失敗會講', /沒有成功：禮盒工具存檔失敗/.test(await p.innerText('#chgBox')));
  await p.locator('#chgBox button:has-text("處理好了")').first().click(); await p.waitForTimeout(100); check('處理好了：送出', (await p.evaluate(() => JOBS[1].seen))[0] === 'c');
  check('出貨頁沒有程式錯誤', !p.errs.length, p.errs);

  // ---- 禮盒工具：真的 b2cChange＋真的禮盒頁 ----
  const g = await open('https://jay77jay.github.io/xintea-tools/xintea-giftbox.html', read('xintea-giftbox.html'), GIFT, { width: 1200, height: 800 });
  await g.waitForTimeout(800);
  const setup = () => g.evaluate(() => { const L = (n) => [{ key: '#2099-1', sku: 'AA1', name: '測試禮盒', qty: n, permitDate: '2027-01-01', status: '新增', orderNo: '2099' }, { key: '#2098-1', sku: 'AA9', name: 'x', qty: 1, permitDate: '2027-01-01', status: '新增', orderNo: '2098' }];
    snapshots = [20, 12].map((n, i) => ({ date: '2026-12-3' + i, shipTo: '2027-01-07', uploadedAt: `2026-12-3${i}T10:00:00Z`, rawLines: L(n), items: { AA1: { qty: n, name: '測試禮盒' }, AA9: { qty: 1, name: 'x' } } })); _ledgerCache = { sig: null, pairs: null }; excessStock = {}; dismissedAlerts = {}; return getUnresolvedNegativeItems(); });
  const store = {}; const db = { collection: () => ({ doc: (id) => ({ get: async () => ({ data: () => store[id] }), set: async (o) => { store[id] = Object.assign({}, store[id], o); } }) }) };
  // 重新載入會清掉假快照 → reload 換成不做事，其他都走真的
  const page = new Proxy(g, { get: (o, k) => k === 'reload' ? async () => {} : typeof o[k] === 'function' ? o[k].bind(o) : o[k] });
  const S = require(path.join(B2B, 'b2c-start.js'))({ db, COL_JOB: 'j', pageFor: async () => page, browser: async () => {}, sgReady: async () => {} });
  const run = (boxes) => S.handlers.b2cChange({}, { by: '測試同仁', boxes }, async () => {}), st = () => g.evaluate(() => ({ ex: excessStock.AA1 || 0, neg: getUnresolvedNegativeItems().length }));
  const neg = await setup(); check('禮盒工具有紅框（20 → 12）', neg.length === 1 && neg[0].d === -8, neg);
  const ask = [{ sku: 'AA1', qty: 5, pairs: neg[0].pairs }];
  await run(ask); let s = await st(); check('回報 5 盒：登記剩餘庫存 5、紅框消失', s.ex === 5 && s.neg === 0, s);
  check('有寫進雲端與紀錄', await g.evaluate(() => JSON.stringify(KV).includes('出貨頁現場回報')) && store._changes.boxes.length === 0);
  const again = await run(ask); s = await st(); check('同一筆再送一次：不會重複登記', s.ex === 5 && again.boxes[0].skipped, [s, again]);
  await setup(); await run([Object.assign({}, ask[0], { qty: 0 })]); s = await st(); check('回報 0：不加庫存、紅框消失', s.ex === 0 && s.neg === 0, s);
  await setup(); const stale = await run([Object.assign({}, ask[0], { pairs: [{ prevUploadedAt: 'old', latestUploadedAt: 'old2' }] })]); s = await st(); check('回答的不是現在這批減少：不登記、請重填', s.ex === 0 && s.neg === 1 && stale.boxes[0].skipped, [s, stale]);
  let e = null; try { await run([{ sku: 'AA1', qty: -1, pairs: [] }]); } catch (x) { e = x; } check('負數擋掉', !!e);
  check('禮盒頁沒有程式錯誤', !g.errs.length, g.errs);
  await b.close(); console.log(bad ? `\n❌ ${bad} 項沒過` : '\n全部通過'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
