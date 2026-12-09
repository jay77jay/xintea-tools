// 規格 26（Jay 2026-12-09）：心茶在生產單大表「異動簡述」寫刪單（例如「此單刪除請忽略」）→ 卡片鎖住、問要不要保留；
// 還沒開單的不開單；已回報完成的只提醒一次。
// 重現：許芳嘉 20261118-1（AA00342×45，PO-0787）心茶刪單改開 20261204-2／-3（PO-0801），
// 系統只當成「列印後有異動」重抓、亮用料紅條，PO-0787 還在待回報 → 可能重複做 45 盒。
// 用法：node test-b2b-xt-deleted.js <放 b2b-worker.js 的資料夾> [xintea-b2b.html 路徑]
'use strict';
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(path.resolve(process.argv[2]), 'b2b-worker.js'), 'utf8');
const html = fs.readFileSync(path.resolve(process.argv[3] || path.join(__dirname, '..', 'xintea-b2b.html')), 'utf8');
let fail = 0, n = 0;
const ok = (c, msg, info) => { n++; console.log((c ? '✅ ' : '❌ ') + msg + (info !== undefined ? '（' + info + '）' : '')); if (!c) fail++; };
const grab = (t, re) => (t.match(re) || [''])[0];
const fn = (t, name) => grab(t, new RegExp(`function ${name}\\([^)]*\\) ?\\{[\\s\\S]*?\\n\\}`));

// ---------- 工作程式 ----------
let W = null;
try {
  W = new Function([grab(src, /const stripNo = .*;/), grab(src, /const XT_DEL_RE = .*;/), grab(src, /const isLive = .*;/),
    fn(src, 'isXtDeleted'), fn(src, 'pickXtDeleted'), fn(src, 'prodIndex'), fn(src, 'pickNewRows'), fn(src, 'pickRefresh')].join('\n')
    + '\nreturn { isXtDeleted, pickXtDeleted, isLive, prodIndex, pickNewRows, pickRefresh };')();
} catch (e) { ok(false, '工作程式函式載入', e.message); }

if (W && typeof W.isXtDeleted === 'function') {
  for (const t of ['此單刪除請忽略', '此單 刪除 請忽略', '整單取消', '此張生產單取消', '取消此單', '訂單取消', '客戶取消訂單', '作廢', '刪單', '請忽略此單'])
    ok(W.isXtDeleted(t), `「${t}」→ 認成刪單`);
  for (const t of ['提袋全為YY000071', 'YY000068 刪除料件', '刪除提袋', '換71素面提袋', '客戶追加為91盒', '取消賀卡', '改12/2黑貓寄出', '', undefined])
    ok(!W.isXtDeleted(t), `「${t}」→ 不是刪單`);
} else ok(false, '工作程式有 isXtDeleted');

if (W && typeof W.pickXtDeleted === 'function') {
  const docs = [
    { po: 'PO-0787', status: 'open', customer: '喜餅＿許芳嘉', prodNos: ['20261118-1'], src: [{ prodNo: '心茶禮盒生產單_代開-20261118-1', sku: 'AA00342', qty: 45 }] },
    { po: 'PO-0801', status: 'open', customer: '喜餅＿許芳嘉', prodNos: ['20261204-2', '20261204-3'] },
    { po: 'PO-0760', status: 'done', customer: '喜餅＿歐美', prodNos: ['20261103-2'] },
    { po: 'PO-0761', status: 'done', customer: '喜餅＿某', prodNos: ['20261020-1'], xtDelNoted: ['20261020-1|此單刪除請忽略'] },
    { po: 'PO-0770', status: 'open', prodNos: ['20261110-1'], xtDelKept: ['20261110-1|整單取消'] },
    { po: 'PO-0771', status: 'open', prodNos: ['20261111-1'], xtDel: { at: 'x', nos: [] } },
    { po: 'PO-0700', status: 'void', prodNos: ['20261001-1'] },
  ];
  const rows = [
    { no: '20261118-1', note: '此單刪除請忽略', changed: '2026-12-04', printed: '2026-12-02', done: '' },
    { no: '20261204-3', note: '', changed: '', printed: '2026-12-08' },
    { no: '20261103-2', note: '提袋全為YY000071', changed: '2026-12-02', printed: '2026-11-27', done: '2026-12-08' },
    { no: '20261020-1', note: '此單刪除請忽略', changed: '2026-11-01', printed: '2026-10-25' },
    { no: '20261110-1', note: '整單取消', changed: '2026-11-20' },
    { no: '20261111-1', note: '整單取消', changed: '2026-11-21' },
    { no: '20261209-5', note: '此單取消', changed: '2026-12-09', printed: '', arrive: '2026-12-15' },
    { no: '20261209-6', note: '', changed: '', printed: '', arrive: '2026-12-15' },
  ];
  const r = W.pickXtDeleted(rows, docs, W.isLive);
  const l787 = r.lock.find((x) => x.po === 'PO-0787');
  ok(l787 && l787.nos[0].no === '20261118-1' && l787.nos[0].note === '此單刪除請忽略', 'PO-0787 心茶寫「此單刪除請忽略」→ 鎖住（重現許芳嘉）', JSON.stringify(r.lock));
  ok(!r.lock.some((x) => x.po === 'PO-0801'), '沒寫刪單的 PO-0801 不鎖');
  ok(!r.lock.some((x) => x.po === 'PO-0760') && !r.done.some((x) => x.po === 'PO-0760'), '歐美 20261103-2「提袋全為YY000071」→ 不是刪單');
  ok(!r.lock.some((x) => x.po === 'PO-0770'), '之前選「保留」、異動簡述沒變 → 不再鎖');
  ok(!r.lock.some((x) => x.po === 'PO-0771'), '已經鎖住的不重複鎖');
  ok(!r.done.some((x) => x.po === 'PO-0761'), '已回報完成、提醒過的 → 不再提醒');
  ok(r.unopened.some((x) => x.no === '20261209-5'), '還沒開單就被刪的 → 列在「不開單」', JSON.stringify(r.unopened));
  const r2 = W.pickXtDeleted([{ no: '20261103-2', note: '此單刪除請忽略', changed: '2026-12-09' }], docs, W.isLive);
  ok(r2.done.some((x) => x.po === 'PO-0760'), '已回報完成的被寫刪單 → 提醒（不鎖）');
  const r3 = W.pickXtDeleted([{ no: '20261110-1', note: '此單作廢', changed: '2026-12-09' }], docs, W.isLive);
  ok(r3.lock.some((x) => x.po === 'PO-0770'), '保留過、但心茶又改了刪單說明 → 再鎖');

  ok(!W.isLive(docs[5]), '刪單鎖住的卡片不算「進行中」（不重抓、不印配送單、不接收）');
  ok(W.isLive(Object.assign({}, docs[5], { xtDel: null })), '選保留（xtDel 清成 null）→ 恢復進行中');

  // 搜尋新訂單：被刪的不開單
  const ix = W.prodIndex(docs);
  const keep = rows.filter((x) => !W.isXtDeleted(x.note));
  const nr = W.pickNewRows(keep, ix);
  ok(!nr.allUnprinted.some((x) => x.no === '20261209-5') && nr.allUnprinted.some((x) => x.no === '20261209-6'), '還沒開單就刪的不開單，其他照開');
  // 鎖住後不再重抓（不會再亮用料紅條、重印生產單）
  const locked = docs.map((p) => p.po === 'PO-0787' ? Object.assign({}, p, { xtDel: { at: 't', nos: l787 ? l787.nos : [] } }) : p);
  const rf = W.pickRefresh(rows, locked, ix.known, W.isLive);
  ok(!rf.todo.some((x) => x.po === 'PO-0787'), 'PO-0787 鎖住後不再到 EIP 重抓', JSON.stringify(rf));
} else ok(false, '工作程式有 pickXtDeleted');

ok(/異動(簡述|說明|內容)/.test(src) && /note:/.test(grab(src, /const sheetRows = rows\.slice[\s\S]*?\}\)\);/)), '讀生產單大表時一起讀「異動簡述」');
ok(/xtDel/.test(grab(src, /async function scanNew[\s\S]*?\n\}/)), '搜尋新訂單會鎖刪單的卡片');

// ---------- 回報頁 ----------
let P = null;
try { P = new Function(fn(html, 'poBucket') + '\nreturn { poBucket };')(); } catch (e) { ok(false, '回報頁函式載入', e.message); }
if (P) {
  ok(P.poBucket({ status: 'open', xtDel: { at: 't', nos: [] } }) === 'locked', '回報頁：心茶刪單 → 鎖住');
  ok(P.poBucket({ status: 'open', xtDel: null }) === 'open', '回報頁：保留後 → 恢復待回報');
  ok(P.poBucket({ status: 'void', xtDel: { at: 't' } }) === 'void', '回報頁：不保留 → 作廢隱藏');
}
const dl = grab(html, /function drawLocked\([^)]*\) ?\{[\s\S]*?\n\}/);
ok(/xtDel/.test(dl) && /xt-deleted/.test(dl) && /xtDelKept/.test(dl), '鎖住畫面有心茶刪單的說明、保留（記 xtDelKept）、不保留（xt-deleted）');
ok(/xtDel/.test(grab(html, /function itemHtml\([^)]*\) ?\{[\s\S]*?\n\}/)), '清單卡片顯示「心茶已刪單」');
ok(/xtDel:/.test(grab(html, /const RESULT_NAMES = [\s\S]*?\};/)), '搜尋結果列出鎖住的刪單');

console.log(`\n${n - fail}/${n} 通過`);
process.exit(fail ? 1 : 0);
