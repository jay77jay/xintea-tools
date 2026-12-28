// 2026-12-28：shipment.html 改版後，第 2 段／先 OCR 自動更新成新版再接著跑，不用人再按一次；確認出貨不能重新整理（勾選會不見）
// 用真的瀏覽器＋真的 agent-driver.js 的版本檢查；頁面是假的，不碰 Firestore。用法：node test-ship-fresh.js <放 b2c-ship.js 的資料夾> <shipment 資料夾>
'use strict';
const fs = require('fs'), path = require('path');
const { chromium } = require(path.join(process.env.NM || path.join(__dirname, '..', '..', 'order-batcher', 'tests', 'node_modules'), 'playwright'));
const DIR = path.resolve(process.argv[2]), SHIP = path.resolve(process.argv[3]);
let bad = 0; const check = (n, ok, i) => { if (!ok) bad++; console.log(`${ok ? '✅' : '❌'} ${n}${ok || i === undefined ? '' : '（' + i + '）'}`); };
const src = fs.readFileSync(path.join(DIR, 'b2c-ship.js'), 'utf8');
(async () => {
  const root = path.join(process.env.LOCALAPPDATA || '', 'ms-playwright');
  const d = fs.existsSync(root) ? fs.readdirSync(root).filter((x) => /^chromium-\d+$/.test(x)).sort().pop() : null;
  const b = await chromium.launch(fs.existsSync(chromium.executablePath()) ? {} : { executablePath: path.join(root, d, 'chrome-win64/chrome.exe') });
  const p = await b.newPage(); let ver = 'v2026-01-01-1', stuck = null, noFetch = false, loads = 0;
  const body = (v) => `<!doctype html><meta charset=utf-8><h1>出貨比對 <span>${v}</span></h1><input id=vendorInput><input id=tick type=checkbox><script>let firebaseReady=false;setTimeout(()=>{firebaseReady=true},300)</script>`;
  await p.route('**/*', (r) => { const u = new URL(r.request().url());
    if (u.pathname === '/agent-driver.js') return r.fulfill({ contentType: 'application/javascript', body: fs.readFileSync(path.join(SHIP, 'agent-driver.js')) });
    if (r.request().isNavigationRequest()) { loads++; return r.fulfill({ contentType: 'text/html', body: body(stuck || ver) }); }
    return noFetch ? r.abort() : r.fulfill({ contentType: 'text/html', body: body(ver) }); });
  const logs = []; const log = async (m) => { logs.push(m); };
  const api = require(path.join(DIR, 'b2c-ship.js'))({ db: {}, COL_JOB: 'x', pageFor: async () => p })._test;
  const run = async (o) => { logs.length = 0; const n = loads; const pg = await api.shipPage(log, o); return { pg, reloaded: loads - n, h1: await pg.innerText('h1') }; };
  const agent = (pg) => pg.evaluate(async () => { const XA = (await import('/agent-driver.js?v=' + Date.now())).default; return (await XA.runStage2({})).stoppedAt || ''; });
  await run({ fresh: true });
  let r = await run({ fresh: true }); check('同一版：不重新整理', r.reloaded === 0 && !logs.length, logs.join());
  await p.check('#tick'); ver = 'v2026-01-01-2';
  r = await run(); check('確認出貨（沒帶 fresh）：有新版也不重新整理，勾選還在', r.reloaded === 0 && await p.isChecked('#tick'));
  r = await run({ fresh: true }); check('有新版：重新整理一次、等登入好才回來', r.reloaded === 1 && /-2/.test(r.h1) && await p.evaluate(() => firebaseReady), JSON.stringify([r.reloaded, r.h1]));
  check('紀錄有寫更新成哪一版', /v2026-01-01-1 → v2026-01-01-2/.test(logs[0]) && /已經是新版/.test(logs[1]), logs.join('／'));
  check('接著跑：agent-driver 不再停在「是舊版」', !/是舊版/.test(await agent(r.pg)));
  ver = 'v2026-01-01-3'; stuck = 'v2026-01-01-2';
  r = await run({ fresh: true }); check('更新後還是舊版：只試一次、不會一直重新整理', r.reloaded === 1);
  const st = await agent(r.pg); check('那種情況照舊由 agent-driver 停下來', /是舊版/.test(st), st); await p.waitForTimeout(1900);
  stuck = null; noFetch = true; r = await run({ fresh: true }); check('讀不到線上版本：照舊跑、不重新整理', r.reloaded === 0);
  const uses = [...src.matchAll(/await shipPage\(log(.*?)\)/g)].map((m) => m[1]), conf = src.slice(src.indexOf('async function b2cConfirm'));
  check('第 2 段、先 OCR 帶 fresh；確認出貨不帶', uses.filter((x) => /fresh: true/.test(x)).length === 2 && /await shipPage\(log\);/.test(conf), uses.join('|'));
  await b.close(); console.log(bad ? `❌ ${bad} 項失敗` : '✅ 全部通過'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
