// 產能燈號：工作程式 b2c-load.js（假 SG、假 Firestore、假總表）。用法：node tests/test-load-worker.js <放 b2c-load.js 的資料夾>
// 暫存資料夾只有幾個空檔，留在系統暫存區不刪。
'use strict';
const fs = require('fs'), os = require('os'), path = require('path');
const { noUndefined } = require('./firestore-strict.js');
const make = require(path.join(path.resolve(process.argv[2]), 'b2c-load.js'));
let n = 0, bad = 0;
const eq = (name, a, b) => { n++; a = JSON.stringify(a); b = JSON.stringify(b); if (a !== b) bad++; console.log(`${a === b ? '✅' : '❌'} ${name}${a === b ? '' : `\n   得到 ${a}\n   應為 ${b}`}`); };
const H = (d, sku, q, action) => ({ historyDate: d + ' 10:00:00', item_isku: sku, action: action || '已接收', quantity_changed: q });
const day = (k) => new Date(Date.now() + 8 * 3600e3 - k * 864e5).toISOString().slice(0, 10);
const L = (isku, quantity, received) => ({ isku, quantity, received, in_stock: 0 });

const s = make.summarize([{ po: 1, date: '2026-12-28', status: 1, products: [L('aa1 ', 10, 4), L('AA2', 5, 5)], history: [H('2026-12-28', 'AA1', 6), H('2026-12-28', 'AA1', -2), H('2026-12-28', 'AA1', 9, '已入庫'), H('2026-01-01', 'AA1', 3)] },
  { po: 2, date: '2026-12-24', status: 0, products: [L('AA3', 7, 6)], history: [H('2026-12-28', 'AA3', 6)] }], '2026-12-01');
eq('只列還沒收滿的品項，SKU 去空白；結案的不列', s.pos, [{ po: 1, date: '2026-12-28', items: [{ sku: 'AA1', qty: 10, rec: 4 }] }]);
eq('每天增加／完成：扣回要減、入庫不算、太舊不算', s.days, { '2026-12-28': { add: 15, done: 10 }, '2026-12-24': { add: 7, done: 0 } });

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'load-'));
for (const [d, f] of [['心茶1227', '廠商訂單確認_20261227_090000.xlsx'], ['心茶1228', '廠商訂單確認_20261228_122752.xlsx'], ['心茶1228', '廠商訂單確認_20261228_124701.xlsx'], ['心茶1228', '~$廠商訂單確認_20261228_190000.xlsx'], ['其他', '廠商訂單確認_20261229_124701.xlsx']]) { fs.mkdirSync(path.join(root, d), { recursive: true }); fs.writeFileSync(path.join(root, d, f), ''); }
eq('挑最新的總表，跳過 Excel 暫存檔和別的資料夾', make.latestMaster(root).key, '20261228124701');

{ const r2 = fs.mkdtempSync(path.join(os.tmpdir(), 'load-')), ar = path.join(r2, '心茶每日總表、採購單存檔', '每日下載總表'); fs.mkdirSync(ar, { recursive: true });
  fs.writeFileSync(path.join(ar, '廠商訂單確認_20261228_122752 中午.xlsx'), ''); fs.writeFileSync(path.join(ar, '廠商訂單確認_20261228_124701 中午補抓.xlsx'), '');
  eq('當日資料夾被整理掉：改讀每日下載總表存檔（檔名有時段）', (make.latestMaster(r2) || {}).key, '20261228124701'); }

(async () => {
  let POS, urls = [], login = true, url = 'https://sitegiant.store/orders', reloads = 0, gotos = 0, masterReads = 0, saved = {}, masterFail = false;
  const reset = () => { urls = []; };
  POS = [{ id: 1, po_id: 845, status: 1, vendor_reference: day(0) + '_中午心茶B2C增製作禮盒', products: [Object.assign(L('AA1', 10, 4), { name: 'SG 舊名' }), Object.assign(L('aa2 ', 0, 0), { name: 'SG 品名' })], history: [H(day(0), 'AA1', 4)] },
    { id: 2, po_id: 838, status: 0, vendor_reference: day(3) + '心茶B2C增製作禮盒', products: [L('AA1', 3, 3)], history: [H(day(2), 'AA1', 3)] },
    { id: 3, po_id: 844, status: 1, vendor_reference: day(0) + '心茶B2B禮盒', products: [L('AA9', 99, 0)], history: [] },
    { id: 5, po_id: 841, status: 1, vendor_reference: '心茶b2c 1224 百悅到貨', date_purchased: day(1) + ' 00:00:00', products: [L('AA7', 247, 0)], history: [] },
    { id: 4, po_id: 100, status: 0, vendor_reference: day(90) + '心茶B2C增製作禮盒', products: [L('AA8', 9, 9)], history: [] }];
  const page = { url: () => url, reload: async () => { reloads++; login = true; }, goto: async () => { gotos++; },
    evaluate: async (fn, a) => { if (!login) return { login: false }; urls.push(...a.urls);
      return { login: true, out: a.urls.map((u) => { const m = u.match(/purchase_order\/(\d+)\/edit/); return m ? POS.find((p) => p.id == m[1]) : { data: POS.map(({ products, history, ...p }) => p) }; }) }; } };
  const db = { collection: (c) => c === 'xintea_giftbox_snaps' ? { orderBy: () => ({ limit: () => ({ get: async () => ({ docs: [{ data: () => ({ shipTo: day(-6), uploadedAt: 'T' }) }] }) }) }) }
    : { doc: () => ({ set: (d, o) => { noUndefined(d, 'Set()'); saved = o && o.merge ? Object.assign({}, saved, d) : d; return Promise.resolve(); } }) } };
  let has = page, busy = false, acct = null;
  const M = make({ db, COL_JOB: 'x', storeId: 1, root, wait: 0, pageFor: async () => page, findPage: (x) => (/account/.test(x) ? acct : has), isBusy: () => busy, runIdle: async (f) => f(),
    readMaster: async () => { masterReads++; if (masterFail) throw new Error('鎖住'); return { orders: [{ sku: 'AA1', qty: 6 }], names: { AA1: '總表品名' } }; } });
  await M.scan(true);
  eq('寫出剩餘、每日、訂單、截止日', [saved.pos, saved.days[day(0)], saved.orders.length, saved.shipTo === day(-6), saved.error], [[{ po: 845, date: day(0), items: [{ sku: 'AA1', qty: 10, rec: 4 }] }], { add: 10, done: 4 }, 1, true, '']);
  eq('品名：總表優先，總表沒有的用 SG 的；結案的不列', saved.names, [{ sku: 'AA1', name: '總表品名' }, { sku: 'AA2', name: 'SG 品名' }]);
  eq('不讀 B2B、外廠到貨單、太舊的結案單', urls.filter((u) => /edit/.test(u)), ['purchase_order/1/edit', 'purchase_order/2/edit']);
  reset(); await M.scan(true);
  eq('第二次：結案單、同一份總表不重讀', [urls.filter((u) => /edit/.test(u)), masterReads], [['purchase_order/1/edit'], 1]);
  fs.writeFileSync(path.join(root, '心茶1228', '廠商訂單確認_20261228_150000.xlsx'), ''); masterFail = true; await M.scan(true);
  eq('新總表讀失敗：沿用上一份並記錯誤', [saved.orders.length, saved.masterError], [1, '鎖住']); masterFail = false;
  const at = saved.at; login = false; await new Promise((r) => setTimeout(r, 5)); await M.scan(false);
  eq('有工作在跑又沒登入：不重新整理、不改更新時間、留錯誤', [reloads, saved.at === at, saved.error], [0, true, 'SG 沒有登入']);
  await M.scan(true); eq('閒著時沒登入：重新整理一次就接上', [reloads, saved.error], [1, '']);
  login = false; url = 'https://account.sitegiant.com/login'; await M.scan(true); eq('在登入頁：不重新整理，讓人輸入', [reloads, saved.error], [1, 'SG 沒有登入']); login = true;
  has = null; await M.scan(false); eq('有工作在跑、SG 分頁沒開：不開新分頁', [gotos, saved.error], [0, 'SG 分頁還沒開']);
  await M.scan(true); eq('閒著：開 SG 分頁', [gotos, saved.error], [1, '']);
  has = null; acct = page; await M.scan(true); eq('停在 SG 登入頁：不再開新分頁', [gotos, saved.error], [1, 'SG 沒有登入']);
  const src = fs.readFileSync(path.join(path.resolve(process.argv[2]), 'b2c-load.js'), 'utf8');
  eq('程式裡沒有寫入 SG 的方法', /method:\s*'(POST|PUT|DELETE)'/.test(src), false);
  console.log(bad ? `\n❌ ${bad}/${n} 項沒過` : `\n✅ 全部 ${n} 項通過`); process.exit(bad ? 1 : 0);
})();
