// UX 優化規格 P0-1（2026-12-16）：xintea-b2b.html 沒登入時點分頁，只顯示登入卡片，不顯示「0 張」「已同步」之類的假結果
// 用法：node test-b2b-login-guard.js [xintea-b2b.html 路徑]
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const HTML = path.resolve(process.argv[2] || path.join(__dirname, '..', 'xintea-b2b.html'));
const html = fs.readFileSync(HTML, 'utf8');
const results = [];
const check = (name, ok, info) => { results.push(!!ok); console.log(`${ok ? '✅' : '❌'} ${name}${info ? '（' + info + '）' : ''}`); };

const ver = (html.match(/const APP_VERSION = '(v[\d-]+)'/) || [])[1];
check('版本號 > v2026-12-09-5', ver && ver > 'v2026-12-09-5', ver);

// 把 route() 抽出來，用假的 DOM 跑：沒登入時四個分頁都不能 render
const from = html.indexOf('function route(){'), to = html.indexOf('\n}', from) + 2;
if (from < 0) { check('找得到 route()', false); }
else {
  const cls = () => { const s = new Set(['hidden']); return { add: (c) => s.add(c), remove: (c) => s.delete(c), toggle: (c, on) => on ? s.add(c) : s.delete(c), has: (c) => s.has(c) }; };
  const els = {}; ['login', 'v-report', 'v-mat', 'v-month', 'v-admin'].forEach((id) => els[id] = { classList: cls() });
  const rendered = [];
  const ctx = {
    $: (id) => els[id], document: { querySelectorAll: () => [] }, location: { search: '' }, URLSearchParams,
    hideViews: () => ['report', 'mat', 'month', 'admin'].forEach((v) => els['v-' + v].classList.add('hidden')),
    renderList: () => rendered.push('report'), openForm: () => rendered.push('form'), renderMat: () => rendered.push('mat'),
    renderMonth: () => rendered.push('month'), renderAdmin: () => rendered.push('admin'), normPo: (x) => x,
    DEMO: false, user: null, VIEW: 'report', REPORT_SEEN: false,
  };
  vm.createContext(ctx);
  vm.runInContext(html.slice(from, to), ctx);
  for (const v of ['report', 'mat', 'month', 'admin']) {
    rendered.length = 0; ctx.VIEW = v; ctx.route();
    const shown = ['report', 'mat', 'month', 'admin'].filter((x) => !els['v-' + x].classList.has('hidden'));
    check(`沒登入點「${v}」：不 render、資料區全隱藏、登入卡片在`, !rendered.length && !shown.length && !els.login.classList.has('hidden'), `render=${rendered} shown=${shown}`);
  }
  ctx.user = { email: 'a@b' }; rendered.length = 0; ctx.VIEW = 'admin'; ctx.route();
  check('登入後：帶到剛剛點的那一頁', rendered.join() === 'admin' && !els['v-admin'].classList.has('hidden'), rendered.join());
  ctx.user = null; ctx.DEMO = true; rendered.length = 0; ctx.VIEW = 'mat'; ctx.route();
  check('試用模式不受影響', rendered.join() === 'mat', rendered.join());
}

const pass = results.filter(Boolean).length;
console.log(pass === results.length ? `\n✅ 全部 ${pass} 項通過` : `\n❌ ${results.length - pass} 項沒過（${pass}/${results.length}）`);
process.exit(pass === results.length ? 0 : 1);
