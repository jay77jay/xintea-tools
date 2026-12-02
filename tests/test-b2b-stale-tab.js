// 規格 21（Jay 2026-12-02）：開著的舊版分頁要提醒重新整理、擋住回報；鎖住的卡片處理完要自己重畫
// 重現：PO-0794 已鎖住，但同仁的分頁還是舊版，看不到鎖住、可以照舊數量回報。
// 用法：node test-b2b-stale-tab.js [xintea-b2b.html 路徑]
'use strict';
const fs = require('fs'), path = require('path');
const html = fs.readFileSync(path.resolve(process.argv[2] || path.join(__dirname, '..', 'xintea-b2b.html')), 'utf8');
let fail = 0, n = 0;
const ok = (c, msg, info) => { n++; console.log((c ? '✅ ' : '❌ ') + msg + (info ? '（' + info + '）' : '')); if (!c) fail++; };
const fn = (name) => { const m = html.match(new RegExp('(?:async )?function ' + name + '\\([^)]*\\) ?\\{[\\s\\S]*?\\n\\}')); return m ? m[0] : ''; };
const cur = (html.match(/const APP_VERSION = '(v[\d-]+)'/) || [])[1];

// ---------- 版本比較 ----------
let V = null; try { V = new Function(fn('pageVersion') + '\n' + fn('verOlder') + '\nreturn {pageVersion, verOlder};')(); } catch (e) { ok(false, '函式載入', e.message); }
if (V && V.verOlder) {
  ok(V.pageVersion(html) === cur, '從網頁原始碼讀得到版本號', V.pageVersion(html));
  ok(V.pageVersion('<html>404</html>') === '', '讀不到版本（404 頁）→ 空字串');
  ok(V.verOlder('v2026-12-02-2', 'v2026-12-02-3'), '舊版');
  ok(V.verOlder('v2026-12-02-9', 'v2026-12-02-10'), '同一天第 10 版比第 9 版新');
  ok(!V.verOlder('v2026-12-02-3', 'v2026-12-02-3'), '同版本不提醒');
  ok(!V.verOlder('v2026-12-02-4', 'v2026-12-02-3'), '線上還沒更新（快取）不提醒');
  ok(!V.verOlder('v2026-12-02-3', ''), '讀不到線上版本 → 不擋');
}

// ---------- 回報整段：舊版擋住、網路失敗不擋 ----------
async function commit(live, fetchFail, sticky) {
  const cache = { 'PO-0794': { po: 'PO-0794', reports: [], status: 'open' } };
  const run = new Function('fetch', 'Store', '$', 'location', 'APP_VERSION', `let STALE_VER=${JSON.stringify(sticky || '')}; const DEMO=true, repsOf=(p)=>p.reports||[], rollup=()=>({status:'open',done:null}), doneBlocked=()=>false;
    ${fn('pageVersion')}\n${fn('verOlder')}\n${fn('checkVersion')}\n${fn('commitReps')}\nreturn commitReps;`)(
    async () => { if (fetchFail) throw new Error('offline'); return { ok: true, text: async () => `const APP_VERSION = '${live}';` }; },
    { cache }, () => ({ classList: { remove() {} }, textContent: '' }), { href: 'https://x/xintea-b2b.html?po=1#a' }, 'v2026-12-02-3');
  let err = null; try { await run('PO-0794', (r) => [...r, { qty: 110 }], false); } catch (e) { err = e; }
  return { err, saved: cache['PO-0794'].reports.length };
}
(async () => {
  let r = await commit('v2026-12-02-4', false);
  ok(r.err && /舊版/.test(r.err.message) && r.err.stale && r.saved === 0, '舊版分頁按送出 → 擋住、沒有存', r.err && r.err.message);
  r = await commit('v2026-12-02-3', false); ok(!r.err && r.saved === 1, '最新版照常回報', r.err && r.err.message);
  r = await commit('', true); ok(!r.err && r.saved === 1, '讀不到線上版本（沒網路）→ 照常回報', r.err && r.err.message);
  r = await commit('', true, 'v2026-12-02-4'); ok(r.err && r.saved === 0, '之前已知是舊版，這次讀不到 → 還是擋');
  ok(/visibilitychange/.test(html) && /setInterval\(checkVersion/.test(html), '定時檢查＋切回分頁時檢查');
  ok(/id="staleBar"/.test(html) && /id="staleReload"/.test(html), '舊版提醒列與重新整理按鈕');

  // ---------- 鎖住的卡片自動重畫 ----------
  ok(/id="formPo"/.test(fn('drawQty')), '數量不符頁有 formPo（資料變動會重畫）');
  ok(/id="formPo"/.test(fn('drawLocked')), 'SG 已刪除頁有 formPo');
  ok(/drawForm\(d\.data\(\)\);[^\n]*watchJob\(JOB_ID\)/.test(fn('startFormLive')), '重畫後執行結果不會消失');
  ok(/keepWhy/.test(fn('formDirty')), '正在填原因時不會被重畫洗掉');
  // 行為：假的即時資料，鎖住頁收到變動
  const live = (dirty, key, newKey) => {
    const log = []; let cb = null;
    const doc = { exists: true, metadata: {}, data: () => ({ po: 'P', qtyDiff: newKey ? { key: newKey } : null }) };
    const run = new Function('db', '$', 'Store', 'formDirty', 'refreshProgress', 'drawForm', 'watchJob', `const DEMO=false, COL_PO='x', JOB_ID='j'; let FORM_UNSUB=null, FORM_BUSY=false;
${fn('startFormLive')}
return startFormLive;`)(
      { collection: () => ({ doc: () => ({ onSnapshot: (f) => { cb = f; return () => {}; } }) }) }, () => ({ dataset: { po: 'P', key } }), { cache: {} },
      () => dirty, () => log.push('數字'), () => log.push('重畫'), () => log.push('執行結果'));
    run('P'); cb(doc); cb(doc); return log.join();
  };
  ok(live(false, 'k1', null) === '重畫,執行結果', 'fixQty 改好 → 自動重畫、執行結果還在');
  ok(live(true, 'k1', null) === '重畫,執行結果', '就算原因填到一半，已改好也重畫');
  ok(live(true, 'k1', 'k1') === '數字', '原因填到一半、不符內容沒變 → 不洗掉');
  ok(live(true, undefined, null) === '數字', '一般回報頁填到一半 → 照舊不洗掉');
  ok(cur > 'v2026-12-02-3', '版本號有更新', cur);
  console.log(fail ? `\n❌ ${fail}/${n} 項失敗` : `\n✅ 全部通過 ${n}`); process.exit(fail ? 1 : 0);
})();
