// 規格 27（Jay 2026-12-09）：禮盒做完但缺提袋、小卡 → 先回報（不填箱數），卡片標「待補料」，不入帳、不鎖單；
// 補齊裝箱後按「補料完成」填箱數，才結案入帳（入帳日＝補料完成那天）。
// 重現：AA00338×30 做完、缺提袋小卡，最後一批要箱數才能送出 → 卡住，又怕有人重做。
// 用法：node test-b2b-wait-mat.js [xintea-b2b.html 路徑]
'use strict';
const fs = require('fs'), path = require('path');
const html = fs.readFileSync(path.resolve(process.argv[2] || path.join(__dirname, '..', 'xintea-b2b.html')), 'utf8');
let fail = 0, n = 0;
const ok = (c, msg, info) => { n++; console.log((c ? '✅ ' : '❌ ') + msg + (info !== undefined ? '（' + info + '）' : '')); if (!c) fail++; };
const grab = (t, re) => (t.match(re) || [''])[0];
const fn = (t, name) => grab(t, new RegExp(`function ${name}\\([^)]*\\) ?\\{[\\s\\S]*?\\n\\}`));

let W = null;
try {
  W = new Function([grab(html, /const num = .*;/), grab(html, /const BOX_TYPES = [\s\S]*?\];/), grab(html, /const pendingMat = .*;/),
    fn(html, 'boxTotals'), fn(html, 'rollup')].join('\n') + '\nreturn { rollup, pendingMat: typeof pendingMat === "function" ? pendingMat : null };')();
} catch (e) { ok(false, '網頁函式載入', e.message); }

const p = { po: 'PO-0799', lines: [{ sku: 'AA00336', qty: 70 }, { sku: 'AA00338', qty: 30 }, { sku: 'AA00346', qty: 1 }] };
const b1 = { date: '2026-12-08', lines: [{ sku: 'AA00336', qty: 70 }], boxes: {} };
const b2 = { date: '2026-12-09', lines: [{ sku: 'AA00346', qty: 1 }], boxes: {} };
const b3 = { date: '2026-12-09', lines: [{ sku: 'AA00338', qty: 30 }], boxes: {}, waitMat: '提袋、小卡' };
const b4 = { date: '2026-12-12', lines: [], boxes: { M: 3 }, matDone: true };

if (W && W.pendingMat) {
  ok(W.pendingMat([b1, b2]) === '', '沒有待補料批次 → 空字串');
  ok(W.pendingMat([b1, b2, b3]) === '提袋、小卡', '最後有待補料、還沒補料完成 → 回傳缺的料');
  ok(W.pendingMat([b1, b3, b4]) === '', '補料完成之後 → 不再待補料');
  ok(W.pendingMat([b3, b4, { ...b3, waitMat: '小卡' }]) === '小卡', '補料完成後又有新的待補料 → 以最新為準');
} else ok(false, '網頁有 pendingMat');

if (W) {
  const r1 = W.rollup(p, [b1, b2, b3], false);
  ok(r1.status === 'open' && !r1.done, '全部做完但待補料 → 不結案（不入帳、工作程式不鎖單）', JSON.stringify(r1));
  ok(r1.waitMat === '提袋、小卡', 'rollup 帶出待補料內容', r1.waitMat);
  const r2 = W.rollup(p, [b1, b2, b3, b4], false);
  ok(r2.status === 'done' && r2.done.date === '2026-12-12', '補料完成 → 結案，入帳日＝補料完成那天', JSON.stringify(r2.done && r2.done.date));
  ok(r2.status === 'done' && r2.done.handling === 3, '補料完成填的箱數算進訂單處理費', r2.done && r2.done.handling);
  const r3 = W.rollup(p, [b1, b2, { ...b3, waitMat: undefined }], false);
  ok(r3.status === 'done' && r3.done.handling === 0, '沒勾待補料 → 照舊結案（箱數 0 由送出檢查擋）');
  const r4 = W.rollup(p, [b1, b3], false);
  ok(r4.status === 'open' && r4.waitMat === '提袋、小卡', '還沒全部做完但有待補料 → 未完成，仍帶出待補料');
}

// 畫面
ok(/id="fWait"/.test(html) && /id="fWaitWhat"/.test(html), '回報表單有「禮盒做完但缺料」勾選與缺什麼料欄位');
ok(/data-mat="1"/.test(html) && /補料完成，送出/.test(html), '待補料的卡片有「補料完成」');
ok(/tag mat">禮盒做完・待補料/.test(html) &&/\.tag\.mat\{/.test(html), '清單卡片有橘色「待補料」標籤');
ok(/function matWaitHtml\(/.test(html), '用料分頁列出待補料的採購單');
const sub = grab(html, /\$\('fSubmit'\)\.onclick = async \(\) => \{[\s\S]*?\n {2}\};/);
ok(/fWaitWhat/.test(sub) && /請填缺什麼料/.test(sub), '勾了待補料沒填缺什麼料 → 擋下');
ok(/matDone/.test(sub), '補料完成送出 matDone 批次');

console.log(`\n${n - fail}／${n} 通過`);
process.exit(fail ? 1 : 0);
