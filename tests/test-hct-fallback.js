// 2026-12-04：新竹託運單姓名 OCR 讀錯就整張對不到（心茶 1204 一次 5 張），電話、地址明明讀對了。
// 新增新竹備援比對（只在姓名＋電話比對不到或歧義時才用，只看待出貨、配送方式是新竹的單，剛好一筆才配）：
//   ① 歧義時只留新竹的單（同名同電話的舊黑貓單還在待出貨池）
//   ② 完整電話（比末 9 碼，主表電話少開頭 0）
//   ③ 姓名（寬鬆）＋地址（縣市到門牌號碼都要出現在 OCR 地址裡）
// 用法：node test-hct-fallback.js <shipment 資料夾>
// 從 shipment.html 抽出真的函式放進 vm 跑；姓名、電話、地址都是假的。
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const html = fs.readFileSync(path.join(path.resolve(process.argv[2]), 'shipment.html'), 'utf8');

function extract(name) {
  const m = html.match(new RegExp(`\\n((?:async )?function ${name}\\()`));
  if (!m) return null;
  const start = m.index + 1, end = html.indexOf('\n}\n', start);
  return html.slice(start, end + 2);
}
const NAMES = ['last3', 'maskedNameMatches', 'normalizeRecipientName', 'looseNameMatches', 'looseAddressMatches', 'expectedCarrierFromShipMethod',
  'matchByPhoneAndStore', 'matchByNameOrMaster', 'tryMatchWaybillMulti', 'matchHctFallback'];
const results = [];
const check = (name, ok, info) => { results.push(!!ok); console.log(`${ok ? '✅' : '❌'} ${name}${info ? '（' + info + '）' : ''}`); };

const src = NAMES.map((n) => extract(n) || `// 找不到 ${n}`).join('\n');
const ctx = { console, Map, Set, JSON, Array, Object, String, RegExp };
vm.createContext(ctx);
vm.runInContext(src + `
var vendorOrdersCache = {vendor:'心茶', orders:[]};
var vendorMasterCache = {vendor:'心茶', master:[]};
var carrierLookupCache = {vendor:'心茶', map:new Map()};
async function matchByOrderNumber(){ return []; }
async function ensurePoolOrderFromMaster(g){ return g.orderNo; }
this.api = { tryMatchWaybillMulti, matchHctFallback: typeof matchHctFallback === 'function' ? matchHctFallback : null,
  setOrders: (o) => { vendorOrdersCache.orders = o; } };`, ctx);
const api = ctx.api;

const HCT = '新竹物流宅配 - 本島運送', CAT = '黑貓宅配 (常溫) - 本島運送';
const O = (orderNo, name, phone, address, shipMethod = HCT, status = 'pending') => ({ orderNo, recipientName: name, recipientPhone: phone, address, shipMethod, status });
const pool = [
  O('A1', '王小明', '0912345678', '106 台北市 大安區 和平東路一段12號3樓'),
  O('A2', '陳大華', '0922000111', '806 高雄市 前鎮區 中山二路100號5樓'),
  O('A3', '林美美', '0933000222', '235 新北市 中和區 中山路二段8號'),
  O('B1', '張志明', '0955000333', '710 台南市 永康區 中華路99號', CAT),            // 舊黑貓單，還在待出貨池
  O('A4', '張志明', '0955000333', '710 台南市 永康區 中華路99號'),                  // 今天新竹單，同名同電話
  O('A5', '小鬆餅商行Amy Lin', '0225550000', '103 台北市 大同區 長安西路10巷8號1樓(長安店)'),
  O('A6', '李四', '0966000444', '300 新竹市 東區 光復路50號'),
  O('A7', '李四四', '0966000444', '300 新竹市 東區 光復路52號'),                    // 跟 A6 同電話（家人）
  O('C1', '趙六', '0977000555', '400 台中市 西區 民生路1號', HCT, 'shipped'),
];
const P = (rc) => ({ carrier: '新竹物流', orderCandidates: [], trackingNoCandidates: [], recipientName: rc[0].name, phone: rc[0].phone, recipientCandidates: rc });

(async () => {
  check('0 shipment.html 有 matchHctFallback', typeof api.matchHctFallback === 'function');
  api.setOrders(pool);
  const run = async (rc) => { const r = await api.tryMatchWaybillMulti(P(rc), '心茶'); return { m: r.matched.map((x) => x.orderNo + ':' + (x.matchNote || x.matchMethod)), amb: r.ambiguous.length }; };

  // ① 姓名讀成亂碼，電話讀對 → 用完整電話配到（姓名候選好幾個，只配一次）
  let r = await run([{ name: '其部全', phone: '0933000222', address: '' }, { name: '亞到于', phone: '0933000222', address: '' }]);
  check('1 姓名亂碼、電話讀對 → 電話配到 A3', r.m.length === 1 && /^A3:/.test(r.m[0]) && /電話/.test(r.m[0]), JSON.stringify(r));
  // ② 姓名讀錯一字（娟→如），電話讀對
  r = await run([{ name: '陳大如', phone: '0922000111', address: '' }]);
  check('2 姓名錯一字、電話讀對 → 配到 A2', r.m.length === 1 && /^A2:/.test(r.m[0]), JSON.stringify(r));
  // ③ 同名同電話：舊黑貓單＋今天新竹單 → 只留新竹的
  r = await run([{ name: '張志明', phone: '0955000333', address: '' }]);
  check('3 同名同電話有舊黑貓單 → 只留新竹單 A4', r.m.length === 1 && /^A4:/.test(r.m[0]) && r.amb === 0, JSON.stringify(r));
  // ④ 姓名讀對、電話讀錯，地址讀對 → 姓名＋地址配到
  r = await run([{ name: '小鬆餅商行', phone: '0225558888', address: '台 北市 大 同 區 長 安西 路 10 巷 8 號 1 樓 。 「 萱 配' }]);
  check('4 姓名對、電話錯、地址對 → 姓名＋地址配到 A5', r.m.length === 1 && /^A5:/.test(r.m[0]) && /地址/.test(r.m[0]), JSON.stringify(r));
  // ⑤ 電話對到兩筆新竹單（家人同電話）→ 不配，照舊人工
  r = await run([{ name: '亂碼字', phone: '0966000444', address: '' }]);
  check('5 電話對到兩筆新竹單 → 不自動配', r.m.length === 0, JSON.stringify(r));
  // ⑥ 電話只對到黑貓單 → 不配
  api.setOrders(pool.filter((o) => o.orderNo !== 'A4'));
  r = await run([{ name: '亂碼字', phone: '0955000333', address: '' }]);
  check('6 電話只對到黑貓單 → 不配', r.m.length === 0, JSON.stringify(r));
  api.setOrders(pool);
  // ⑦ 姓名亂碼、電話沒讀全、只有縣市區對得上 → 不配
  r = await run([{ name: '其部全', phone: '09330', address: '新 北市 中 和 區 中正路 5 號' }]);
  check('7 電話沒讀全、地址只有縣市區相同 → 不配', r.m.length === 0, JSON.stringify(r));
  // ⑧ 已出貨的單不算
  r = await run([{ name: '亂碼字', phone: '0977000555', address: '' }]);
  check('8 電話對到已出貨的單 → 不配', r.m.length === 0, JSON.stringify(r));
  // ⑨ 姓名＋電話本來就對得上 → 照舊（matchMethod name，不寫備援說明）
  r = await run([{ name: '王小明', phone: '0912345678', address: '' }]);
  check('9 姓名＋電話本來就對得上 → 照舊', r.m.length === 1 && r.m[0] === 'A1:name', JSON.stringify(r));
  // ⑩ 不是新竹的託運單不走備援
  const p = P([{ name: '其部全', phone: '0933000222', address: '' }]); p.carrier = '黑貓/月結宅配';
  const r10 = await api.tryMatchWaybillMulti(p, '心茶');
  check('10 黑貓託運單不走新竹備援', r10.matched.length === 0, JSON.stringify(r10.matched));
  // ⑪ 主表電話沒有開頭 0（939000222）也要對得上
  api.setOrders([O('D1', '吳七', '933000999', '235 新北市 中和區 中山路二段9號')]);
  r = await run([{ name: '亂碼字', phone: '0933000999', address: '' }]);
  check('11 訂單電話少開頭 0 → 照樣配到', r.m.length === 1 && /^D1:/.test(r.m[0]), JSON.stringify(r));

  const bad = results.filter((x) => !x).length;
  console.log(bad ? `失敗 ${bad}/${results.length}` : `全部通過 ${results.length}/${results.length}`);
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.log('測試本身出錯：', e); process.exit(2); });
