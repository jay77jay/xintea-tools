// 心茶改單處理（規格第 40 節）回歸測試，全部假資料
// 用法：node test-change.js <放 xintea_change.py 和 B2B/b2c-change.js 的資料夾>；要有 python＋openpyxl
'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), { spawnSync } = require('child_process');
const DIR = path.resolve(process.argv[2]), PY = process.env.PY || 'python';
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'xtchg-')), DL = path.join(TMP, 'dl');
fs.mkdirSync(path.join(DL, '無庫存'), { recursive: true }); fs.mkdirSync(path.join(DL, '心茶0104'), { recursive: true });
const env = Object.assign({}, process.env, { XT_DOWNLOADS: DL, XT_NOSTOCK_DIR: '無庫存', PYTHONIOENCODING: 'utf-8' });
const change = require(path.join(DIR, 'B2B', 'b2c-change.js')), { decide } = change;
let fail = 0; const ok = (c, m, d) => { console.log((c ? '✅ ' : '❌ ') + m + (c || !d ? '' : '\n   ' + d)); if (!c) fail++; };

const py = (code, arg) => { const r = spawnSync(PY, ['-c', code, JSON.stringify(arg)], { env, encoding: 'utf8' }); if (r.status) throw new Error(r.stderr); return r.stdout; };
const write = (files) => py(`import openpyxl,json,sys
for f,rows in json.loads(sys.argv[1]).items():
    wb=openpyxl.Workbook(); ws=wb.active; ws.title='Worksheet'
    for r in rows: ws.append(r)
    wb.save(f)`, files);
const read = (f) => JSON.parse(py(`import openpyxl,json,sys
print(json.dumps([[None if c is None else str(c) for c in r] for r in openpyxl.load_workbook(json.loads(sys.argv[1])).worksheets[0].iter_rows(values_only=True)]))`, f));
const MH = ['廠商訂單確認', '訂單狀態', '訂單key值', '拋轉時間', '最早可出廠日', '電商平台訂單單號', '生產廠商', '物流方式', '收件人', '收件人電話', '收件人地址', '數量', '料號', 'EIP品名'];
const LH = ['單號', '訂單日期', '收件人', '收件人電話', '收件人地址', '商品編號', '商品名稱', '數量', '心茶訂單key值', '最早可出廠日', '生產廠商', '訂單狀態'];
const SH = ['訂單日期', '配送方式', '收件人姓氏', '收件人電話', '收件地址一', '商品SKU', '商品數量', '商城訂單編號'];
const D = '2027-01-04', A = '測試路1號';
const m = (no, k, sku, q, st = '新增', o = {}) => [o.vc || '待確認', st, `#${no}-${k}`, o.at || '2026-12-28 10:00', o.date || D, '#' + no, '俬儲', '黑貓宅配', '測試', '0900000000', o.addr || A, q, sku, sku + '品名'];
const l = (no, k, sku, q, o = {}) => ['#' + no, D, '測試', '0900000000', o.addr || A, sku, sku + '品名', q, `#${no}-${k}`, o.date || D, '俬儲', '異動'];
const g = (no, sku, q, o = {}) => [o.date || D, '黑貓宅配', '測試', '900000000', o.addr || A, sku, q, '#' + no];
const NS = path.join(DL, '無庫存', '無庫存訂單 心茶0104-2單.xlsx'), M = path.join(TMP, 'master.xlsx'), L = path.join(TMP, 'logi.xlsx');
const sgo = (id, no, items, o = {}) => ({ id, order_no: String(9000 + id), marketplace_order_id: '#' + no, order_date: (o.date || D) + ' 00:00:00', fulfillment_status: o.sent ? 'fulfilled' : 'unfulfilled', status: { name: o.status || 'Pending Process' },
  products: Object.entries(items).map(([sku, quantity]) => ({ sku, quantity })) });

function world(sgList, shipped = []) {
  const store = {};
  const db = { collection: () => ({ doc: (id) => ({ get: async () => ({ exists: !!store[id], data: () => store[id] && JSON.parse(JSON.stringify(store[id])) }),
    set: async (o) => { const bad = (x) => x === undefined || (x && typeof x === 'object' && Object.values(x).some(bad)); if (bad(o)) throw new Error('undefined 不能寫進 Firestore'); store[id] = Object.assign({}, store[id], JSON.parse(JSON.stringify(o))); } }) }) };
  const asked = [];
  const page = { evaluate: async (fn, arg) => {
    global.localStorage = { getItem: () => JSON.stringify({ a: { access_store_id: 9108, access_token: 't' } }) };
    const rf = global.fetch; global.fetch = async (u) => { const no = decodeURIComponent(u.match(/marketplace_order_id\]=(.*)$/)[1]); asked.push(no);
      if (sgList === 'down') return { ok: false, status: 500 };
      return { ok: true, json: async () => ({ response: { data: sgList.filter((x) => x.marketplace_order_id === no) } }) }; };
    try { return await fn(arg); } finally { global.fetch = rf; } } };
  const runPy = async (a) => { const r = spawnSync(PY, a, { env, encoding: 'utf8' }); const x = r.stdout.split('\n').find((s) => s.startsWith('RESULT_JSON: ')); return { stdout: r.stdout, stderr: r.stderr, result: x && r.status === 0 ? JSON.parse(x.slice(13)) : null }; };
  const C = change({ db, COL_JOB: 'j', runPy, script: path.join(DIR, 'xintea_change.py'), storeId: 9108, isShipped: async (n) => shipped.includes(n) });
  return { C, store, page, asked };
}
let stamp = 0;
async function go({ master, logi, ns = [], sg = [], shipped, dryRun, W }) {
  for (const f of fs.readdirSync(path.join(DL, '無庫存'))) if (f.endsWith('.xlsx')) fs.unlinkSync(path.join(DL, '無庫存', f));
  write(Object.assign({ [M]: [MH, ...master], [L]: [LH, ...logi] }, ns.length ? { [NS]: [SH, ...ns] } : {}));
  const w = W || world(sg, shipped), lg = { full: L, fileRows: logi.length, rows: logi }, logs = [];
  const r = await w.C.handle({ page: w.page, master: M, logi: lg, today: '2026-12-31', stamp: 's' + (++stamp), dryRun, log: async (x) => logs.push(x) });
  const nsf = fs.readdirSync(path.join(DL, '無庫存')).find((f) => f.endsWith('.xlsx'));
  return { r, w, lg, logs, nsName: nsf, ns: nsf ? read(path.join(DL, '無庫存', nsf)).slice(1).map((x) => x[7].slice(1) + ':' + x[5] + '×' + x[6]) : [], logi: read(L).slice(1).map((x) => x[0].slice(1) + ':' + x[5] + '×' + x[7]), N: (w.store._changes || {}).notices || [] };
}

(async () => {
  let x = await go({ master: [m('1', 1, 'AA1', 10, '訂單刪除'), m('1', 2, 'AA2', 1, '新增', { vc: '已確認' }), m('1', 3, 'AA1', 8, '異動')], logi: [l('1', 3, 'AA1', 8)], ns: [g('1', 'AA1', 10), g('1', 'AA2', 1), g('7', 'AA9', 2)] });
  ok(x.ns.join() === '7:AA9×2' && x.nsName.endsWith('-1單.xlsx'), '沒進 SG、改數量：舊單整張從無庫存拿掉，別張留著，檔名單數跟著改', JSON.stringify([x.ns, x.nsName]));
  ok(x.logi.join() === '1:AA1×8,1:AA2×1' && x.lg.fileRows === 2, '心茶只重開改到的那列：用總表補齊整張', x.logi.join());
  ok(!x.N.length && !Object.keys(x.r.renames).length, '沒進 SG：照原單號、不通知 Jay');
  ok(fs.readdirSync(path.join(DL, '無庫存', '_改單前備份')).length === 1 && fs.existsSync(path.join(TMP, '_改單前備份')), '改之前都有備份');

  x = await go({ master: [m('1', 1, 'AA1', 10, '訂單刪除')], logi: [], ns: [g('1', 'AA1', 10)] });
  ok(!x.nsName && x.r.orders[0].case === 'x-removed', '沒進 SG、整張取消：拿掉；整份空了就搬走，不留空檔');
  x = await go({ master: [m('1', 1, 'AA1', 10, '訂單刪除'), m('1', 2, 'AA1', 10, '異動', { date: '2027-01-18' })], logi: [], ns: [g('1', 'AA1', 10)] });
  ok(!x.nsName, '沒進 SG、出廠日改到以後：舊單先拿掉，不會被重傳');
  x = await go({ master: [m('1', 1, 'AA1', 10, '訂單刪除'), m('1', 2, 'AA1', 10, '異動')], logi: [l('1', 2, 'AA1', 10), l('2', 1, 'AA3', 1)], ns: [g('1', 'AA1', 10)] });
  ok(x.ns.join() === '1:AA1×10' && x.logi.join() === '2:AA3×1', '沒進 SG、內容沒變：舊檔不動，這次只確認', JSON.stringify([x.ns, x.logi]));
  x = await go({ master: [m('1', 1, 'AA1', 10, '訂單刪除'), m('1', 2, 'AA1', 8, '異動', { vc: '已確認' })], logi: [], ns: [g('1', 'AA1', 10)] });
  ok(x.ns.length === 1 && x.N[0].kind === 'look', '新版已被按成已確認、系統抓不到：不亂刪，請人看');

  const sg1 = [sgo(1, '1', { AA1: 10 })], M1 = [m('1', 1, 'AA1', 10, '訂單刪除'), m('1', 2, 'AA1', 8, '異動')];
  x = await go({ master: M1, logi: [l('1', 2, 'AA1', 8)], sg: sg1 });
  ok(x.r.renames['1'] === '1-R1' && x.logi.length === 1 && x.N.length === 1 && x.N[0].kind === 'delete' && /AA1×10 → AA1×8/.test(x.N[0].why), '已進 SG、改數量：新版 -R1 上傳，通知刪原訂單', JSON.stringify([x.r, x.N]));
  const W = x.w;
  sg1.push(sgo(2, '1-R1', { AA1: 8 }));
  x = await go({ master: M1, logi: [], W });
  ok(!Object.keys(x.r.renames).length && x.N.length === 1 && x.N[0].no === '1', '新版進 SG 後原訂單還沒刪：繼續提醒刪舊的，不再多傳', JSON.stringify(x.N));
  ok((await W.C.recheck(W.page, async () => {})).length === 1, '第 2 段檢查：還沒刪會提醒');
  sg1.shift();
  ok((await W.C.recheck(W.page, async () => {})).length === 0 && !W.store._changes.notices.length, '原訂單刪掉：通知自動消失');
  x = await go({ master: M1, logi: [l('1', 2, 'AA1', 8)], W });
  ok(!Object.keys(x.r.renames).length && !x.logi.length, '原訂單刪了，也找得到 -R1，不會重複上傳', JSON.stringify(x.r));
  x = await go({ master: [...M1.slice(0, 1), m('1', 3, 'AA1', 5, '異動')], logi: [l('1', 3, 'AA1', 5)], W });
  ok(x.r.renames['1'] === '1-R2' && x.N[0].no === '1-R1', '又改一次：-R2，通知刪 -R1', JSON.stringify([x.r.renames, x.N]));

  x = await go({ master: M1, logi: [l('1', 2, 'AA1', 8)], ns: [g('1-R1', 'AA1', 8)], sg: [sgo(1, '1', { AA1: 10 })] });
  ok(x.ns.join() === '1-R1:AA1×8' && !x.logi.length && x.N[0].kind === 'delete', '-R1 因缺貨在無庫存：留著等重傳，繼續提醒刪原訂單');
  x = await go({ master: [m('1', 1, 'AA1', 10, '訂單刪除'), m('1', 2, 'AA1', 10, '異動', { addr: '測試路2號' })], logi: [l('1', 2, 'AA1', 10, { addr: '測試路2號' })], sg: [sgo(1, '1', { AA1: 10 })] });
  ok(x.N[0].kind === 'docs' && !x.logi.length && !Object.keys(x.r.renames).length, '已進 SG、只改地址：原單號繼續，通知換單據');
  await x.w.C.markSeen([x.N[0].id], '同仁'); x = await go({ master: [m('1', 1, 'AA1', 10, '訂單刪除'), m('1', 2, 'AA1', 10, '異動', { addr: '測試路2號' })], logi: [], W: x.w });
  ok(!x.N.length, '按過「處理好了」不會再跳出來');
  x = await go({ master: [m('1', 1, 'AA1', 10, '訂單刪除')], logi: [], sg: [sgo(1, '1', { AA1: 10 })] });
  ok(x.N[0].kind === 'delete' && x.N[0].now === '取消', '已進 SG、取消：通知刪原訂單');
  x = await go({ master: M1, logi: [l('1', 2, 'AA1', 8), l('2', 1, 'AA3', 1)], sg: [sgo(1, '1', { AA1: 10 })], shipped: ['1'] });
  ok(x.N[0].kind === 'shipped' && x.logi.join() === '2:AA3×1', '已出貨：不上傳，請聯絡心茶，其他單照常', JSON.stringify(x.logi));
  x = await go({ master: M1, logi: [l('1', 2, 'AA1', 8)], sg: [sgo(1, '1', { AA1: 10 }, { status: 'Cancelled' })] });
  ok(x.r.renames['1'] === '1-R1' && !x.N.length, 'SG 上只有取消掉的同號單：用 -R1，不用再刪');
  x = await go({ master: M1, logi: [l('1', 2, 'AA1', 8)], ns: [g('1', 'AA1', 10)], dryRun: true });
  ok(x.ns.length === 1 && !x.w.store._changes && x.r.orders[0].case === 'x-renew', '試跑：只看不動');
  let e = null; try { await go({ master: M1, logi: [l('1', 2, 'AA1', 8)], ns: [g('1', 'AA1', 10)], sg: 'down' }); } catch (err) { e = err; }
  ok(e && /500/.test(e.message) && read(NS).length === 2, 'SG 查不到（連線失敗）：停下來，檔案不動，不會當成沒進 SG');
  x = await go({ master: [m('1', 1, 'AA1', 10, '訂單刪除'), m('1', 2, 'AA1', 10, '異動', { vc: '已確認' })], logi: [], sg: [sgo(1, '1', { AA1: 10 }, { date: '2026-12-28' })] });
  ok(x.N.length === 1 && x.N[0].kind === 'look' && /不要刪/.test(x.N[0].why), '新版已確認、SG 還是舊日期：不能叫人刪原訂單');
  x = await go({ master: [m('1', 1, 'AA1', 10, '訂單刪除'), m('1', 2, 'AA1', 10, '異動', { vc: '已確認' })], logi: [], sg: [sgo(1, '1', { AA1: 10 }, { date: '2026-12-28' })], shipped: ['1'] });
  ok(!x.N.length, '上面那種但已經出貨：不用提醒');
  ok(decide({ order: '1A', items: { AA1: 1 }, recv: {}, date: D, files: [], missing: [], inLogi: true }, []).newNo === null, '心茶拆單的 A 不受影響');

  // 換單號、比對用換回
  const S = path.join(TMP, 'sg.xlsx'), S2 = path.join(TMP, 'sg2.xlsx'); write({ [S]: [SH, g('1', 'AA1', 8), g('1A', 'AA1', 1), g('2', 'AA3', 1)] });
  await W.C.renameSG(S, { 1: '1-R1' }); ok(read(S).slice(1).map((r) => r[7]).join() === '#1-R1,#1A,#2', 'SG出 只換那一張的單號');
  const st = await W.C.stripResult(S, S2); ok(st.map['1-R1'] === '1' && read(S2)[1][7] === '#1' && read(S)[1][7] === '#1-R1', '比對用換回原單號，SG 那份不動');
  await W.C.setBoxes([{ sku: 'AA1', name: 'n', qty: 2, pairs: [], orders: [] }]); ok(W.store._changes.boxes[0].at && 'renamed' in W.store._changes, '禮盒清單寫入，不會洗掉改單紀錄');
  console.log(fail ? `\n❌ ${fail} 項沒過` : '\n全部通過'); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
