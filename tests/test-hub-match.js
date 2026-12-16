// UX 優化規格 P1-4（2026-12-16）：index.html 出貨比對頁在非公司電腦的提示
// 用法：node test-hub-match.js [index.html 路徑]
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const HTML = path.resolve(process.argv[2] || path.join(__dirname, '..', 'index.html'));
const html = fs.readFileSync(HTML, 'utf8');
const results = [];
const check = (name, ok, info) => { results.push(!!ok); console.log(`${ok ? '✅' : '❌'} ${name}${info ? '（' + info + '）' : ''}`); };

const ver = (html.match(/const VERSION = '(xintea-hub-[\d-]+)'/) || [])[1];
check('版本號 > xintea-hub-2026-12-08-1', ver && ver > 'xintea-hub-2026-12-08-1', ver);
const tabsSrc = html.slice(html.indexOf('const TABS'), html.indexOf('];', html.indexOf('const TABS')));
check('黃條不出現 .bat、.html 檔名', !/\.bat/.test(tabsSrc) && !/（shipment\.html）/.test(tabsSrc));
check('卡片標題「這頁只能在公司電腦開」', /這頁只能在公司電腦開/.test(html));
check('卡片說明提「出貨比對服務」', /出貨比對服務/.test(html));
check('卡片有「在新分頁開啟」與「仍要在這裡載入」', /在新分頁開啟/.test(html) && /仍要在這裡載入/.test(html));

const from = html.indexOf('/* ---- probeLocal ---- */'), to = html.indexOf('/* ---- end probeLocal ---- */');
if (from < 0 || to < 0) { check('找得到 probeLocal', false); }
else {
  const run = async (name, fetchImpl, want) => {
    const calls = [];
    const ctx = { setTimeout, clearTimeout, Promise, Error, fetch: (u, o) => { calls.push(u + (o && o.mode ? ' ' + o.mode : '')); return fetchImpl(u, o); } };
    vm.createContext(ctx); vm.runInContext(html.slice(from, to) + '\nthis.p = probeLocal;', ctx);
    const t0 = Date.now(); const got = await ctx.p('http://localhost:8080', 300);
    check(name, got === want, `got=${got} calls=${calls.join(',')} ${Date.now() - t0}ms`);
    return calls;
  };
  const ok = () => Promise.resolve({ ok: true }), fail = () => Promise.reject(new TypeError('Failed to fetch')), hang = () => new Promise(() => {});
  (async () => {
    const c1 = await run('ping 讀得到 → 連得到', (u) => /agent\/ping/.test(u) ? ok() : fail(), true);
    check('ping 讀得到就不再試第二次', c1.length === 1);
    await run('ping 讀不到、shipment.html 有回應（舊的 start-shipment.bat）→ 連得到', (u, o) => /agent\/ping/.test(u) ? fail() : o && o.mode === 'no-cors' ? Promise.resolve({ ok: false, type: 'opaque' }) : fail(), true);
    await run('兩個都失敗 → 連不到', fail, false);
    await run('兩個都沒回應（逾時）→ 連不到', hang, false);
    await run('ping 回 404（npx serve）、shipment.html 有回應 → 連得到', (u, o) => /agent\/ping/.test(u) ? Promise.resolve({ ok: false, status: 404 }) : ok(), true);
    const pass = results.filter(Boolean).length;
    console.log(pass === results.length ? `\n✅ 全部 ${pass} 項通過` : `\n❌ ${results.length - pass} 項沒過（${pass}/${results.length}）`);
    process.exit(pass === results.length ? 0 : 1);
  })();
  return;
}
const pass = results.filter(Boolean).length;
console.log(pass === results.length ? `\n✅ 全部 ${pass} 項通過` : `\n❌ ${results.length - pass} 項沒過（${pass}/${results.length}）`);
process.exit(pass === results.length ? 0 : 1);
