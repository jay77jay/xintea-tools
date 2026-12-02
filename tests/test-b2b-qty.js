// 規格 20（Jay 2026-12-02）：生產單數量／料號跟系統不符 → 卡片鎖住；「改成新數量」自動改 SG；沒處理完不能回報完成、不鎖 SG
// 重現：PO-0786→0794（20261029-4 AA00244 110→135，紅條被按「我已確認異動」，重建照抄 110）
// 用法：node test-b2b-qty.js <放 b2b-worker.js 的資料夾> [xintea-b2b.html]（不啟動工作程式、不連網、SG 是假的）
'use strict';
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(path.resolve(process.argv[2]), 'b2b-worker.js'), 'utf8');
const html = fs.readFileSync(path.resolve(process.argv[3] || path.join(__dirname, '..', 'xintea-b2b.html')), 'utf8');
let fail = 0, n = 0;
const ok = (c, msg, info) => { n++; console.log((c ? '✅ ' : '❌ ') + msg + (info !== undefined ? '（' + info + '）' : '')); if (!c) fail++; };
const grab = (t, re) => (t.match(re) || [''])[0];
const fn = (t, name) => grab(t, new RegExp(`(async )?function ${name}\\([^)]*\\) ?\\{[\\s\\S]*?\\n\\}`));
const body = (name) => { const i = src.indexOf('async function ' + name + '('); return i < 0 ? '' : src.slice(i, src.indexOf('\n}', i)); };
const pure = ['qtyAlerts', 'qtyDiffs', 'applyQty', 'sgQtyBody', 'sgQtyCheck', 'sheetQtyMap', 'pickLatest'];
let W = null;
try { W = new Function([grab(src, /const num = .*;/), grab(src, /const stripNo = .*;/), ...pure.map((x) => fn(src, x))].join('\n') + `\nreturn {${pure.join(',')}};`)(); }
catch (e) { ok(false, '工作程式函式載入', e.message); }
const P = (x) => Object.assign({ po: 'PO-0794', status: 'open', sgId: 212394, prodNos: ['20261029-4'],
  src: [{ prodNo: '心茶禮盒生產單_代開-20261029-4', sku: 'AA00244', qty: 110, mat: { YY1: 135 } }], lines: [{ sku: 'AA00244', name: '禮盒', qty: 110 }], reports: [],
  alerts: [{ at: '2026-11-30', text: '生產單 20261029-4 列印後有異動：AA00244 數量 110 → 135（生產單下載後比對）' }],
  ack: ['2026-11-30|生產單 20261029-4 列印後有異動：AA00244 數量 110 → 135（生產單下載後比對）'] }, x);
if (W) {
  const d = W.qtyDiffs(P(), null);
  ok(d && d.items.length === 1 && d.items[0].from === 110 && d.items[0].to === 135, 'PO-0794 重現：紅條已確認，仍判定 110→135 不符', d && d.key);
  ok(W.qtyDiffs(P({ alerts: [] }), { '20261029-4': { AA00244: 135 } }).items[0].to === 135, '生產單大表數量不同 → 不符');
  ok(W.qtyDiffs(P({ alerts: [] }), { '20261029-4': { AA00244: 110 } }) === null, '一樣 → 沒事');
  ok(W.qtyDiffs(P({ alerts: [] }), { '20261029-4': { AA00999: 110 } }).items[0].kind === 'sku', '料號不同 → 不符（sku）');
  ok(W.qtyDiffs(P({ alerts: [] }), {}) === null, '大表沒有這張 → 不判斷');
  ok(W.qtyDiffs(P({ alerts: [] }), { '20261029-4': { AA00244: 0 } }) === null, '大表數量空白／0 → 不判斷');
  ok(W.qtyDiffs(P({ qtyKept: { key: d.key } }), null) === null, '已選「維持原數量」的同一個不符 → 不再鎖');
  ok(!!W.qtyDiffs(P({ qtyKept: { key: d.key } }), { '20261029-4': { AA00244: 150 } }), '維持後心茶又改成 150 → 重新鎖');
  ok(W.qtyDiffs(P({ qtyDoneAlerts: P().ack }), null) === null, '處理過的舊紅條不會一直重鎖');
  const m = W.sheetQtyMap([{ no: '1', sku: 'A', qty: 2 }, { no: '1', sku: 'A', qty: 3 }, { no: '1', sku: 'B', qty: 4 }]);
  ok(m['1'].A === 5 && m['1'].B === 4, '大表同生產單多列 → 依料號加總');
  // 最新數量：EIP 與大表
  ok(W.pickLatest({ AA00244: 135 }, { AA00244: 135 }).qty.AA00244 === 135, 'EIP 和大表一致 → 用它');
  ok(/不一致/.test(W.pickLatest({ AA00244: 135 }, { AA00244: 110 }).error || ''), 'EIP 和大表不一致 → 不改');
  ok(W.pickLatest(null, { AA00244: 140 }).qty.AA00244 === 140, 'EIP 查不到 → 用大表');
  ok(!!W.pickLatest(null, null).error, '都查不到 → 不改');
  const a = W.applyQty(P(), { '20261029-4': { qty: { AA00244: 135 }, mat: { YY1: 135 } } });
  ok(!a.error && a.lines[0].qty === 135 && a.src[0].qty === 135, '更新後 卡片 135', JSON.stringify(a.lines && a.lines[0].qty));
  ok(/料號/.test(W.applyQty(P(), { '20261029-4': { qty: { AA00999: 135 } } }).error || ''), '料號變了 → 不自動改');
  ok(/合計/.test(W.applyQty(P({ lines: [{ sku: 'AA00244', qty: 100 }] }), { '20261029-4': { qty: { AA00244: 135 } } }).error || ''), '卡片和生產單合計本來就不同 → 不自動改');
  ok(/回報/.test(W.applyQty(P({ reports: [{ lines: [{ sku: 'AA00244', qty: 120 }] }] }), { '20261029-4': { qty: { AA00244: 115 } } }).error || ''), '新數量比已回報少 → 不自動改');
  // SG 送出與讀回
  const g = () => ({ id: 212394, po_id: 794, history: [], addresses: [], data_source: null, po_details: { status: 1, in_stock_status: 1, vendor_reference: 'R' },
    products: [{ id: 1, item_id: 9, isku: 'AA00244 ', name: '禮盒', cost: '0', quantity: 110, received: 0, in_stock: 0, status: 0, units: [] }, { id: 2, item_id: 8, isku: 'X', cost: '0', quantity: 5, received: 5, in_stock: 0, status: 0 }] });
  const b = W.sgQtyBody(g(), { AA00244: 135, X: 5 });
  ok(!b.error && b.body.stock_lists[0].quantity === 135 && b.body.stock_lists[1].quantity === 5, 'SG 送出：只改那一項');
  ok(b.body.stock_lists.every((x) => x.received_changed === 0 && x.units.every((u) => u.quantity_changed === 0)), 'SG 送出：不動接收');
  ok(b.body.stock_lists[0].quantity_changed === 25 && b.body.stock_lists[1].quantity_changed === 0, 'SG 送出：差額＝新－舊（跟 SG 編輯頁一樣；PO-0794 差額送 0 沒改到）');
  ok(W.sgQtyBody(g(), { AA00244: 100, X: 5 }).body.stock_lists[0].quantity_changed === -10, 'SG 送出：減少時差額是負的');
  ok(b.body.po_details.status === 1 && b.body.delete_ids.length === 0, 'SG 送出：不鎖單、不刪品項');
  ok(/鎖定/.test(W.sgQtyBody(Object.assign(g(), { po_details: { status: 0 } }), { AA00244: 135, X: 5 }).error || ''), 'SG 已鎖單 → 不改');
  ok(/已接收/.test(W.sgQtyBody(g(), { AA00244: 135, X: 3 }).error || ''), '新數量小於已接收 → 不改');
  ok(/品項/.test(W.sgQtyBody(g(), { AA00244: 135 }).error || ''), 'SG 品項和卡片不同 → 不改');
  const g3 = g(); g3.products[0].cost = '12'; ok(/單價/.test(W.sgQtyBody(g3, { AA00244: 135, X: 5 }).error || ''), '有單價（總額要重算）→ 不改');
  ok(W.sgQtyBody(g(), { AA00244: 110, X: 5 }).same === true, 'SG 已經是新數量（重按）→ 不重送');
  const after = g(); after.products[0].quantity = 135;
  ok(W.sgQtyCheck(g(), after, { AA00244: 135, X: 5 }) === '', '讀回正確');
  ok(/數量/.test(W.sgQtyCheck(g(), g(), { AA00244: 135, X: 5 })), '讀回沒變 → 報錯');
  const st = g(); st.products[0].quantity = 135; st.products[0].in_stock = 25; ok(/入庫/.test(W.sgQtyCheck(g(), st, { AA00244: 135, X: 5 })), '讀回入庫數變了 → 報錯');
  const lk = g(); lk.products[0].quantity = 135; lk.po_details.status = 0; ok(/鎖/.test(W.sgQtyCheck(g(), lk, { AA00244: 135, X: 5 })), '讀回變成鎖單 → 報錯');
}
// 呼叫點
const sg = body('scanSG'), nw = body('scanNew'), rb = body('rebuildPO'), fx = body('fixQty');
ok(/qtyDiff/.test(sg.slice(sg.indexOf('fullRecv ='), sg.indexOf('AUTO_LOCK'))), 'scanSG：有未處理的不符不鎖 SG');
ok(/checkQty\(/.test(nw), 'scanNew：每次比對未完成單');
ok(/fixQty/.test(grab(src, /const HANDLERS = .*/)), '新工作 fixQty');
ok(fx.indexOf('sgPoAlive') > 0 && fx.indexOf('sgPoAlive') < fx.indexOf('sgSetQty('), 'fixQty：先確認 SG 是同一張單才改');
ok(fx.indexOf('sgSetQty(') > 0 && fx.indexOf('sgSetQty(') < fx.indexOf('qtyDiff: null'), 'fixQty：SG 改成功才解鎖卡片');
ok(/latestFor\(/.test(rb) && /'ack'/.test(rb), '重建：用最新數量，不抄已確認');
let B = null; try { B = new Function(fn(html, 'poBucket') + '\n' + fn(html, 'doneBlocked') + '\nreturn {poBucket, doneBlocked};')(); } catch (e) { ok(false, '回報頁函式載入', e.message); }
if (B) {
  ok(B.poBucket({ status: 'open', qtyDiff: { key: 'k' } }) === 'qty', '數量不符 → 卡片鎖住');
  ok(B.poBucket({ status: 'open', qtyDiff: null }) === 'open' && B.poBucket({ status: 'void', qtyDiff: {} }) === 'void' && B.poBucket({ status: 'open', sgGone: {}, qtyDiff: {} }) === 'locked', '其他分類照舊');
  ok(B.doneBlocked({ qtyDiff: { key: 'k' } }, 'done') && !B.doneBlocked({ qtyDiff: { key: 'k' } }, 'open') && !B.doneBlocked({}, 'done'), '沒處理完不能變成已完成');
}
ok(/doneBlocked\(cur/.test(fn(html, 'commitReps')), '回報存檔（交易內）也擋');
ok(/id="fixQty"/.test(html) && /id="keepQty"/.test(html) && /startJob\('fixQty'/.test(html), '兩個按鈕');
ok(/id="keepWhy"/.test(html), '維持原數量要填原因');
ok((html.match(/const APP_VERSION = '(v[\d-]+)'/) || [])[1] > 'v2026-12-02-2', '網頁版本');
ok((src.match(/const VERSION = '([^']+)'/) || [])[1] > 'b2b-worker-2026-12-02-1', '工作程式版本');
// ---------- fixQty 整段（假 SG、假 Firestore） ----------
async function flow({ ignore = false, gone = false, printFail = false, eip = 135 } = {}) {
  let doc = P({ qtyDiff: { key: 'k', items: [] }, ref: 'R', date: '2026-12-02' }), puts = 0, printed = 0;
  const sgq = { id: 212394, po_id: 794, history: [], addresses: [], po_details: { status: 1, vendor_reference: 'R' }, products: [{ id: 1, item_id: 9, isku: 'AA00244', cost: '0', quantity: 110, received: 0, in_stock: 0 }] };
  const page = { evaluate: async (f, arg) => { if (arg.body) { puts++; if (!ignore) sgq.products[0].quantity += arg.body.stock_lists[0].quantity_changed;   /* 真的 SG 照差額改（2026-12-02 PO-0794 實測：差額 0 → 回成功但數量不變） */ return { ok: true, http: 200, t: '' }; } return { http: 200, g: JSON.parse(JSON.stringify(sgq)) }; } };
  const dref = { get: async () => ({ data: () => doc }) };
  const db = { collection: () => ({ doc: () => dref }), runTransaction: async (f) => f({ get: dref.get, update: (r, u) => { doc = Object.assign({}, doc, u); } }) };
  const names = ['qtyAlerts', 'qtyDiffs', 'applyQty', 'sgQtyBody', 'sgQtyCheck', 'sgRead', 'sgSetQty', 'fixQty'];
  const run = new Function('db', 'sgReady', 'sgPoAlive', 'latestFor', 'printPoSheet', `const COL_PO='x', SG_API='', VERSION='t', now=()=>'t', isLive=(p)=>p.status!=='void'&&!p.sgGone;${grab(src, /const num = .*;/)}\n${grab(src, /const stripNo = .*;/)}\n${names.map((x) => fn(src, x)).join('\n')}\nreturn fixQty;`)(
    db, async () => page, async () => ({ verdict: gone ? 'mismatch' : 'ok' }), async () => ({ '20261029-4': { qty: { AA00244: eip }, mat: { YY1: 9 } } }), async () => { printed++; if (printFail) throw new Error('印表機'); });
  let err = '', res = null; try { res = await run(null, { po: 'PO-0794', by: 'Jay' }, async () => {}); } catch (e) { err = e.message; }
  return { doc, puts, printed, err, res, sgq };
}
(async () => {
  let r = await flow();
  ok(!r.err && r.sgq.products[0].quantity === 135 && r.doc.lines[0].qty === 135 && r.doc.qtyDiff === null && r.printed === 1, 'fixQty：SG、卡片都變 135，解鎖並重印', r.err);
  ok(r.doc.qtyLog && r.doc.qtyLog[0].by === 'Jay' && /110 → 135/.test(r.doc.qtyLog[0].what), 'fixQty：記錄誰改的、改什麼');
  ok(W && W.qtyDiffs(r.doc, null) === null, 'fixQty 之後不會再被舊紅條鎖住');
  r = await flow({ ignore: true }); ok(/讀回/.test(r.err) && r.doc.lines[0].qty === 110 && r.doc.qtyDiff && !r.printed, 'SG 沒真的改 → 卡片不更新、維持鎖住、不印', r.err);
  r = await flow({ gone: true }); ok(r.err && r.puts === 0 && r.doc.qtyDiff, 'SG 是別張單 → 完全不送');
  r = await flow({ printFail: true }); ok(!r.err && r.doc.lines[0].qty === 135 && r.res && r.res.errors.length === 1, '列印失敗 → 數量照樣改好，另外回報');
  r = await flow({ eip: 110 }); ok(!r.err && r.puts === 0 && r.doc.qtyDiff === null, '最新數量其實沒變 → 不送 SG、解鎖', r.err);
  console.log(fail ? `\n❌ ${fail}/${n} 項失敗` : `\n✅ 全部通過 ${n}`); process.exit(fail ? 1 : 0);
})();
