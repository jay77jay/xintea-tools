// 規格 19（Jay 2026-12-02）：SG 採購單被刪除 → 卡片鎖住、問要不要保留；不保留的生產單之後又出現要重新開單並標示「之前刪除過」
// 重現：PO-0786（喜餅＿林俊銘 20261029-4）同仁在 SG 刪掉後，心茶重開生產單，工作程式把它掛回已刪除的 PO-0786。
// 用法：node test-b2b-sg-gone.js <放 b2b-worker.js 的資料夾> [xintea-b2b.html 路徑]
// 從 b2b-worker.js、xintea-b2b.html 抽出純函式跑（不啟動工作程式、不連網）。
'use strict';
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(path.resolve(process.argv[2]), 'b2b-worker.js'), 'utf8');
const html = fs.readFileSync(path.resolve(process.argv[3] || path.join(__dirname, '..', 'xintea-b2b.html')), 'utf8');
let fail = 0;
const ok = (c, msg, info) => { console.log((c ? '✅ ' : '❌ ') + msg + (info ? '（' + info + '）' : '')); if (!c) fail++; };
const grab = (text, re, what) => { const m = text.match(re); if (!m) { ok(false, '找不到 ' + what); return ''; } return m[0]; };
const fn = (text, name) => grab(text, new RegExp(`function ${name}\\([^)]*\\) ?\\{[\\s\\S]*?\\n\\}`), name);

// ---------- 工作程式 ----------
const code = [grab(src, /const stripNo = .*;/, 'stripNo'), fn(src, 'sgPoVerdict'), fn(src, 'prodIndex'), fn(src, 'pickNewRows')].join('\n');
let W = {};
try { W = new Function(code + '\nreturn { sgPoVerdict, prodIndex, pickNewRows };')(); } catch (e) { ok(false, '工作程式函式載入失敗', e.message); }

const P786 = { po: 'PO-0786', sgId: 211550, status: 'open', ref: '心茶B2B喜餅＿林俊銘\tAA00244\t客製化賀卡 客製化腰封\t20261029-4',
  prodNos: ['20261029-4'], src: [{ prodNo: '20261029-4' }], customer: '喜餅＿林俊銘' };
// 2026-12-02 在 SG 實際讀到的回應（已刪除和不存在的單一模一樣，都是 HTTP 200）
const DELETED = { http: 200, body: { status: 'success', response: { headers: {}, original: { status: false, message: 'Failed to get purchase order', error: 'Attempt to read property "store_id" on null' }, exception: null } } };
const ALIVE = (ref) => ({ http: 200, body: { status: 'success', response: { po_id: 786, po_details: { vendor_reference: ref, status: 1 }, products: [] } } });

if (W.sgPoVerdict) {
  ok(W.sgPoVerdict(P786, DELETED, []).verdict === 'gone', 'SG 讀不到、用參考編號也找不到 → 已刪除（PO-0786 重現）');
  ok(W.sgPoVerdict(P786, DELETED, null).verdict === 'unknown', 'SG 讀不到但參考編號查詢失敗 → 不確定，不鎖');
  ok(W.sgPoVerdict(P786, DELETED, [{ id: 211550, vendor_reference: P786.ref }]).verdict === 'unknown', '讀不到但清單裡還有這張 → 不確定，不鎖');
  ok(W.sgPoVerdict(P786, { http: 401, body: {} }, []).verdict === 'unknown', 'SG 登入過期（401）→ 不確定，不鎖');
  ok(W.sgPoVerdict(P786, { http: 500, body: null }, []).verdict === 'unknown', 'SG 錯誤（500）→ 不確定，不鎖');
  ok(W.sgPoVerdict(P786, ALIVE(P786.ref), null).verdict === 'ok', 'SG 還在、參考編號一樣 → 正常');
  ok(W.sgPoVerdict(P786, ALIVE(P786.ref.replace(/\t/g, '  ') + ' '), null).verdict === 'ok', '參考編號只差空白 → 正常');
  const mm = W.sgPoVerdict(P786, ALIVE('海沛舒1130出三重25箱'), null);
  ok(mm.verdict === 'mismatch' && /海沛舒/.test(mm.sgRef || ''), 'SG 這個編號現在是別張單 → 對不上（鎖，絕不能動那張 SG 單）', mm.sgRef);
  ok(W.sgPoVerdict(Object.assign({}, P786, { ref: '' }), ALIVE('任何東西'), null).verdict === 'ok', '舊採購單沒有存參考編號 → 不比對，視為正常');
}

if (W.prodIndex && W.pickNewRows) {
  const docs = [
    { po: 'PO-0786', status: 'void', prodNos: ['20261029-4'], src: [{ prodNo: '心茶禮盒生產單_代開-20261029-4' }], customer: '喜餅＿林俊銘',
      void: { at: '2026-12-02T03:00:00Z', by: 'Yi-Fen Su', reason: 'not-kept' } },
    { po: 'PO-0788', status: 'open', prodNos: ['20261029-1', '20261029-2'], src: [] },
    { po: 'PO-0790', status: 'void', prodNos: ['20261101-5'], void: { reason: 'rebuilt', movedTo: 'PO-0795' } },
    { po: 'PO-0795', status: 'open', prodNos: ['20261101-5'] },
  ];
  const ix = W.prodIndex(docs);
  ok(!ix.known['20261029-4'], '不保留（作廢）的採購單不算「系統已有」');
  ok(ix.known['20261029-1'] === 'PO-0788', '其他採購單照舊算已有');
  ok((ix.voided['20261029-4'] || [])[0] && ix.voided['20261029-4'][0].po === 'PO-0786', '記得 20261029-4 之前在 PO-0786 被刪除');
  ok(ix.known['20261101-5'] === 'PO-0795', '重建（保留）的：生產單算在新採購單');

  const rows = [
    { no: '20261029-4', printed: '2026-11-27', arrive: '2026-12-17', done: '' },   // 心茶重開，大表已有列印日期
    { no: '20261029-1', printed: '2026-11-27', arrive: '2026-12-18', done: '' },
    { no: '20261201-9', printed: '', arrive: '2026-12-20', done: '' },
    { no: '20261020-3', printed: '2026-11-01', arrive: '2026-11-10', done: '' },   // 已列印但系統沒有（照舊列出）
  ];
  const r = W.pickNewRows(rows, ix);
  ok(r.allUnprinted.some((x) => x.no === '20261029-4'), '之前刪除過的生產單又出現 → 重新走開單流程（就算大表已經有列印日期）');
  ok((r.allUnprinted.find((x) => x.no === '20261029-4') || {}).voidedBefore && /PO-0786/.test(r.allUnprinted.find((x) => x.no === '20261029-4').voidedBefore), '標示「之前刪除過（PO-0786…）」', (r.allUnprinted.find((x) => x.no === '20261029-4') || {}).voidedBefore);
  ok(!r.allUnprinted.some((x) => x.no === '20261029-1'), '系統已有的照舊不重開');
  ok(r.allUnprinted.some((x) => x.no === '20261201-9'), '還沒列印的新單照舊');
  ok(r.printedNotIn.map((x) => x.no).join() === '20261020-3', '「已列印但系統沒有」不含之前刪除過的');
  const doneRow = W.pickNewRows([{ no: '20261029-4', printed: '2026-11-27', arrive: '2026-12-17', done: '2026-12-15' }], ix);
  ok(!doneRow.allUnprinted.length, '之前刪除過、但大表已經是已生產 → 不重開');
}

// 呼叫點（結構檢查）
{ const body = src.slice(src.indexOf('async function scanSG'), src.indexOf('async function scanSG') + 4000);
  ok(body.indexOf('checkSgAlive(page, [p]') > 0 && body.indexOf('checkSgAlive(page, [p]') < body.indexOf('sgPoDetail(page, p.sgId)'), 'scanSG 先檢查 SG 採購單還在不在，才讀明細');
  ok(/sgPoAlive\(page, p\)/.test(fn(src, 'checkSgAlive')), 'checkSgAlive 用 sgPoAlive 判斷'); }
ok(/prodIndex\(/.test(src) && /pickNewRows\(/.test(src), 'scanNew 用 prodIndex／pickNewRows');
ok(/rebuildPO/.test(grab(src, /const HANDLERS = .*/, 'HANDLERS')), '新工作 rebuildPO（保留 → 在 SG 重建）');
ok(/p\.status !== 'void' && !p\.sgGone/.test(src), '啟動時也掃未完成的單（找出 SG 已刪除的）');

// ---------- 回報頁 ----------
let B = {};
try { B = new Function(fn(html, 'poBucket') + '\nreturn { poBucket };')(); } catch (e) { ok(false, '回報頁 poBucket 載入失敗', e.message); }
if (B.poBucket) {
  ok(B.poBucket({ status: 'open', sgGone: { at: 'x', verdict: 'gone' } }) === 'locked', 'SG 已刪除 → 卡片鎖住');
  ok(B.poBucket({ status: 'void', sgGone: { at: 'x' } }) === 'void', '不保留 → 作廢（隱藏）');
  ok(B.poBucket({ status: 'done' }) === 'done' && B.poBucket({ status: 'open' }) === 'open', '其他照舊');
}
ok(/id="keepPo"/.test(html) && /id="dropPo"/.test(html), '鎖住的卡片有「保留」「不保留」兩個按鈕');
ok(/startJob\('rebuildPO'/.test(html), '保留 → 排 rebuildPO');
ok(/status: ?'void'/.test(html), '不保留 → status 改成 void');
const ver = (html.match(/const APP_VERSION = '(v[\d-]+)'/) || [])[1];
ok(ver && ver > 'v2026-11-26-1', '回報頁版本號有更新', ver);
const wv = (src.match(/const VERSION = '([^']+)'/) || [])[1];
ok(wv && wv > 'b2b-worker-2026-11-26-2', '工作程式版本號有更新', wv);

console.log(fail ? `\n❌ ${fail} 項失敗` : '\n✅ 全部通過');
process.exit(fail ? 1 : 0);
