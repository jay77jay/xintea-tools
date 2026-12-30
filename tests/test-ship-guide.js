// 2026-12-30：「下一步」導引。假資料，不連網。用法：node tests/test-ship-guide.js
'use strict';
const fs = require('fs'), path = require('path');
const html = fs.readFileSync(path.join(__dirname, '..', 'xintea-ship.html'), 'utf8');
const a = html.indexOf('function guideView('), z = html.indexOf('/* ---- end guideView');
const { guideView, stage2Warn } = new Function(html.slice(a, z) + '\nreturn { guideView, stage2Warn };')();
let bad = 0; const check = (n, ok, i) => { if (!ok) bad++; console.log(`${ok ? '✅' : '❌'} ${n}${ok ? '' : '（' + JSON.stringify(i) + '）'}`); };
const at = (d, h) => `2026-${d}T${h}:00.000Z`;
const start = (id, mmdd, ship, t, x = {}) => ({ id, type: 'b2cStart', status: 'done', mmdd, createdAt: t, result: { mmdd, shipDate: ship }, ...x });
const ship = (id, mmdd, sd, t, orders, x = {}) => ({ id, type: 'b2cShip', status: 'done', mmdd, createdAt: t, result: { mmdd, shipDate: sd, uploads: [], printPlan: [{}], shipment: { ok: true, orderListCount: orders.length, match: { checked: orders.length, checkedOrders: orders } } }, ...x });
const kid = (type, parent, t, status = 'done') => ({ id: type + parent, type, parent, status, createdAt: t });
const O = (n, k = 0) => Array.from({ length: n }, (_, i) => 'A' + (i + k));
const D30 = '2026-12-30', D31 = '2026-12-31', J4 = '2027-01-04', now30 = Date.parse(at('12-30', '10:00')), now31 = Date.parse(at('12-31', '01:00'));

// 今天的真實狀況：1230 出完；0104 第 2 段跑完 36 單、可出貨清單 42
const s0104 = ship('p4', '0104', J4, at('12-30', '09:17'), O(36)); s0104.result.shipment.orderListCount = 42;
const today = [start('s30', '1230', D30, at('12-30', '01:00')), ship('p30', '1230', D30, at('12-30', '03:00'), O(20, 100)), kid('b2cPrint', 'p30', at('12-30', '03:10')), kid('b2cConfirm', 'p30', at('12-30', '03:30')),
  start('s4', '0104', J4, at('12-30', '04:00')), s0104];
let g = guideView(today, now30, D30);
check('今天：現在做 1/4 送印', g.now.key === 'print' && g.now.mmdd === '0104' && /36 單/.test(g.now.act) && !g.then.length, g);
check('今天：說有 6 單沒出、放哪個資料夾', g.now.tips.some((t) => /6 單/.test(t.text) && /心茶0104/.test(t.text)), g.now);
// 明天早上
g = guideView(today, now31, D31);
check('明天早上：先跑 12/31，再做 1/4', g.now.key === 'start' && /12\/31/.test(g.now.act) && g.then[0].mmdd === '0104', g);
check('明天早上：提醒 1/4 佔著庫存', g.now.tips.some((t) => t.warn && /01\/04/.test(t.text)), g.now);
const t2 = [...today, start('s31', '1231', D31, at('12-31', '01:30'))];
g = guideView(t2, now31 + 3.6e6, D31);
check('12/31 第 1 段跑完 → 第 2 段，1/4 排後面', g.now.key === 'ship' && g.now.jobId === 's31' && g.then[0].mmdd === '0104', g);
const t3 = [...t2, ship('p31', '1231', D31, at('12-31', '03:00'), O(9, 200))];
check('12/31 第 2 段跑完 → 送印', guideView(t3, now31, D31).now.jobId === 'p31');
const t4 = [...t3, kid('b2cPrint', 'p31', at('12-31', '03:10'))];
check('印完 → 確認出貨', guideView(t4, now31, D31).now.key === 'confirm');
const t5 = [...t4, kid('b2cConfirm', 'p31', at('12-31', '03:30'))];
g = guideView(t5, now31, D31); check('12/31 確認後 → 回來做 1/4', g.now.mmdd === '0104' && g.now.key === 'print', g);
// 補單據
g = guideView([...t5, kid('b2cPrint', 'p4', at('12-31', '05:00')), kid('b2cConfirm', 'p4', at('12-31', '05:10'))], now31, D31);
check('1/4 先確認 36 單 → 剩 6 單等單據', g.now.key === 'docs' && g.now.jobId === 's4' && /6 單/.test(g.now.act), g);
const alerts = ship('px', '0104', J4, at('12-30', '09:17'), O(36)); alerts.result.shipment.orderListCount = 42; alerts.result.shipment.match.alerts = [{ key: 'shortage', orders: [{}] }, { key: 'docs', orders: [{}, {}] }];
check('有分類的紀錄：只算缺單據的，不算缺貨', guideView([start('s4', '0104', J4, at('12-30', '04:00')), alerts], now30, D30).then[0].tips.some((t) => /有 2 單缺單據/.test(t.text)));
const only = JSON.parse(JSON.stringify(alerts)); only.result.shipment.match.alerts.pop();
check('只有缺貨 → 不叫人補單據', !guideView([...today.slice(0, 4), only], now30, D30).now.tips.length);
// 順序錯了
const p5 = ship('p5', '0104', J4, at('12-30', '09:40'), O(5, 300));
g = guideView([...today, p5], now30, D30);
check('新的一批沒包含上一次 36 單 → 先處理上一次', g.now.key === 'lost' && g.now.jobId === 'p4' && /36 單/.test(g.now.act), g);
g = guideView([...today, ship('p6', '0104', J4, at('12-30', '09:40'), O(42))], now30, D30);
check('補單據重跑合併成 42 單 → 直接送印新的', g.now.jobId === 'p6' && g.now.key === 'print' && !g.now.tips.length, g);
g = guideView([...today, start('s4b', '0104', J4, at('12-30', '09:40'), { label: '下午' })], now30, D30);
check('有追加單 → 先送印上一次，紅字提醒', g.now.key === 'print' && g.now.tips.some((t) => t.warn && /追加/.test(t.text)), g);
// 其他狀態
check('執行中', guideView([start('s', '1230', undefined, at('12-30', '09:00'), { status: 'running', result: undefined, shipFrom: D30 })], now30, D30).now.key === 'run');
check('等回答', guideView([start('s', '1230', undefined, at('12-30', '09:00'), { status: 'running', result: undefined, ask: { id: 'a' } })], now30, D30).now.key === 'ask');
check('第 2 段失敗 → 看原因', guideView([start('s', '1230', D30, at('12-30', '01:00')), ship('p', '1230', D30, at('12-30', '02:00'), [], { status: 'error', result: { mmdd: '1230' } })], now30, D30).now.key === 'fix');
check('試跑不算', guideView([start('s', '1230', D30, at('12-30', '01:00'), { dryRun: true })], now30, D30).now.key === 'start');
check('送印失敗 → 補印', /補印/.test(guideView([...today, kid('b2cPrint', 'p4', at('12-30', '09:30'), 'error')], now30, D30).now.act));
check('過去沒收尾的不擋在最前面', (() => { const r = guideView([ship('o', '1229', '2026-12-29', at('12-29', '03:00'), O(3))], now30, D30); return r.now.key === 'start' && r.old.length === 1; })());
check('全部做完、週末 → 沒有要做的', guideView([], Date.parse('2027-01-02T02:00:00Z'), '2027-01-02').now === null);
// 按第 2 段前的提醒
check('補跑時提醒會合併', /合併/.test(stage2Warn(today, now30, D30, '0104', false)));
check('只重傳無庫存 → 建議先取消', /🛑/.test(stage2Warn(today, now30, D30, '0104', true)));
check('沒有未確認的 → 不多問', stage2Warn(t2, now31, D31, '1231', false) === '');
console.log(bad ? `失敗 ${bad}` : '全部通過'); process.exit(bad ? 1 : 0);
