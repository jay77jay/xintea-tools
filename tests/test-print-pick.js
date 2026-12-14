// 2026-12-14：第 2 段送印可以勾選要印哪些檔（xintea-ship.html）
// 用法：node test-print-pick.js [xintea-ship.html 路徑]
// 預設全勾；同一個檔名在「別次第 2 段」已經印成功過（例如補跑時可出貨訂單 xlsx 跟上一次同名）→ 預設不勾。
// 送印只送勾選的（job.only）；全勾時照舊不帶 only。
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const HTML = path.resolve(process.argv[2] || path.join(__dirname, '..', 'xintea-ship.html'));
const html = fs.readFileSync(HTML, 'utf8');
const results = [];
const check = (name, ok, info) => { results.push(!!ok); console.log(`${ok ? '✅' : '❌'} ${name}${info ? '（' + info + '）' : ''}`); };

const ver = (html.match(/const VERSION = '(xintea-ship-[\d-]+)'/) || [])[1];
check('版本號 > xintea-ship-2026-12-09-1', ver && ver > 'xintea-ship-2026-12-09-1', ver);
check('列印清單每列有勾選框', /class="pp"/.test(html.slice(html.indexOf('function renderShip'))));
check('送印帶 only（勾選的檔）', /type: 'b2cPrint', parent: id[^\n]*only/.test(html));
check('一個都沒勾不能送印', /一個檔都沒勾/.test(html));

const from = html.indexOf('function printPickDefault('), to = html.indexOf('/* ---- end printPickDefault ---- */');
check('找得到 printPickDefault', from >= 0 && to > from);
if (from >= 0 && to > from) {
  const ctx = {}; vm.createContext(ctx); vm.runInContext(html.slice(from, to) + '\nthis.f = printPickDefault;', ctx);
  const plan = [
    { path: '心茶1214/訂單明細_出廠1214_#18-19.pdf', name: '訂單明細_出廠1214_#18-19.pdf' },
    { path: '心茶1214/託運單_超商_順豐_出廠1214_#18-19.pdf', name: '託運單_超商_順豐_出廠1214_#18-19.pdf' },
    { path: '心茶1214/1214可出貨訂單-1-18單.xlsx', name: '1214可出貨訂單-1-18單.xlsx' },
  ];
  const jobs = [
    { id: 'p1', type: 'b2cPrint', parent: 's1', status: 'done', result: { printed: [{ name: '訂單明細_出廠1214_#1-17.pdf', ok: true }, { name: '1214可出貨訂單-1-18單.xlsx', ok: true }] } },
    { id: 'p0', type: 'b2cPrint', parent: 's0', status: 'error', result: null, log: ['10:00 ❌ 1214可出貨訂單-1-18單.xlsx → mpc：失敗'] },
  ];
  const off = ctx.f(plan, jobs, 's2');
  check('別次已印成功的同名檔 → 預設不勾', JSON.stringify(off) === JSON.stringify(['心茶1214/1214可出貨訂單-1-18單.xlsx']), JSON.stringify(off));
  check('沒印過 → 全勾', ctx.f(plan, [], 's2').length === 0);
  check('同一次第 2 段自己的送印不算（補印失敗的交給工作程式）', ctx.f(plan, jobs, 's1').length === 0);
  check('印失敗的不算印過', ctx.f(plan, [jobs[1]], 's2').length === 0);
}

const bad = results.filter((x) => !x).length;
console.log(bad ? `\n❌ ${bad} 項失敗` : `\n✅ 全部 ${results.length} 項通過`);
process.exit(bad ? 1 : 0);
