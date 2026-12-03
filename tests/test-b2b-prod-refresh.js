// 規格 22（Jay 2026-12-03）：生產單列印後有異動（生產單大表「異動日期」≥「列印日期」）→ 搜尋新訂單時到 EIP 重抓，
// 跟卡片比對數量／料號／客製說明／用料，有差異就亮紅條、更新卡片、重印生產單；數量不同照規格 20 鎖卡。每次異動只處理一次。
// 起因：同仁問「生產單有更改會重新抓嗎？生產單號都一樣」——之前只在搜尋結果列一行，卡片用料、說明都是舊的。
// 用法：node test-b2b-prod-refresh.js <放 b2b-worker.js 的資料夾>（不啟動工作程式、不連網）
'use strict';
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(path.resolve(process.argv[2]), 'b2b-worker.js'), 'utf8');
let fail = 0, n = 0;
const ok = (c, msg, info) => { n++; console.log((c ? '✅ ' : '❌ ') + msg + (info !== undefined ? '（' + info + '）' : '')); if (!c) fail++; };
const grab = (t, re) => (t.match(re) || [''])[0];
const fn = (t, name) => grab(t, new RegExp(`(async )?function ${name}\\([^)]*\\) ?\\{[\\s\\S]*?\\n\\}`));
const body = (name) => { const i = src.indexOf('async function ' + name + '('); return i < 0 ? '' : src.slice(i, src.indexOf('\n}', i)); };
const pure = ['qtyAlerts', 'qtyDiffs', 'prodRefresh', 'pickRefresh'];
let W = null;
try { W = new Function([grab(src, /const num = .*;/), grab(src, /const stripNo = .*;/), ...pure.map((x) => fn(src, x))].join('\n') + `\nreturn {${pure.join(',')}};`)(); }
catch (e) { ok(false, '工作程式函式載入', e.message); }

const NO = '20261201-3';
const P = (x) => Object.assign({ po: 'PO-0800', status: 'open', prodNos: [NO],
  src: [{ prodNo: '心茶禮盒生產單_代開-' + NO, sku: 'AA00244', qty: 100, custom: true, customDesc: '貼紙A', mat: { YY1: 100, YY2: 200 }, matNote: '' }],
  alerts: [], docs: { prod: [{ no: '心茶禮盒生產單_代開-' + NO, url: 'old' }] } }, x);
const D = (x) => Object.assign({ arriveLast: '', items: [{ type: '客製禮盒', sku: 'AA00244', name: '禮盒', qty: 100, spec: '貼紙A' }],
  mats: [{ note: '', sku: 'YY1', name: '茶包', per: 1, total: 100 }, { note: '', sku: 'YY2', name: '茶點', per: 2, total: 200 }] }, x);

if (W && typeof W.prodRefresh === 'function') {
  const same = W.prodRefresh(P(), NO, D(), '2026-12-03');
  ok(same.alerts.length === 0, '重抓內容一樣 → 不亮紅條', JSON.stringify(same.alerts));

  const q = W.prodRefresh(P(), NO, D({ items: [{ type: '客製禮盒', sku: 'AA00244', name: '禮盒', qty: 120, spec: '貼紙A' }] }), '2026-12-03');
  ok(q.alerts.some((a) => /生產單 20261201-3 列印後有異動：AA00244 數量 100 → 120/.test(a.text)), '數量改了 → 紅條用規格 20 的格式', JSON.stringify(q.alerts));
  ok(q.src[0].qty === 100, '數量不自動改（交給「改成新數量」）');
  const qd = W.qtyDiffs(Object.assign(P(), { src: q.src, alerts: q.alerts }), null);
  ok(qd && qd.items[0].to === 120, '數量不符 → 規格 20 鎖卡');

  const s = W.prodRefresh(P(), NO, D({ items: [{ type: '客製禮盒', sku: 'AA00244', name: '禮盒', qty: 100, spec: '貼紙B＋緞帶' }] }), '2026-12-03');
  ok(s.alerts.some((a) => /客製說明/.test(a.text) && /貼紙A/.test(a.text) && /貼紙B＋緞帶/.test(a.text)), '客製說明改了 → 紅條寫新舊', JSON.stringify(s.alerts));
  ok(s.src[0].customDesc === '貼紙B＋緞帶', '客製說明 → 卡片更新成新的');

  const m = W.prodRefresh(P(), NO, D({ mats: [{ note: '客製改料', sku: 'YY3', name: '新茶包', per: 1, total: 100 }, { note: '', sku: 'YY2', name: '茶點', per: 2, total: 200 }] }), '2026-12-03');
  const mt = m.alerts.map((a) => a.text).join('\n');
  ok(/用料/.test(mt) && /YY1/.test(mt) && /YY3/.test(mt), '用料換了 → 紅條列出換掉／新增的料號', mt);
  ok(m.src[0].mat.YY3 === 100 && m.src[0].mat.YY1 === undefined, '用料 → 卡片改用新生產單');
  ok(/客製改料/.test(m.src[0].matNote), '客製料件說明 → 卡片更新');
  // 2026-12-03 試跑：客製料件紅條把整串說明（含品名）都列進去，最長 478 字 → 只列說明有變的料號
  const longName = '《可單出貨小商品》七見櫻堂聯名_阿薩姆果醬曲奇_透明款_米色_紅色果醬_單入裝(含單入軟包)';
  const pn = P({ src: [Object.assign({}, P().src[0], { matNote: `刪除料件：YY1 ${longName}；手動新增：YY2 ${longName}` })] });
  const dn = D({ mats: [{ note: '刪除料件', sku: 'YY1', name: longName, per: 0, total: 0 }, { note: '手動新增', sku: 'YY2', name: longName, per: 2, total: 200 },
    { note: '手動增加，新增料件 0>1', sku: 'YY9', name: longName, per: 1, total: 100 }] });
  const na = W.prodRefresh(pn, NO, dn, '2026-12-03').alerts.map((a) => a.text).filter((t) => /客製料件/.test(t));
  ok(na.length === 1 && /YY9/.test(na[0]) && !/YY1|YY2/.test(na[0]), '客製料件紅條只列說明有變的料號', na.join(' / '));
  ok(na.every((t) => t.length <= 120 && !t.includes('阿薩姆')), '客製料件紅條不含品名、120 字內', na.map((t) => t.length).join(','));
  const same2 = W.prodRefresh(pn, NO, D({ mats: dn.mats.slice(0, 2) }), '2026-12-03').alerts.filter((a) => /客製料件/.test(a.text));
  ok(same2.length === 0, '說明一樣（只是品名或順序不同）→ 不亮客製料件紅條');

  const g = W.prodRefresh(P(), NO, D({ items: [{ type: '客製禮盒', sku: 'AA00999', name: '別的', qty: 100, spec: '' }, { type: '標準禮盒', sku: 'AA00888', name: '另一個', qty: 5, spec: '' }] }), '2026-12-03');
  ok(g.alerts.some((a) => /找不到 AA00244/.test(a.text)), '生產單裡沒有卡片的料號 → 紅條');
  const one = W.prodRefresh(P(), NO, D({ items: [{ type: '客製禮盒', sku: 'AA00244', name: '禮盒', qty: 100, spec: '貼紙A' }, { type: '標準禮盒', sku: 'AA00888', name: '加開', qty: 5, spec: '' }] }), '2026-12-03');
  ok(one.alerts.some((a) => /AA00888/.test(a.text)), '生產單多了一個料號 → 紅條');

  const empty = W.prodRefresh(P({ src: [{ prodNo: NO, sku: 'AA00244', qty: 100 }] }), NO, D(), '2026-12-03');
  ok(empty.alerts.length === 0 && empty.src[0].mat.YY1 === 100, '卡片原本沒有用料（缺生產單建的）→ 補上，不算異動');

  const other = W.prodRefresh(P({ src: [...P().src, { prodNo: '20261201-4', sku: 'AA00111', qty: 9 }] }), NO, D(), '2026-12-03');
  ok(other.src[1].qty === 9 && !other.src[1].mat, '同一張採購單的其他生產單不動');
} else ok(false, '有 prodRefresh 純函式');

if (W && typeof W.pickRefresh === 'function') {
  const rows = [{ no: NO, changed: '2026-12-03', printed: '2026-12-01' }, { no: 'X1', changed: '2026-11-01', printed: '2026-11-05' },
    { no: 'X2', changed: '2026-12-02', printed: '2026-12-01' }, { no: 'X3', changed: '2026-12-02', printed: '2026-12-01' }, { no: 'X4', changed: '2026-12-02', printed: '2026-12-01' },
    { no: 'X5', changed: '2026-12-02', printed: '2026-12-01' }];
  const docs = [P(), P({ po: 'PO-1', prodNos: ['X2'], status: 'done' }), P({ po: 'PO-2', prodNos: ['X3'], prodRev: { X3: '2026-12-02' } }),
    P({ po: 'PO-3', prodNos: ['X4'], status: 'void' }), P({ po: 'PO-4', prodNos: ['X5'], prodRev: { X5: '2026-11-20' } })];
  const known = { [NO]: 'PO-0800', X1: 'PO-0800', X2: 'PO-1', X3: 'PO-2', X5: 'PO-4' };
  const r = W.pickRefresh(rows, docs, known, (p) => p.status !== 'void');
  const nos = r.todo.map((x) => x.no);
  ok(nos.includes(NO), '列印後有異動 → 要重抓');
  ok(!nos.includes('X1'), '異動在列印之前 → 不重抓');
  ok(!nos.includes('X2') && r.skip.some((x) => x.no === 'X2'), '已回報完成 → 不重抓（列出原因）');
  ok(!nos.includes('X3'), '同一次異動已經處理過 → 不重抓');
  ok(!nos.includes('X4'), '系統沒有這張（作廢）→ 不重抓');
  ok(nos.includes('X5'), '心茶又異動（日期比上次處理的新）→ 再重抓');
  const r2 = W.pickRefresh([{ no: NO, changed: '2026-12-03', printed: '2026-12-01' }], [P({ missing: ['prod'] })], known, () => true);
  ok(!r2.todo.length && r2.skip.length === 1, '還缺生產單 → 不重抓（補單據時會抓最新的）');
} else ok(false, '有 pickRefresh 純函式');

const sn = body('scanNew');
ok(/pickRefresh\(/.test(sn) && /prodRefresh\(/.test(sn), '搜尋新訂單會呼叫重抓');
ok(/prodRev/.test(sn), '處理過的異動記在卡片 prodRev');
ok(sn.indexOf('prodRefresh(') > 0 && sn.indexOf('prodRefresh(') < sn.indexOf('checkQty('), '重抓在 checkQty 之前（數量不符才會同一次就鎖卡）');
ok(/prodPdf\(/.test(sn) && /printPdf\(/.test(sn), '有異動 → 重印生產單');

console.log(`\n${n - fail}/${n} 通過`);
process.exit(fail ? 1 : 0);
