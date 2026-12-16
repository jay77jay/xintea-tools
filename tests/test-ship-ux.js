// UX 優化規格 P0（2026-12-16）：xintea-ship.html 的停用原因、工作程式狀態、欄位即時檢查
// 用法：node test-ship-ux.js [xintea-ship.html 路徑]
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const HTML = path.resolve(process.argv[2] || path.join(__dirname, '..', 'xintea-ship.html'));
const html = fs.readFileSync(HTML, 'utf8');
const results = [];
const check = (name, ok, info) => { results.push(!!ok); console.log(`${ok ? '✅' : '❌'} ${name}${info ? '（' + info + '）' : ''}`); };

const ver = (html.match(/const VERSION = '(xintea-ship-[\d-]+)'/) || [])[1];
check('版本號 > xintea-ship-2026-12-14-1', ver && ver > 'xintea-ship-2026-12-14-1', ver);

// ---- 頁面結構 ----
check('P0-5 新竹出貨日期提示字不是日期', /id="hctDate"[^>]*placeholder="留空＝自動用出廠日"/.test(html));
check('P0-5 新竹出貨日期那列有 id（只給管理者看）', /id="hctRow"/.test(html) && /\$\('hctRow'\)\.classList\.toggle\('hide', !isAdmin\(\)\)/.test(html));
check('P0-2 每顆大按鈕下面有原因欄', ['why1', 'why2', 'why3'].every((id) => new RegExp(`id="${id}"`).test(html)));
check('P0-4 欄位下面有紅字欄', ['err_windowDays', 'err_hctDate', 'err_mmdd'].every((id) => new RegExp(`id="${id}"`).test(html)));
check('順手修：確認視窗寫「上午／中午／下午」', /上午／中午／下午」時段/.test(html) && !/請選「上午／下午」/.test(html));
check('設定邏輯沒變：editable 判斷', html.includes("const editable = !!user && (isAdmin() || !(S.admins || []).length);"));
check('設定邏輯沒變：isAdmin／can', html.includes("const isAdmin = () => !!user && (S.admins || []).map((x) => x.toLowerCase()).includes(user.email.toLowerCase());")
  && html.includes("const can = (gate) => !!user && ((S.gates || {})[gate] !== 'admin' || isAdmin());"));
check('設定邏輯沒變：_settings 寫入格式', html.includes("doc('_settings').set({ admins, gates, updatedAt: new Date().toISOString(), updatedBy: user.email })"));
check('送出格式沒變：b2cStart', html.includes("addJob({ type: 'b2cStart', label, windowDays, dryRun: dry, hctDate: hctDate || null, mmdd: md(t), shipFrom, shipTo })"));
check('送出前再檢查一次（start1 用 fieldErrors）', /\$\('start1'\)\.onclick = async \(\) => \{[\s\S]{0,400}fieldErrors\(/.test(html));
check('工作程式狀態每 30 秒重算', /setInterval\([^;]*30e3\)/.test(html) || /setInterval\([^;]*30000\)/.test(html));

// ---- 純函式 ----
const from = html.indexOf('/* ---- P0 UX 純函式 ---- */'), to = html.indexOf('/* ---- end P0 UX ---- */');
if (from < 0 || to < 0) { check('找得到 P0 UX 純函式區', false); }
else {
  const ctx = {}; vm.createContext(ctx);
  vm.runInContext(html.slice(from, to) + '\nthis.wv = workerView; this.fe = fieldErrors; this.br = blockReason;', ctx);
  const NOW = Date.parse('2026-12-16T02:00:00Z'), ago = (m) => new Date(NOW - m * 60e3).toISOString();

  // workerView(loggedIn, loaded, w, nowMs, timedOut)
  let v = ctx.wv(false, false, null, NOW, false);
  check('未登入 → ⚪ 未登入', v.state === 'na' && /⚪/.test(v.text) && /登入後/.test(v.text), v.text);
  v = ctx.wv(true, false, null, NOW, false);
  check('登入後還在讀 → 讀取中', v.state === 'loading' && /讀取中/.test(v.text), v.text);
  v = ctx.wv(true, false, null, NOW, true);
  check('讀超過 10 秒 → 讀不到狀態，請重新整理', v.state === 'unknown' && /讀不到狀態，請重新整理/.test(v.text), v.text);
  v = ctx.wv(true, true, null, NOW, false);
  check('沒有紀錄 → 🔴 從沒連線過', v.state === 'off' && /🔴/.test(v.text) && /從沒連線過/.test(v.text), v.text);
  v = ctx.wv(true, true, { at: ago(2), version: 'w1' }, NOW, false);
  check('2 分鐘前 → 🟢 可以用', v.state === 'ok' && /🟢/.test(v.text) && /可以用/.test(v.text), v.text);
  v = ctx.wv(true, true, { at: ago(4.5), version: 'w1' }, NOW, false);
  check('4.5 分鐘前 → 仍算可以用（門檻 5 分鐘）', v.state === 'ok', v.text);
  v = ctx.wv(true, true, { at: ago(12), version: 'w1' }, NOW, false);
  check('12 分鐘前 → 🔴 離線（最後連線 12 分鐘前）', v.state === 'off' && /🔴/.test(v.text) && /最後連線 12 分鐘前/.test(v.text), v.text);
  v = ctx.wv(true, true, { at: ago(12), version: 'w1' }, NOW, true);
  check('已讀到資料就不管逾時', v.state === 'off', v.text);

  // fieldErrors({ windowDays, hctDate, mmdd, useMmdd })
  const ok = (o) => Object.keys(ctx.fe(o)).length === 0;
  check('抓幾天：留空 OK（沿用預設）', ok({ windowDays: '' }));
  check('抓幾天：10 OK', ok({ windowDays: '10' }));
  check('抓幾天：-3 擋', !!ctx.fe({ windowDays: '-3' }).windowDays, ctx.fe({ windowDays: '-3' }).windowDays);
  check('抓幾天：0 擋', !!ctx.fe({ windowDays: '0' }).windowDays);
  check('抓幾天：61 擋', !!ctx.fe({ windowDays: '61' }).windowDays);
  check('抓幾天：2.5 擋', !!ctx.fe({ windowDays: '2.5' }).windowDays);
  check('抓幾天：abc 擋', !!ctx.fe({ windowDays: 'abc' }).windowDays);
  check('新竹日期：留空 OK', ok({ hctDate: '' }));
  check('新竹日期：2026/12/16 OK', ok({ hctDate: '2026/12/16' }));
  check('新竹日期：abc 擋', !!ctx.fe({ hctDate: 'abc' }).hctDate, ctx.fe({ hctDate: 'abc' }).hctDate);
  check('新竹日期：2026/13/01 擋', !!ctx.fe({ hctDate: '2026/13/01' }).hctDate);
  check('新竹日期：2026/02/30 擋', !!ctx.fe({ hctDate: '2026/02/30' }).hctDate);
  check('新竹日期：2026-12-16 擋（格式要用斜線）', !!ctx.fe({ hctDate: '2026-12-16' }).hctDate);
  check('MMDD：沒選進階那項就不檢查', ok({ mmdd: '9999', useMmdd: false }));
  check('MMDD：9999 擋', !!ctx.fe({ mmdd: '9999', useMmdd: true }).mmdd, ctx.fe({ mmdd: '9999', useMmdd: true }).mmdd);
  check('MMDD：1301 擋', !!ctx.fe({ mmdd: '1301', useMmdd: true }).mmdd);
  check('MMDD：0431 擋', !!ctx.fe({ mmdd: '0431', useMmdd: true }).mmdd);
  check('MMDD：0229 OK', ok({ mmdd: '0229', useMmdd: true }));
  check('MMDD：1216 OK', ok({ mmdd: '1216', useMmdd: true }));
  check('MMDD：空白擋', !!ctx.fe({ mmdd: '', useMmdd: true }).mmdd);

  // blockReason({ user, allowed, worker, field, flow })
  const base = { user: true, allowed: true, worker: 'ok', field: '', flow: '' };
  const br = (o) => ctx.br(Object.assign({}, base, o));
  check('都沒問題 → 空字串', br({}) === '');
  check('未登入優先', /請先按右上角 Google 登入/.test(br({ user: false, allowed: false, worker: 'na', field: 'x', flow: 'y' })));
  check('權限第二', br({ allowed: false, worker: 'off', field: 'x' }) === '這一步只限管理者');
  check('離線第三', /公司電腦的工作程式沒開，請先開啟/.test(br({ worker: 'off', field: 'x', flow: 'y' })));
  check('讀不到狀態 → 請重新整理', /讀不到/.test(br({ worker: 'unknown' })));
  check('讀取中 → 等一下', /讀取/.test(br({ worker: 'loading' })));
  check('欄位錯誤第四', br({ field: '「抓未來幾天的訂單」', flow: 'y' }) === '請先改好：「抓未來幾天的訂單」');
  check('流程原因最後', br({ flow: '等第 2 段跑完才能送印' }) === '等第 2 段跑完才能送印');
}

const pass = results.filter(Boolean).length;
console.log(pass === results.length ? `\n✅ 全部 ${pass} 項通過` : `\n❌ ${results.length - pass} 項沒過（${pass}/${results.length}）`);
process.exit(pass === results.length ? 0 : 1);
