// 規格 28（Jay 2026-12-09）：搜尋新訂單預覽時，SG 找不到品項的採購單不能建 → 確認建立按鈕原本整個消失、沒有說明，
// 同仁看到的是「沒地方可以按列印建單」。改成在按鈕的位置用白話說：哪張不能建、缺哪個品項、要怎麼做。
// 重現：致伸科技 20261204-4＋20261204-5（同銷售訂單 20261204-3 合成一張），AA00350《新年禮盒2027》SG 還沒建品項。
// 用法：node test-b2b-noitem-msg.js [xintea-b2b.html 路徑]
'use strict';
const fs = require('fs'), path = require('path');
const html = fs.readFileSync(path.resolve(process.argv[2] || path.join(__dirname, '..', 'xintea-b2b.html')), 'utf8');
let fail = 0, n = 0;
const ok = (c, msg, info) => { n++; console.log((c ? '✅ ' : '❌ ') + msg + (info !== undefined ? '（' + info + '）' : '')); if (!c) fail++; };
const grab = (t, re) => (t.match(re) || [''])[0];
const fn = (t, name) => grab(t, new RegExp(`function ${name}\\([^)]*\\) ?\\{[\\s\\S]*?\\n\\}`));

let W = null;
try {
  W = new Function(grab(html, /const stripNo = .*;/) + '\n' + fn(html, 'applyPick') + '\n' + fn(html, 'noItemLines')
    + '\nreturn { applyPick, noItemLines: typeof noItemLines === "function" ? noItemLines : null };')();
} catch (e) { ok(false, '網頁函式載入', e.message); }

const zs = { customer: '致伸科技股份有限公司', order: '20261204-3', prodNos: ['心茶禮盒生產單_代開-20261204-4', '心茶禮盒生產單_代開-20261204-5'],
  items: [{ sku: 'AA00333', name: '禮盒.伴手禮》緞帶喜茶禮盒爆米花款2入喜慶橙', itemId: 11, prodNo: '20261204-4' },
          { sku: 'AA00350', name: '《新年禮盒2027》緞帶喜茶禮盒_茶包款4入_喜慶紅', itemId: null, prodNo: '20261204-5' }],
  noItem: ['AA00350'] };
const good = { customer: '喜餅＿陳廷尉', prodNos: ['20261122-1'], items: [{ sku: 'AA00348', itemId: 9 }], noItem: [] };

if (W && W.noItemLines) {
  const a = W.applyPick([zs], []);
  ok(a.ok.length === 0, '缺品項的仍然不能建（不放寬）');
  const lines = W.noItemLines([zs]);
  ok(lines.length === 1, '列出 1 張不能建的', JSON.stringify(lines));
  const s = lines[0] || '';
  ok(s.includes('致伸科技') && s.includes('20261204-4') && s.includes('20261204-5'), '寫出客戶與生產單號', s);
  ok(s.includes('AA00350') && s.includes('新年禮盒2027'), '寫出 SG 找不到的 SKU 與品名', s);
  ok(!s.includes('AA00333'), '找得到的品項不列', s);
  ok(W.noItemLines([good]).length === 0, '全部找得到 → 不顯示說明');
  ok(W.noItemLines(undefined).length === 0, '沒有資料不會壞');
} else ok(false, '網頁有 noItemLines');

// 畫面：說明要在「預覽完成」區塊顯示，而且不依賴「有可建立的單」才出現
const prev = grab(html, /預覽完成（還沒有建單或回填[\s\S]*?\$\{j\.status === 'done' \? otherResults/);
ok(/noItemLines\(r\.plannedData\)/.test(prev), '預覽畫面有呼叫 noItemLines(r.plannedData)');
const before = prev.split('applyPick(r.plannedData')[0];
ok(/noItemLines\(r\.plannedData\)/.test(before), '說明放在按鈕前面、不會因為沒有可建立的單就一起消失');
ok(/在 SG 建立/.test(prev) && /搜尋新訂單/.test(prev), '說明有寫怎麼做（先在 SG 建立品項，再按搜尋新訂單）');
ok(/SG 找不到品項/.test(prev), '說明標題寫「SG 找不到品項」');

console.log(`\n${n - fail}/${n} 通過`);
process.exit(fail ? 1 : 0);
