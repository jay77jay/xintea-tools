// 接收超過採購 → 入庫前先問人（2026-12-24，起因 PO-821 重複接收）：假 SG，跑真的 b2c-ship.js 的 stockIn
// 用法：node test-over-receive.js <放 b2c-ship.js 的資料夾>（暫存檔留在系統暫存區，不刪）
'use strict';
const fs = require('fs'), path = require('path'), os = require('os');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'b2cover-'));
const file = path.join(TMP, 'b2c-ship.under-test.js');
fs.writeFileSync(file, fs.readFileSync(path.join(path.resolve(process.argv[2]), 'b2c-ship.js'), 'utf8').replace(/const DL = '.*?';/, `const DL = ${JSON.stringify(TMP)};`));
let fail = 0; const ok = (c, m, i) => { console.log((c ? '✅ ' : '❌ ') + m + (i !== undefined ? '（' + i + '）' : '')); if (!c) fail++; };
const d = new Date(), ymd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} 10:00:00`;
const L = (isku, quantity, received, in_stock) => ({ id: isku + '-l', item_id: 1, isku, quantity, received, in_stock, unit_quantity: 1, rack_group_ids: [], cost: '0' });
const H = (item_isku, historyDate, quantity_changed) => ({ item_isku, historyDate, quantity_changed, action: '已接收', user_name: '同仁' });
const mem = path.join(TMP, 'over-receive.json');
let POS, sent, asked, locked;
const reset = () => { fs.writeFileSync(mem, '{}'); sent = []; asked = []; locked = []; POS = [
  { id: 1, po_id: 821, vendor_reference: '心茶B2C 重複', status: 1, date_purchased: ymd, products: [L('AA00360', 2, 4, 0), L('AA00371', 2, 3, 1), L('AA00363', 1, 1, 0)],
    history: [H('AA00360', '2026-12-16 10:50:48', 2), H('AA00360', '2026-12-16 10:50:56', 2), H('AA00371', '2026-12-15 14:31:17', 1), H('AA00371', '2026-12-16 10:50:48', 1), H('AA00371', '2026-12-16 10:50:56', 1)] },
  { id: 2, po_id: 822, vendor_reference: '心茶B2C 正常', status: 1, date_purchased: ymd, products: [L('AA00100', 5, 5, 0)], history: [] }]; };
const page = { evaluate: async (fn, { method, url, body }) => {
  const res = (r) => ({ status: 200, ok: true, json: { response: r }, text: '' });
  if (/^purchase_order\?/.test(url)) return res({ data: POS.map(({ products, history, ...p }) => p) });
  const m = url.match(/^purchase_order\/(\d+)\/edit$/); if (m) { const p = POS.find((x) => x.id === +m[1]); return res(JSON.parse(JSON.stringify({ po_details: { status: p.status }, products: p.products, history: p.history }))); }
  if (method === 'POST' && url === 'stock_adjustment/stock_in') { const p = POS.find((x) => x.id === body.dataSource.id);
    body.products.forEach((x) => { p.products.find((y) => y.isku === x.isku).in_stock += x.quantity_changed; sent.push(`${p.po_id}:${x.isku}+${x.quantity_changed}/${x.units[0].quantity_changed}`); });
    return res({ status: true, errors: {}, stock_adjustment_data: { sa_id: 1 } }); }
  throw new Error('假 SG 不認得 ' + url);
} };
let answer;
const W = { db: {}, COL_JOB: 'j', sgUpdate: async (pg, id) => { locked.push(POS.find((p) => p.id === id).po_id); return { locked: true }; }, ask: async (r, l, q) => { asked.push(q); return { value: answer, by: 'Jay' }; } };
const T = require(file)(W)._test; const log = async () => {}; const ref = {};
const CAP = '只入採購數量', PASS = '通過，照接收數入庫', HOLD = '不通過，這張先不入庫';
const at = (po, sku) => POS.find((p) => p.po_id === po).products.find((x) => x.isku === sku).in_stock;
(async () => {
  let w = T.overReceiveWhy(L('A', 2, 4, 0), [H('A', '2026-12-16 10:50:48', 2), H('A', '2026-12-16 11:20:48', 2)]);
  ok(w.likelyDup && /30 分鐘/.test(w.why), '手機、電腦隔 30 分鐘各收一次 → 疑似重複', w.why);
  w = T.overReceiveWhy(L('A', 2, 4, 0), [H('A', '2026-12-16 10:00:00', 2), H('A', '2026-12-16 16:00:00', 2)]); ok(!w.likelyDup, '隔 6 小時 → 不當成重複', w.why);
  w = T.overReceiveWhy(L('A', 2, 5, 0), [H('A', '2026-12-16 10:00:00', 5)]); ok(!w.likelyDup && /打錯/.test(w.why), '一次收太多', w.why);
  w = T.overReceiveWhy(L('A', 2, 5, 0), undefined); ok(/查不到/.test(w.why), '沒有歷史也不會壞', w.why);

  reset(); answer = CAP; const r = await T.stockIn(page, log, false, ref);
  ok(asked.length === 1 && asked[0].gate === 'overReceive' && asked[0].options.length === 3, '只問一次（整張一起問），有三個選項');
  console.log('----\n' + asked[0].msg + '\n----');
  ok(at(821, 'AA00360') === 2 && at(821, 'AA00371') === 2 && at(821, 'AA00363') === 1, '只入採購數量：360→2、371→2（原已入 1）、363 照常', sent.join(' '));
  ok(at(822, 'AA00100') === 5 && locked.join() === '822', '正常的單照常入庫結案、超收的單不結案', locked.join());
  ok(r.overs.length === 1 && r.overs[0].by === 'Jay' && r.overs[0].decision === CAP, '結果有記誰決定什麼');
  asked = []; sent = []; await T.stockIn(page, log, false, ref); ok(!asked.length && !sent.length, '重跑：同一題不再問、不會多入');
  POS[0].products[0].received = 5; await T.stockIn(page, log, false, ref); ok(asked.length === 1 && /AA00360/.test(asked[0].msg) && !/AA00371/.test(asked[0].msg), '接收數又變了 → 只問變的那款');

  reset(); answer = PASS; await T.stockIn(page, log, false, ref); ok(at(821, 'AA00360') === 4 && at(821, 'AA00371') === 3, '通過：照接收數入庫');
  reset(); answer = HOLD; await T.stockIn(page, log, false, ref); ok(at(821, 'AA00360') === 0 && at(821, 'AA00363') === 0 && at(822, 'AA00100') === 5, '不通過：這張不入，其他單照常');
  asked = []; await T.stockIn(page, log, false, ref); ok(asked.length === 1, '不通過的下次會再問');
  reset(); await T.stockIn(page, log, true, ref); ok(!asked.length && !sent.length, '試跑：不問、不入庫');
  reset(); await T.stockIn(page, log, false); ok(at(821, 'AA00360') === 0, '沒辦法問人 → 不會偷偷入庫');
  reset(); POS[0].products = [L('AA00360', 2, 4, 4)]; await T.stockIn(page, log, false, ref); ok(!asked.length && at(821, 'AA00360') === 4, '早就入完庫的舊單不問');
  console.log(fail ? `\n❌ ${fail} 項失敗` : '\n✅ 全部通過'); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
