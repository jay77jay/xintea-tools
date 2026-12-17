// b2b-worker.js（2026-12-17 Jay）：到貨日不一致的通知
//  1. 每次搜尋新訂單：生產單大表的最早／最晚到貨日跟卡片不同 → 更新卡片＋亮紅條（已蓋章的請重蓋）；已完成、鎖住的不動
//  2. 配送大表讀「推估出廠日期」，存進卡片 ship[].estOut、ship[].arrive（網頁拿來跟製造日比）
// 用法：node test-b2b-date-check.js <放 b2b-worker.js 的資料夾>
'use strict';
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(path.resolve(process.argv[2]), 'b2b-worker.js'), 'utf8');
let fail = 0;
const ok = (c, msg, info) => { console.log((c ? '✅ ' : '❌ ') + msg + (info !== undefined ? '（' + info + '）' : '')); if (!c) fail++; };
const one = (re, what) => { const m = src.match(re); if (!m) { ok(false, 'b2b-worker.js 找不到 ' + what); return ''; } return m[0]; };
const fn = (name) => one(new RegExp(`function ${name}\\([^)]*\\) \\{[\\s\\S]*?\\n\\}`), name);
const code = [
  one(/const num = .*;/, 'num'), one(/const stripNo = .*;/, 'stripNo'), one(/const dateOf = .*;/, 'dateOf'),
  one(/const shortDate = .*;/, 'shortDate'), fn('withFreshDates'), fn('dateAlerts'), fn('pickDateSync'),
].join('\n');
let F = {};
try { F = new Function(code + '\nreturn { withFreshDates, dateAlerts, pickDateSync };')(); } catch (e) { ok(false, '抽出函式失敗', e.message); }
const run = (name, f) => { try { f(); } catch (e) { ok(false, name + ' 出錯', e.message); } };
const live = (p) => p.status !== 'void' && !p.sgGone && !p.xtDel;

run('到貨日變更紅條', () => {
  const a = F.dateAlerts([{ prodNo: '20261208-2', from: '12/22～12/22', to: '12/20～12/22' }], '2026-12-17');
  ok(a.length === 1 && a[0].at === '2026-12-17' && /^生產單 20261208-2 到貨日有改：12\/22～12\/22 → 12\/20～12\/22/.test(a[0].text) && /已蓋章的請重蓋/.test(a[0].text), '紅條文字：生產單號、舊 → 新、提醒重蓋', JSON.stringify(a));
});

run('搜尋時比對生產單大表', () => {
  const rows = [
    { no: '20261208-2', arrive: '2026-12-20', latest: '2026-12-22' },
    { no: '20261201-1', arrive: '2026-12-16', latest: '2026-12-18' },
    { no: '20261101-9', arrive: '2026-12-01', latest: '' },
  ];
  const docs = [
    { po: 'PO-0811', status: 'open', src: [{ prodNo: '心茶禮盒生產單_代開-20261208-2', earliest: '2026-12-22', latest: '2026-12-22', alerts: [] }] },
    { po: 'PO-0800', status: 'open', src: [{ prodNo: '心茶禮盒生產單_代開-20261201-1', earliest: '2026-12-16', latest: '2026-12-18' }] },
    { po: 'PO-0700', status: 'done', src: [{ prodNo: '心茶禮盒生產單_代開-20261101-9', earliest: '2026-11-28', latest: '2026-11-30' }] },
    { po: 'PO-0701', status: 'open', sgGone: true, src: [{ prodNo: '20261208-2', earliest: '2026-12-01' }] },
  ];
  const r = F.pickDateSync(rows, docs, live);
  ok(r.length === 1 && r[0].po === 'PO-0811', '只有日期變了、未完成、沒鎖住的卡片', JSON.stringify(r.map((x) => x.po)));
  ok(r[0] && r[0].src[0].earliest === '2026-12-20' && r[0].src[0].latest === '2026-12-22', '新日期照生產單大表', JSON.stringify(r[0] && r[0].src));
  ok(r[0] && r[0].changes[0].from === '12/22～12/22' && r[0].changes[0].to === '12/20～12/22', '記下舊 → 新', JSON.stringify(r[0] && r[0].changes));
  ok(F.pickDateSync([], docs, live).length === 0, '大表沒資料 → 不動');
});

// 程式接線
const scan = src.slice(src.indexOf('async function scanNew'), src.indexOf('async function scanNew') + 9000);
ok(/pickDateSync\(/.test(scan) && /dateAlerts\(/.test(scan), '搜尋新訂單會比對到貨日並亮紅條');
ok(/最晚到貨日/.test(scan.slice(0, scan.indexOf('生產單大表 ${sheetRows.length} 列'))), '搜尋時讀生產單大表的最晚到貨日');
const fs1 = src.slice(src.indexOf('async function freshSrc'), src.indexOf('async function freshSrc') + 1200);
ok(/dateAlerts\(/.test(fs1), '找配送單時日期有改也亮紅條');
const rsm = src.slice(src.indexOf('async function readShipMap'), src.indexOf('async function readShipMap') + 3000);
ok(/推估出廠日期/.test(rsm) && /estOut/.test(rsm), '配送大表讀「推估出廠日期」');
// 2026-12-17 實際配送大表：F 欄標題「推估出廠日期 = 寄出去的日期 … 14天內異動訂單」也含這幾個字，G 欄才是日期
run('推估出廠日期找對欄', () => {
  const head = ['https://xintea-cloudeip.appspot.com/', '項目', '配送單數量', '總箱數', '', '推估出廠日期 = 寄出去的日期\n\n14天內異動訂單', '推估出廠日期', '物流方式', '最早到貨日']
    .map((h) => String(h).replace(/\s+/g, ''));
  const i = head.findIndex(new Function('return ' + ((rsm.match(/const iEst = head\.findIndex\((.+?)\);\r?\n/) || [])[1] || 'null'))());
  ok(i === 6, '找到 G 欄（標題完全等於「推估出廠日期」），不是 F 欄', i);
});
const sf = src.slice(src.indexOf('async function shipFor'), src.indexOf('async function shipFor') + 5000);
ok(/x\.estOut = /.test(sf) && /x\.arrive = /.test(sf), '配送單存 estOut、arrive 到卡片');
ok(/rows/.test(rsm) && /x\.rows = /.test(sf), '配送單每一列的物流方式／到貨日／推估出廠都存（同一張配送單可能混黑貓和 LALA）');
ok(/x\.method = /.test(sf.replace(/if \(!x\.method && r\.way\) x\.method = r\.way;/, '')), '物流方式照配送大表最新的更新（不是只在空白時填）');
const ver =(src.match(/const VERSION = 'b2b-worker-([\d-]+)'/) || [])[1];
ok(ver && ver > '2026-12-17-2', '工作程式版本號有更新', ver);

console.log(fail ? `\n❌ ${fail} 項失敗` : '\n✅ 全部通過');
process.exit(fail ? 1 : 0);
