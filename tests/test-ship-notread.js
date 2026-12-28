// 2026-12-28：有檔案沒讀進去（🛑）→ 出貨頁用紅框單獨列；其他提醒照舊黃框。用法：NM=order-batcher/tests/node_modules 路徑 node test-ship-notread.js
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
  const p = await b.newPage({ viewport: { width: 1000, height: 900 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.route('**/*', (r) => r.request().url() === 'http://t.local/' ? r.fulfill({ contentType: 'text/html; charset=utf-8', body: html }) : r.fulfill({ contentType: 'application/javascript', body: /firebase-app/.test(r.request().url()) ? FAKE : '' }));
  await p.goto('http://t.local/'); await p.waitForFunction(() => !document.getElementById('start1').disabled, null, { timeout: 5000 });
  const show = (type, warnings) => p.evaluate(([type, warnings]) => { JOBS.length = 0; JOBS.push({ id: 'x', type, status: 'done', createdAt: new Date().toISOString(), mmdd: '1228', by: '測', result: { mmdd: '1228', pdfs: { pdfs: ['a'], warnings } } }); PUSH();
    const q = (s) => [...document.querySelectorAll('#jobs ' + s)].map((e) => e.innerText); return { red: q('.note.bad'), yellow: q('.note:not(.bad)').filter((t) => t.startsWith('⚠')) }; }, [type, warnings]);
  for (const type of ['b2cOcr', 'b2cShip']) {
    let r = await show(type, ['🛑 這份託運單沒有讀進去：「甲<b>.pdf」', '🛑 這份檔案沒有讀進去：「乙.pdf」', '日期不是今天']);
    check(type + '：沒讀到的在紅框、一條一行、寫出幾個', r.red.length === 1 && /有 2 個檔案沒有讀進去/.test(r.red[0]) && /甲<b>\.pdf」\n🛑/.test(r.red[0]), JSON.stringify(r));
    check(type + '：其他提醒留在黃框', r.yellow.length === 1 && r.yellow[0].trim() === '⚠ 日期不是今天', JSON.stringify(r));
    if (process.env.SHOT) await p.locator('#jobs').screenshot({ path: process.env.SHOT + type + '.png' });
    r = await show(type, []); check(type + '：沒有提醒就什麼都不顯示', !r.red.length && !r.yellow.length, JSON.stringify(r));
    r = await show(type, ['日期不是今天']); check(type + '：舊紀錄只有一般提醒 → 只有黃框', !r.red.length && r.yellow.length === 1, JSON.stringify(r));
  }
  check('沒有程式錯誤', !errs.length, errs.join('；')); await b.close(); console.log(bad ? `❌ ${bad} 項失敗` : '✅ 全部通過'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
