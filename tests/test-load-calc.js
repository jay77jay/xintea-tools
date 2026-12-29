// 產能燈號的計算規則（2026-12-28）：load-calc.js 純函式。用法：node tests/test-load-calc.js
'use strict';
const L = require('../load-calc.js');
let n = 0, bad = 0;
const eq = (name, got, want) => { n++; const a = JSON.stringify(got), b = JSON.stringify(want), ok = a === b; if (!ok) bad++; console.log(`${ok ? '✅' : '❌'} ${name}${ok ? '' : `\n   得到 ${a}\n   應為 ${b}`}`); };
const at = (s) => Date.parse(s + '+08:00');
const S = { hours: 8, rates: { a: 12, b: 12, c: 12 }, days: {} };
const cal = L.calendar(S);

// 工作天
eq('1/4 前一個工作天跳過元旦和週末＝12/31', cal.prev('2027-01-04'), '2026-12-31');
eq('週末不算工作天', cal.hours('2027-01-02'), 0);
eq('手動把週六改成 24 人工時', L.calendar({ hours: 8, days: { '2027-01-02': 24 } }).hours('2027-01-02'), 24);
eq('手動把元旦改成上班', L.calendar({ hours: 8, days: { '2027-01-01': 8 } }).prev('2027-01-04'), '2027-01-01');
eq('台灣日期：UTC 16:30 已經是隔天', L.tw(Date.parse('2026-12-28T16:30:00Z')).date, '2026-12-29');

// 到貨區間
eq('讀區間第一天', L.windowStart('到貨區間 1/5(二) - 1/11(一)', '2027-01-04'), '2027-01-05');
eq('限量販售字樣、12 月', L.windowStart('＊限量販售＊到貨區間 12/29(二) - 1/4(一)', '2026-12-28'), '2026-12-29');
eq('跨年：出廠日 12/31、區間 1/2', L.windowStart('到貨區間 1/2(六) - 1/8(五)', '2026-12-31'), '2027-01-02');
eq('讀不懂', L.windowStart('到貨區間 過年前', '2027-01-04'), '');

// 期限
const due = (o, now) => { const d = L.dueOf(o, cal, now); return [d.ship, d.due, d.hard]; };
eq('區間 1/5：1/4 寄、12/31 做完', due({ win: '到貨區間 1/5(二) - 1/11(一)', ship: '2027-01-04', added: '2026-12-28' }, '2026-12-28'), ['2027-01-04', '2026-12-31', true]);
eq('區間 2/1（週一）：1/29 寄、1/28 做完', due({ win: '到貨區間 2/1(ㄧ) - 2/3(三)', ship: '2027-01-29', added: '2026-12-28' }, '2026-12-28'), ['2027-01-29', '2027-01-28', true]);
eq('寄出當天才新增的區間單＝當天做完', due({ win: '到貨區間 12/29(二) - 1/4(一)', ship: '2026-12-28', added: '2026-12-28' }, '2026-12-28'), ['2026-12-28', '2026-12-28', true]);
eq('區間過期沒做完＝今天補做', due({ win: '到貨區間 12/29(二) - 1/4(一)', ship: '2026-12-28', added: '2026-12-22' }, '2026-12-30'), ['2026-12-28', '2026-12-30', true]);
eq('沒區間、週一新增、出廠日當天＝下週一那一輪', due({ win: '', ship: '2026-12-28', added: '2026-12-28' }, '2026-12-28'), ['2027-01-04', '2026-12-31', false]);
eq('沒區間、上週就有的單，週一當天＝今天', due({ win: '', ship: '2026-12-28', added: '2026-12-24' }, '2026-12-28'), ['2026-12-28', '2026-12-28', false]);
eq('沒區間、過了週一沒做完＝滾到下一輪', due({ win: '', ship: '2026-12-23', added: '2026-12-22' }, '2026-12-29'), ['2027-01-04', '2026-12-31', false]);
eq('沒區間、出廠日 1/18＝算 1/18 那一輪', due({ win: '', ship: '2027-01-18', added: '2026-12-28' }, '2026-12-28'), ['2027-01-18', '2027-01-15', false]);

// 剩餘盒數分到訂單：先做完寄出日最早的，所以剩下的落在最晚的
const b2c = { at: new Date(at('2026-12-29T09:00:00')).toISOString(), shipTo: '2027-01-03', snapAt: new Date(at('2026-12-28T12:30:00')).toISOString(),
  pos: [{ po: 845, date: '2026-12-28', items: [{ sku: 'A1', qty: 100, rec: 40 }, { sku: 'A2', qty: 10, rec: 0 }] }],
  days: { '2026-12-24': { add: 102, done: 117 }, '2026-12-28': { add: 286, done: 37 } },
  orders: [{ sku: 'A1', qty: 50, permit: '2026-12-29', ship: '2027-01-04', win: '到貨區間 1/5(二) - 1/11(一)', added: '2026-12-28 09:00:00' },
    { sku: 'A1', qty: 50, permit: '2026-12-28', ship: '2026-12-28', win: '到貨區間 12/29(二) - 1/4(一)', added: '2026-12-24 09:00:00' },
    { sku: 'A1', qty: 24, permit: '2027-01-12', ship: '2027-01-18', win: '', added: '2026-12-28 09:00:00' },
    { sku: 'A1', qty: 6, permit: '2026-12-29', ship: '2027-01-04', win: '', added: '2026-12-28 15:00:00' }] };
let r = L.compute({ now: at('2026-12-29T09:00:00'), b2c, b2b: [], settings: S });
const pick = (x) => x.items.map((i) => [i.sku, i.qty, i.due, i.issued]);
eq('剩 60：50 落在 1/4、10 落在 12/28 那批；A2 沒對到訂單算這一輪；未開單另列', pick(r).sort(), [['A1', 10, '2026-12-29', true], ['A1', 24, '2027-01-15', false], ['A1', 50, '2026-12-31', true], ['A1', 6, '2026-12-31', false], ['A2', 10, '2026-12-31', true]].sort());
eq('剩餘盒數只算已開單', [r.b2c.left, r.b2c.unissued], [70, 30]);

// 達成率與燈號
const one = (qty, extra) => Object.assign({ at: b2c.at, shipTo: '2026-12-31', snapAt: b2c.at, days: {}, orders: [], pos: [{ po: 1, date: '2026-12-28', items: [{ sku: 'X', qty, rec: 0 }] }] }, extra);
const light = (qty, hours, b2b) => { const x = L.compute({ now: at('2026-12-29T08:30:00'), b2c: one(qty), b2b: b2b || [], settings: { hours, rates: { a: 12, b: 12, c: 12 }, days: {} } }); return x.b2c; };
eq('312 盒、一天 8＝92% 黃燈、缺 2', [light(312, 8).pct, light(312, 8).light, light(312, 8).worst.short], [92, 'yellow', 2]);
eq('312 盒、一天 6＝69% 紅燈', [light(312, 6).pct, light(312, 6).light], [69, 'red']);
eq('剛好 100% 綠燈', [light(288, 8).pct, light(288, 8).light], [100, 'green']);
eq('99.7% 不能四捨五入成綠燈', [light(289, 8).pct, light(289, 8).light], [99, 'yellow']);
eq('剛好 80% 黃燈', light(360, 8).light, 'yellow');
const po = (arr, qty, rep, x) => Object.assign({ po: 'PO-9', status: 'open', date: '2026-12-28', lines: [{ sku: 'B', qty }], src: [{ earliest: arr }], reports: rep ? [{ date: '2026-12-29', lines: [{ sku: 'B', qty: rep }] }] : [] }, x);
r = L.compute({ now: at('2026-12-29T08:30:00'), b2c: one(276), b2b: [po('2027-01-05', 24)], settings: S });
eq('B2B 1/5 到貨 → 1/4 出貨 → 12/31 做完，跟 B2C 疊在一起不夠', [r.items.find((i) => i.kind === 'b2b').due, r.b2c.pct, r.b2c.light, r.b2b.light, r.all.light], ['2026-12-31', 96, 'yellow', 'yellow', 'yellow']);
r = L.compute({ now: at('2026-12-29T08:30:00'), b2c: one(276), b2b: [po('2027-01-15', 24)], settings: S });
eq('B2B 期限晚 → 兩邊都綠', [r.b2c.light, r.b2b.light], ['green', 'green']);
r = L.compute({ now: at('2026-12-29T08:30:00'), b2c: one(12), b2b: [po('2027-01-15', 24, 20), po('2027-01-15', 5, 0, { status: 'void' }), po('2027-01-15', 5, 0, { sgGone: { at: 'x' } }), po('', 7, 0, { po: 'PO-8' })], settings: S });
eq('B2B 扣回報、不算作廢和鎖住；沒到貨日的列提醒', [r.b2b.left, r.warnings.some((w) => /PO-8/.test(w)), r.days['2026-12-29'].b2bDone], [11, true, 20]);
r = L.compute({ now: at('2026-12-29T13:30:00'), b2c: one(288), b2b: [], settings: S });
eq('下午一點半：今天只剩一半工時', r.b2c.worst.avail, 20);
r = L.compute({ now: at('2026-12-29T09:31:00'), b2c, b2b: [], settings: S });
eq('超過 30 分鐘沒更新 → 灰燈', [r.stale, r.b2c.light, r.all.light], [true, 'gray', 'gray']);
r = L.compute({ now: at('2026-12-29T09:00:00'), b2c: null, b2b: [], settings: S });
eq('還沒有 B2C 資料 → 灰燈不報錯', [r.stale, r.all.light], [true, 'gray']);
r = L.compute({ now: at('2026-12-29T09:00:00'), b2c: one(0), b2b: [], settings: S });
eq('沒有要做的 → 綠燈、沒有百分比', [r.b2c.light, r.b2c.pct], ['green', null]);

// 提醒
r = L.compute({ now: at('2026-12-28T14:00:00'), b2c: Object.assign({}, b2c, { at: new Date(at('2026-12-28T14:00:00')).toISOString(), shipTo: '2027-01-03', orders: [
  { sku: 'A1', qty: 60, permit: '2026-12-28', ship: '2026-12-28', win: '', added: '2026-12-28 09:00:00' }, { sku: 'A2', qty: 10, permit: '2026-12-28', ship: '2026-12-28', win: '到貨區間 年前', added: '2026-12-28 09:00:00' }] }), b2b: [], settings: S });
eq('出廠日是今天、還沒做完：70 盒；區間讀不懂有提醒', [r.shipToday, r.warnings.some((w) => /讀不懂/.test(w))], [70, true]);
r = L.compute({ now: at('2026-12-29T09:00:00'), b2c: Object.assign({}, b2c, { orders: [{ sku: 'A1', qty: 60, permit: '2026-12-29', ship: '2027-01-07', win: '到貨區間 1/5(二) - 1/11(一)', added: '2026-12-28 09:00:00' }] }), b2b: [], settings: S });
eq('最早可出廠日比區間第一天晚 → 照最早可出廠日', [r.warnings, r.items[0].due], [[], '2027-01-06']);
eq('近 3 個工作天平均（不含今天、不含假日 12/25）', L.compute({ now: at('2026-12-29T09:00:00'), b2c, b2b: [], settings: S }).speed.b2cDone, 51.3);
eq('最近 4 個週一平均新增', L.compute({ now: at('2026-12-29T09:00:00'), b2c: Object.assign({}, b2c, { days: { '2026-12-07': { add: 44 }, '2026-12-14': { add: 150 }, '2026-12-21': { add: 128 }, '2026-12-28': { add: 286 } } }), b2b: [], settings: S }).mondayAvg, 152);
r = L.compute({ now: at('2026-12-28T14:00:00'), b2c: { at: new Date(at('2026-12-28T14:00:00')).toISOString(), shipTo: '2026-12-31', pos: [], days: {}, orders: b2c.orders.slice(0, 2) }, b2b: [], settings: S });
eq('到貨區間做完了照樣列出、剩 0', r.windows.map((w) => [w.ship, w.left, w.total]), [['2026-12-28', 0, 50], ['2027-01-04', 0, 50]]);

// 短品名（2026-12-28 第二版）：盒型＋幾入；撞名才補差別
const N = [['AA00362', '《新年禮盒2027》緞藏金匣禮盒_茶包・茶點組12入_羊年紅'], ['AA00361', '《新年禮盒2027》緞藏金匣禮盒_茶點款12入_羊年紅'], ['AA00340', '《禮盒.伴手禮》緞藏金匣禮盒_茶點款12入_綻花紅'],
  ['AA00359', '《新年禮盒2027》雙層緋紅禮盒_茶點款20入_羊年紅'], ['AA00163', '《新年禮盒2025》雙層燙金禮盒_茶餅20入x蛋捲4入_24入'], ['AA00276', '《濃茶系甜點》黃色輕巧盒_XiiNCha款_果韻茶酥_9入綜合組_檸檬酥5入x 鳳梨酥4入'],
  ['AA00285', '《單品茶包》方型茶包盒_白綠色_XiiNCha款_蜜香山紅茶_15入'], ['AA00292', '《單品茶包》方型茶包盒_白綠色_XiiNCha款_正欉鐵觀音_15入'], ['A010081', '《會員生日禮》紅茶會員_袖套禮盒_私藏限量茶_2盒入'],
  ['A020039', '【 阿薩姆紅茶 】 3g茶包_50入 （袋裝）'], ['A030019', '《不再生產》_茶葉 （裸裝）  - 蜜香紅烏龍 【 50克裝 】【 真空 】需放入氣泡袋出貨'], ['AA00196', '《喜餅禮盒》天地禮盒含緞帶_奢華金緞帶_茶餅14入x蛋捲3入_17入'],
  ['AA00392', '《禮盒.伴手禮》緞帶喜茶禮盒_試吃品_2026.12.4更新'], ['X1', '《禮盒》天地禮盒_12入'], ['X2', '《禮盒》天地禮盒_12入'], ['X3', '沒有規則的名字']].map(([sku, name]) => ({ sku, name }));
eq('短品名', L.shortNames(N), { AA00362: '緞藏金匣盒 12入（茶包・茶點組）', AA00361: '緞藏金匣盒 12入（茶點款・羊年紅）', AA00340: '緞藏金匣盒 12入（茶點款・綻花紅）', AA00359: '雙層緋紅盒 20入', AA00163: '雙層燙金盒 24入', AA00276: '黃色輕巧盒 9入',
  AA00285: '方型茶包盒 15入（蜜香山紅茶）', AA00292: '方型茶包盒 15入（正欉鐵觀音）', A010081: '袖套盒 2入', A020039: '阿薩姆紅茶 3g茶包 50入', A030019: '蜜香紅烏龍茶葉 50克', AA00196: '天地盒含緞帶 17入', AA00392: '緞帶喜茶盒 試吃品', X1: '天地盒 12入（X1）', X2: '天地盒 12入（X2）', X3: '沒有規則的名字' });

// 遲到：一定紅燈，隔天不會自己變綠
const lateB = { shipTo: '2027-01-03', snapAt: new Date(at('2026-12-28T12:30:00')).toISOString(), days: {}, names: N, pos: [{ po: 845, date: '2026-12-28', items: [{ sku: 'AA00362', qty: 43, rec: 0 }, { sku: 'AA00359', qty: 24, rec: 0 }] }],
  orders: [{ sku: 'AA00362', qty: 60, permit: '2026-12-28', ship: '2026-12-28', win: '到貨區間 12/29(二) - 1/4(一)', added: '2026-12-24 09:00:00' }, { sku: 'AA00359', qty: 24, permit: '2026-12-28', ship: '2026-12-28', win: '', added: '2026-12-28 09:00:00' }] };
const run = (t, b, x) => L.compute({ now: at(t), b2c: Object.assign({}, b, { at: new Date(at(t)).toISOString() }), b2b: x || [], settings: S });
r = run('2026-12-28T10:00:00', lateB);
eq('寄出當天還在上班：還不算遲到', [r.b2c.late, r.b2c.light, r.b2c.word], [0, 'green', '來得及']);
r = run('2026-12-28T20:00:00', lateB);
eq('寄出當天下班後沒做完：遲到、紅燈；要補做的排明天，不會顯示 0%', [r.b2c.late, r.b2c.light, r.b2c.word, r.deadlines[0].due, r.b2c.pct > 0], [43, 'red', '遲到 43 盒', '2026-12-29', true]);
r = run('2026-12-29T09:00:00', lateB);
eq('隔天人力夠也維持紅燈；合計跟著紅；B2B 不受影響', [r.b2c.light, r.b2c.word, r.all.light, r.b2b.light, r.b2b.word], ['red', '遲到 43 盒', 'red', 'green', '沒有要做的']);
eq('先做清單：遲到的在最前面，有短品名', r.todo.map((x) => [x.name, x.qty, x.late, x.due]), [['緞藏金匣盒 12入（茶包・茶點組）', 43, true, '2026-12-29'], ['雙層緋紅盒 20入', 24, false, '2026-12-31']]);
r = run('2026-12-29T09:00:00', Object.assign({}, lateB, { pos: [{ po: 845, date: '2026-12-28', items: [{ sku: 'AA00359', qty: 24, rec: 0 }] }] }));
eq('遲到的做完就解除', [r.b2c.late, r.b2c.light, r.b2c.word], [0, 'green', '來得及']);
r = run('2026-12-28T20:00:00', one(24, { orders: [{ sku: 'X', qty: 24, permit: '2026-12-28', ship: '2026-12-28', win: '', added: '2026-12-24 09:00:00' }] }));
eq('沒到貨區間的，週一下班後沒做完 → 下一輪，不算遲到', [r.b2c.late, r.items[0].due], [0, '2026-12-31']);
r = run('2027-01-02T10:00:00', one(24));
eq('週末看：從下一個工作天算起，不會 0%', [r.deadlines[0].due, r.b2c.light], ['2027-01-04', 'green']);

// 還能接幾盒新單：看新單會排進的那一輪，不看今天補做的期限
r = run('2026-12-29T09:00:00', lateB);
eq('新單排 12/31：連遲到的共 67 盒、還能接 221', [r.all.next, r.all.room], [{ due: '2026-12-31', boxes: 67, need: 5.6, avail: 24 }, 221]);
r = run('2026-12-29T09:00:00', lateB, [po('2027-01-05', 200)]);
eq('後面的期限比較緊，就照後面的', [r.all.next.boxes, r.all.room], [267, 21]);
r = run('2026-12-29T09:00:00', lateB, [po('2027-01-07', 400)]);
eq('1/5 到期的 B2B 吃掉餘裕', [r.all.next.boxes, r.all.room], [67, 13]);

// 最早可出廠日年份打錯、比到貨區間晚（2026-12-29 實際遇到）
const T = '2026-12-29T09:00:00', ord = (win, ship, x) => one(28, Object.assign({ shipTo: '2027-01-04', orders: [Object.assign({ sku: 'X', qty: 28, permit: '2026-12-28', ship, win, added: '2026-12-28 10:26:22' }, x)] }));
r = run(T, ord('到貨區間 1/5(二) - 1/11(一)', '2026-01-04'));
eq('年份打成 2026：當成 2027/1/4，不算遲到、不跳提醒', [r.b2c.late, r.items[0].ship, r.items[0].due, r.warnings], [0, '2027-01-04', '2026-12-31', []]);
r = run(T, ord('', '2026-01-04'));
eq('沒有區間的也修年份', [r.items[0].ship, r.items[0].factory], ['2027-01-04', '2027-01-04']);
r = run(T, ord('', '2026-12-21', { added: '2026-12-15 10:00:00' }));
eq('正常的日期不動', r.items[0].factory, '2026-12-21');
r = run(T, ord('＊限量販售＊到貨區間 12/29(二) - 1/4(一)', '2027-01-04'));
eq('最早可出廠日比較晚：照它寄，不算遲到、不提醒', [r.b2c.late, r.items[0].ship, r.items[0].due, r.warnings], [0, '2027-01-04', '2026-12-31', []]);
r = run(T, ord('到貨區間 1/5(二) - 1/11(一)', '2027-01-06'));
eq('還在區間內：照最早可出廠日，不提醒', [r.items[0].ship, r.items[0].due, r.warnings], ['2027-01-06', '2027-01-05', []]);
r = run(T, ord('到貨區間 1/5(二) - 1/11(一)', '2027-01-10'));
eq('最早可出廠日是星期日 → 下一個工作天寄', r.items[0].ship, '2027-01-11');
r = run(T, ord('到貨區間 1/5(二) - 1/11(一)', '2026-12-30'));
eq('最早可出廠日比較早：也照最早可出廠日', [r.items[0].ship, r.items[0].due, r.warnings], ['2026-12-30', '2026-12-29', []]);
r = run(T, ord('到貨區間 1/5(二) - 1/11(一)', ''));
eq('沒填最早可出廠日：用區間第一天的前一個工作天', r.items[0].ship, '2027-01-04');
r = run(T, ord('＊限量販售＊到貨區間 12/29(二) - 1/4(一)', '2026-12-28'));
eq('真的過期的還是遲到', r.b2c.late, 28);

// 簡單版：每個週一前還剩幾盒 ÷ 12
const mk = (sku, qty, ship, x) => Object.assign({ sku, qty, permit: '2026-12-28', ship, win: '', added: '2026-12-24 09:00:00' }, x);
const multi = one(0, { shipTo: '2027-01-08', pos: [{ po: 1, date: '2026-12-28', items: [{ sku: 'L', qty: 12, rec: 0 }, { sku: 'N', qty: 30, rec: 6 }] }], orders: [
  mk('L', 12, '2026-12-28', { win: '到貨區間 12/29(二) - 1/4(一)' }), mk('N', 30, '2027-01-04', { win: '到貨區間 1/5(二) - 1/11(一)' }), mk('U', 6, '2027-01-11', { permit: '2027-01-10', win: '到貨區間 1/12(二) - 1/18(一)' })] });
const rd = (x) => x.rounds.map((a) => [a.mon, a.late, a.b2c, a.b2b, a.unissued, a.total, a.hours]);
r = run(T, multi, [po('2027-01-07', 24)]);
eq('每輪：遲到併進下週一、B2B 歸到寄出那一週、未開單也算', rd(r), [['2027-01-04', 12, 36, 0, 0, 36, 3], ['2027-01-11', 0, 6, 24, 6, 30, 2.5]]);
eq('那一週裡更早要做完的另外列', r.rounds[1].early, [{ due: '2027-01-05', qty: 24 }]);
eq('每輪加起來＝全部剩的', r.rounds.reduce((a, x) => a + x.total, 0), r.items.reduce((a, x) => a + x.qty, 0));
eq('沒有要做的也列出下週一', rd(run(T, one(0))), [['2027-01-04', 0, 0, 0, 0, 0, 0]]);
r = run('2027-01-04T10:00:00', multi);
eq('週一上班時間：這一輪就是今天', [r.rounds[0].mon, r.rounds[0].total], ['2027-01-04', 36]);
r = run('2027-01-04T20:00:00', multi);
eq('週一下班後：看下一個週一，沒做完的算遲到', [r.rounds[0].mon, r.rounds[0].late, r.rounds[0].total], ['2027-01-11', 36, 42]);
eq('改一天人工時，簡單版數字不變', rd(L.compute({ now: at(T), b2c: Object.assign({}, multi, { at: new Date(at(T)).toISOString() }), b2b: [], settings: { hours: 40, rates: { a: 12, b: 12, c: 12 }, days: {} } })), rd(run(T, multi)));

// 白話狀態與盒數
const w = (qty, hours) => { const x = L.compute({ now: at('2026-12-29T08:30:00'), b2c: one(qty), b2b: [], settings: { hours, rates: { a: 12, b: 12, c: 12 }, days: {} } }); return [x.b2c.word, x.b2c.worst.boxes, x.b2c.worst.shortBoxes, x.all.room]; };
eq('有點趕：312 盒、有 288 盒的時間', w(312, 8), ['有點趕，差 24 盒', 312, 24, -24]);
eq('做不完', w(312, 6), ['做不完，差 96 盒', 312, 96, -96]);
eq('來得及，還能再接 53 盒', w(235, 8), ['來得及', 235, 0, 53]);
r = L.compute({ now: at('2026-12-29T09:31:00'), b2c: Object.assign({}, lateB, { at: new Date(at('2026-12-29T09:00:00')).toISOString() }), b2b: [], settings: S });
eq('資料太舊', [r.b2c.light, r.b2c.word], ['gray', '資料沒更新']);
r = run('2026-12-29T09:00:00', one(0), [Object.assign(po('2026-12-29', 10), { lines: [{ sku: 'AA00362', name: N[0].name, qty: 6 }, { sku: 'B', qty: 4 }] })]);
eq('B2B 過了出貨日＝遲到；清單有單號、品名用採購單的', [r.b2b.word, r.todo.map((x) => [x.kind, x.po, x.name, x.qty])], ['遲到 10 盒', [['b2b', 'PO-9', '緞藏金匣盒 12入', 6], ['b2b', 'PO-9', 'B', 4]]]);
// 三類盒子速度不同（Melvin 2026-12-29：10-12、15-18、22-25，取中間 11、16、23）
const K = (n) => L.classOf(n, {});
eq('照品名分類', ['《禮盒》天地禮盒含緞帶_12入', '《x》天地蓋正方松木禮盒_空盒含內襯', '《x》三層燙金禮盒_33入', '《x》長韻松木禮盒_茶葉罐款3入', '《x》緞藏金匣禮盒_12入', '《x》盛景緞藏禮盒_18入', '《x》雙層緋紅禮盒_20入', '《x》方韻松木禮盒_2入', '《x》黃色Pizza盒_6入', '《x》單層緋紅禮盒_10入', '《x》單層天蓋禮盒_12入', '《x》單層天韻禮盒_12入'].map((n) => K(n).cls).join(''), 'aaaaaabbcccc');
eq('不認得的 → 先算中間，標成還沒分類', [K('《x》緞帶喜茶禮盒_茶包款4入'), K('')], [{ kind: '緞帶喜茶盒', cls: 'b', known: false }, { kind: '沒有品名', cls: 'b', known: false }]);
eq('茶包、茶葉合成一類', [K('【 阿薩姆紅茶 】 3g茶包_50入 （袋裝）').kind, K('《不再生產》_茶葉 （裸裝）  - 蜜香紅烏龍 【 50克裝 】').kind], ['茶包、茶葉（不是盒子）', '茶包、茶葉（不是盒子）']);
eq('自己指定的優先', L.classOf('《x》緞帶喜茶禮盒_4入', { '緞帶喜茶盒': 'c' }), { kind: '緞帶喜茶盒', cls: 'c', known: true });
const mixB = one(0, { names: [{ sku: 'A', name: '《x》天地禮盒_12入' }, { sku: 'C', name: '《x》單層緋紅禮盒_10入' }, { sku: 'U', name: '《x》緞帶喜茶禮盒_4入' }], pos: [{ po: 1, date: '2026-12-28', items: [{ sku: 'A', qty: 22, rec: 0 }, { sku: 'C', qty: 46, rec: 0 }, { sku: 'U', qty: 32, rec: 0 }] }] });
const go = (set) => L.compute({ now: at(T), b2c: Object.assign({}, mixB, { at: new Date(at(T)).toISOString() }), b2b: [], settings: set });
r = go({ hours: 8, days: {}, rate: 12 });
eq('每款用自己的速度加總：22÷11＋46÷23＋32÷16＝6；舊的一律 12 不再用', [r.rounds[0].hours, r.deadlines[0].need, r.b2c.hours, r.rounds[0].cls], [6, 6, 6, [{ cls: 'a', qty: 22, hours: 2 }, { cls: 'b', qty: 32, hours: 2 }, { cls: 'c', qty: 46, hours: 2 }]]);
eq('先做清單的人工時也照自己的速度', r.todo.map((x) => [x.sku, x.hours]).sort(), [['A', 2], ['C', 2], ['U', 2]]);
eq('盒型清單：還沒分類的排最前', r.types.map((x) => [x.kind, x.cls, x.known, x.qty]), [['緞帶喜茶盒', 'b', false, 32], ['單層緋紅盒', 'c', true, 46], ['天地盒', 'a', true, 22]]);
eq('改分類和速度', go({ hours: 8, days: {}, rates: { a: 10, b: 16, c: 23 }, kinds: { '緞帶喜茶盒': 'a' } }).rounds[0].hours, 7.4);
eq('速度填 0 或空白 → 用預設', go({ hours: 8, days: {}, rates: { a: 0, b: '', c: null } }).rounds[0].hours, 6);
console.log(bad ? `\n❌ ${bad}/${n} 項沒過` : `\n✅ 全部 ${n} 項通過`); process.exit(bad ? 1 : 0);
