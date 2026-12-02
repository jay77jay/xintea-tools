// 規格 19-4（Jay 2026-12-02）：搜尋新訂單預覽裡「之前刪除過」的單預設不勾，要人工勾選才建立
// 用法：node test-b2b-voided-uncheck.js [xintea-b2b.html 路徑]
'use strict';
const fs = require('fs'), path = require('path');
const html = fs.readFileSync(path.resolve(process.argv[2] || path.join(__dirname, '..', 'xintea-b2b.html')), 'utf8');
let fail = 0;
const ok = (c, msg, info) => { console.log((c ? '✅ ' : '❌ ') + msg + (info ? '（' + info + '）' : '')); if (!c) fail++; };
const m = html.match(/function applyPick\([^)]*\) ?\{[\s\S]*?\n\}/);
ok(!!m, '回報頁有 applyPick');
let F = null; try { F = m && new Function(m[0] + '\nreturn applyPick;')(); } catch (e) { ok(false, 'applyPick 載入失敗', e.message); }
const PD = [
  { prodNos: ['20261201-9'], missing: [] },
  { prodNos: ['20261029-4'], missing: ['ship'], voidedBefore: ['⚠ 之前刪除過：20261029-4（PO-0786 12/2 Yi-Fen Su 不保留）'] },
  { prodNos: ['20261019-2'], trial: true },
  { prodNos: ['20261102-1'], noItem: ['AA00999'] },
  { prodNos: ['20261103-1', '20261103-2'], missing: [] },
];
if (F) {
  const a = F(PD, []);
  ok(a.ok.length === 3, '可建立的（排除試抓、SG 找不到品項）3 張', a.ok.length);
  ok(a.prodNos.join() === '20261201-9,20261103-1,20261103-2', '預設不勾：之前刪除過的不送出', a.prodNos.join());
  ok(a.pick.length === 2 && a.missing === 0, '確認建立 2 張、缺單據 0', `${a.pick.length}/${a.missing}`);
  const b = F(PD, [1]);
  ok(b.prodNos.includes('20261029-4') && b.pick.length === 3 && b.missing === 1, '勾選後才一起建立', b.prodNos.join());
  ok(F([PD[1]], []).pick.length === 0, '只有之前刪除過的、沒勾 → 0 張');
  ok(F(undefined, []).ok.length === 0, '沒有 plannedData 不報錯');
}
ok(/class="vbChk"/.test(html), '之前刪除過的單有勾選框');
ok(!/class="vbChk"[^>]*checked/.test(html), '勾選框預設不勾');
ok(/applyPick\(/.test(html.slice(html.indexOf("const ap = $('jbApply')") - 200, html.indexOf("const ap = $('jbApply')") + 2500)), '確認建立按鈕用 applyPick 決定送哪些');
const ver = (html.match(/const APP_VERSION = '(v[\d-]+)'/) || [])[1];
ok(ver && ver > 'v2026-12-02-1', '版本號有更新', ver);
console.log(fail ? `\n❌ ${fail} 項失敗` : '\n✅ 全部通過');
process.exit(fail ? 1 : 0);
