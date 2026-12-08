// 月底清單「系統輸出加列」：生產單號放在採購單前面
// 用法：node test-b2b-month-prodno.js [xintea-b2b.html 路徑]
// 2026-12-08（Jay）：月底清單下載要把生產單號放在採購單號前
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const html = fs.readFileSync(path.resolve(process.argv[2] || path.join(__dirname, '..', 'xintea-b2b.html')), 'utf8').replace(/\r\n/g, '\n');
const results = [];
const check = (name, ok, info) => { results.push(!!ok); console.log(`${ok ? '✅' : '❌'} ${name}${info ? '（' + info + '）' : ''}`); };

// 抽出 monthData 和它用到的小工具，用假資料跑
const grab = re => (html.match(re) || [''])[0];
const code = [
  grab(/const num = [^\n]+/), grab(/const stripNo = [^\n]+/), grab(/const srcOf = [^\n]+/),
  grab(/function boxTotals[\s\S]*?\n}\n/), grab(/function erpNo[\s\S]*?\n}\n/), grab(/function monthData[\s\S]*?\n}\n/),
].join('\n');
const pos = [
  {po:'PO-0746', status:'done', customer:'A', done:{date:'2026-11-23', lines:[{sku:'AA00333', qty:12}, {sku:'AA00342', qty:40}], boxes:{}},
   src:[{prodNo:'心茶禮盒生產單_代開-20261120-1', sku:'AA00333', qty:12}, {prodNo:'心茶禮盒生產單_代開-20261120-2', sku:'AA00342', qty:20}, {prodNo:'心茶禮盒生產單_代開-20261121-3', sku:'AA00342', qty:20}]},
  {po:'PO-0750', status:'done', customer:'B', done:{date:'2026-11-24', lines:[{sku:'AA00340', qty:10}], boxes:{}}, prodNos:['20261122-5']},
];
let r;
try {
  const ctx = {Store:{list:() => pos}, CARTON_KEYS:[], BOX_TYPES:[], console};
  vm.runInNewContext(code + '\nresult = monthData("2026-11");', ctx);
  r = ctx.result;
} catch (e) { console.log('執行 monthData 失敗：' + e.message); }
const rows = r ? r.sysRows : [];
const row = sku => rows.find(x => x.sku === sku) || {};
check('依料號對到生產單號', row('AA00333').prod === '20261120-1', row('AA00333').prod);
check('同料號多張生產單用「、」串起來', row('AA00342').prod === '20261120-2、20261121-3', row('AA00342').prod);
check('沒有生產單明細時用採購單的生產單號', row('AA00340').prod === '20261122-5', row('AA00340').prod);

check('畫面表頭：生產單在採購單前', /<th class="n">出庫數量<\/th><th>生產單<\/th><th>採購單<\/th><th>完成日<\/th>/.test(html));
check('Excel 表頭：生產單在採購單前', /\['編號','品名','出庫數量','生產單','採購單','完成日'\]/.test(html));
check('Excel 內容：生產單在採購單前', /\[x\.sku, x\.name, x\.qty, x\.prod, x\.po, x\.date\]/.test(html));
const ver = (html.match(/const APP_VERSION = '(v[\d-]+)'/) || [])[1];
check('版本號有更新', ver && ver > 'v2026-12-03-1', ver);

const bad = results.filter((x) => !x).length;
console.log(bad ? `失敗 ${bad}/${results.length}` : `全部通過 ${results.length}/${results.length}`);
process.exit(bad ? 1 : 0);
