// xintea-b2b.html 賞味期限日期（2026-12-09 Jay）
//  製造日＝最早到貨日前一天；遇假日（週六日、國定假日、例外日放假）往前推到工作日；補班日算工作日
//  期限：天數直接加日曆天；年加到隔年同月同日（2/29 → 2/28）；分批出貨每個到貨日一組
// 用法：node test-b2b-bestbefore.js [xintea-b2b.html 路徑]
'use strict';
const fs = require('fs'), path = require('path');
const html = fs.readFileSync(path.resolve(process.argv[2] || path.join(__dirname, '..', 'xintea-b2b.html')), 'utf8');
let fail = 0;
const ok = (c, msg, info) => { console.log((c ? '✅ ' : '❌ ') + msg + (info !== undefined ? '（' + info + '）' : '')); if (!c) fail++; };
const one = (re, what) => { const m = html.match(re); if (!m) { ok(false, 'xintea-b2b.html 找不到 ' + what); return ''; } return m[0]; };
const fn = (name) => one(new RegExp(`function ${name}\\([^)]*\\)\\{[\\s\\S]*?\\n\\}`), name);
const code = [
  one(/const num = .*;/, 'num'), one(/const srcOf = .*;/, 'srcOf'), one(/const shipOf = .*;/, 'shipOf'), one(/const bbSameDay = .*;/, 'bbSameDay'),one(/const BB_DEFAULT = .*;/, 'BB_DEFAULT'),
  one(/const ymdOf = .*;/, 'ymdOf'), one(/const ymdAdd = .*;/, 'ymdAdd'), one(/const wdOf = .*;/, 'wdOf'),
  fn('bbAddYears'), fn('bbExpire'), fn('bbIsWork'), fn('bbMakeDay'), fn('bbBatches'),
].join('\n');
let F = {};
try { F = new Function(code + '\nreturn { BB_DEFAULT, ymdAdd, bbAddYears, bbExpire, bbIsWork, bbMakeDay, bbBatches };')(); }
catch (e) { ok(false, '抽出函式失敗', e.message); }
const run = (name, f) => { try { f(); } catch (e) { ok(false, name + ' 出錯', e.message); } };
const R = (F.BB_DEFAULT || {}).rules || [];

run('預設規則', () => {
  ok(R.map((r) => `${r.name}${r.n}${r.unit}`).join() === '餅乾30d,茶葉1y,蝴蝶酥60d', '預設三項：餅乾 30 天、茶葉 1 年、蝴蝶酥 60 天', JSON.stringify(R));
});

run('加日期', () => {
  ok(F.ymdAdd('2026-12-11', 30) === '2027-01-10', '12/11 + 30 天 → 2027/01/10（跨年）');
  ok(F.ymdAdd('2027-01-31', 30) === '2027-03-02', '1/31 + 30 天 → 3/2（二月小月）');
  ok(F.ymdAdd('2028-01-31', 30) === '2028-03-01', '閏年 1/31 + 30 天 → 3/1');
  ok(F.ymdAdd('2026-12-11', 60) === '2027-02-09', '12/11 + 60 天 → 2027/02/09');
  ok(F.ymdAdd('2027-03-01', -1) === '2027-02-28', '3/1 前一天 → 2/28');
  ok(F.bbAddYears('2026-12-11', 1) === '2027-12-11', '一年 → 隔年同月同日');
  ok(F.bbAddYears('2028-02-29', 1) === '2029-02-28', '2/29 加一年 → 2/28');
  ok(F.bbExpire('2026-12-14', { n: 30, unit: 'd' }) === '2027-01-13' && F.bbExpire('2026-12-14', { n: 1, unit: 'y' }) === '2027-12-14', 'bbExpire 依單位算');
});

run('工作日', () => {
  ok(F.bbIsWork('2026-12-11', {}, []) && !F.bbIsWork('2026-12-12', {}, []) && !F.bbIsWork('2026-12-13', {}, []), '沒有行事曆：週五上班、週六日放假');
  ok(!F.bbIsWork('2027-01-01', { '2027-01-01': '開國紀念日' }, []), '國定假日放假');
  ok(F.bbIsWork('2027-02-20', { '2027-02-20': false }, []), '補班的星期六算工作日');
  ok(!F.bbIsWork('2026-12-11', {}, [{ date: '2026-12-11', type: 'off' }]), '例外日「公司放假」蓋過行事曆');
  ok(F.bbIsWork('2026-12-12', { '2026-12-12': '' }, [{ date: '2026-12-12', type: 'work' }]), '例外日「要上班」蓋過行事曆');
});

run('製造日', () => {
  const a = F.bbMakeDay('2026-12-14', {}, []);
  ok(a.date === '2026-12-11' && a.moved, '12/14（一）到貨 → 12/11（五）製造，有往前推', JSON.stringify(a));
  const b = F.bbMakeDay('2026-12-15', {}, []);
  ok(b.date === '2026-12-14' && !b.moved, '12/15（二）到貨 → 12/14（一），沒有往前推', JSON.stringify(b));
  const c = F.bbMakeDay('2027-01-04', { '2027-01-01': '開國紀念日' }, []);
  ok(c.date === '2026-12-31', '1/4（一）到貨、1/1 國定假日 → 12/31（四）', c.date);
  const d = F.bbMakeDay('2027-02-22', { '2027-02-20': false }, []);
  ok(d.date === '2027-02-20', '2/22（一）到貨、2/20（六）補班 → 2/20', d.date);
  const e = F.bbMakeDay('2026-12-14', {}, [{ date: '2026-12-11', type: 'off' }]);
  ok(e.date === '2026-12-10', '例外日 12/11 公司放假 → 12/10', e.date);
});

run('每批一組', () => {
  const p = { src: [{ earliest: '2026-12-14' }, { earliest: '2026-12-15' }, { earliest: '2026-12-14' }, { earliest: '' }] };
  const bs = F.bbBatches(p, R, {}, [], { 2026: true, 2027: true });
  ok(bs.length === 2 && bs[0].arrive === '2026-12-14' && bs[1].arrive === '2026-12-15', '兩個不同到貨日 → 兩組（相同的合併、空白略過）', JSON.stringify(bs.map((b) => b.arrive)));
  ok(bs[0].make === '2026-12-11' && bs[0].items.map((i) => i.date).join() === '2027-01-10,2027-12-11,2027-02-09', '12/14 到貨：餅乾 2027/01/10、茶葉 2027/12/11、蝴蝶酥 2027/02/09', JSON.stringify(bs[0].items));
  ok(!bs[0].warn, '行事曆有這一年 → 不警告');
  const w = F.bbBatches(p, R, {}, [], { 2027: true });
  ok(w[0].warn, '行事曆沒有 2026 年 → 警告「假日表讀不到」');
  ok(F.bbBatches({}, R, {}, [], {}).length === 0, '沒有到貨日 → 空陣列');
  const custom = F.bbBatches({ src: [{ earliest: '2026-12-15' }] }, [{ name: '鳳梨酥', n: 45, unit: 'd' }], {}, [], { 2026: true, 2027: true });
  ok(custom[0].items.length === 1 && custom[0].items[0].name === '鳳梨酥' && custom[0].items[0].date === '2027-01-28', '新增的規則照設定算', JSON.stringify(custom[0].items));
});

run('LALA 專車當天出貨（2026-12-17 PO-0811 蓋錯）', () => {
  const lala = { src: [{ earliest: '2026-12-22' }], ship: [{ no: '心茶配送單-20261208-2', method: 'Lalamove/專車' }] };
  const a = F.bbBatches(lala, R, {}, [], { 2026: true, 2027: true });
  ok(a[0].make === '2026-12-22' && a[0].sameDay, 'Lalamove/專車 12/22 到貨 → 製造日 12/22（當天）', JSON.stringify(a[0]));
  ok(a[0].items[0].date === '2027-01-21', '餅乾 2027/01/21', a[0].items[0].date);
  const cat = { src: [{ earliest: '2026-12-22' }], ship: [{ method: '黑貓宅配 by 每箱' }] };
  ok(F.bbBatches(cat, R, {}, [], { 2026: true, 2027: true })[0].make === '2026-12-21', '黑貓 12/22 到貨 → 12/21（前一天）');
  const none = F.bbBatches({ src: [{ earliest: '2026-12-22' }] }, R, {}, [], { 2026: true, 2027: true })[0];
  ok(none.make === '2026-12-21' && none.methodUnknown, '還沒查到配送單 → 照前一天算，標示物流方式未知', JSON.stringify(none));
  const sat = F.bbBatches({ src: [{ earliest: '2026-12-26' }], ship: [{ method: 'Lalamove' }] }, R, {}, [], { 2026: true, 2027: true })[0];
  ok(sat.make === '2026-12-25' && sat.moved, 'Lalamove 週六 12/26 到貨 → 往前推到 12/25（五）', JSON.stringify(sat));
  const mix = F.bbBatches({ src: [{ earliest: '2026-12-22' }], ship: [{ method: 'Lalamove' }, { method: '黑貓宅配' }] }, R, {}, [], { 2026: true, 2027: true })[0];
  ok(mix.mixed && mix.make === '2026-12-21', '同張有 LALA 也有黑貓 → 照前一天算並警告', JSON.stringify(mix));
});

run('跟配送大表比對（2026-12-17 出廠日檢查點）', () => {
  const Y = { 2026: true, 2027: true };
  const good = F.bbBatches({ src: [{ earliest: '2026-12-22' }], ship: [{ no: '心茶配送單-20261208-2', method: 'Lalamove/專車', arrive: '2026-12-22', estOut: '2026-12-22' }] }, R, {}, [], Y)[0];
  ok(good.checks.length === 0, '配送大表到貨日、推估出廠日都對得上 → 沒有警告', JSON.stringify(good.checks));
  const est = F.bbBatches({ src: [{ earliest: '2026-12-22' }], ship: [{ no: '心茶配送單-20261208-2', method: '黑貓宅配 by 每箱', arrive: '2026-12-22', estOut: '2026-12-18' }] }, R, {}, [], Y)[0];
  ok(est.checks.length === 1 && /推估出廠 12\/18/.test(est.checks[0]) && /12\/21/.test(est.checks[0]), '推估出廠 12/18、我們算 12/21 → 警告', JSON.stringify(est.checks));
  const wk = F.bbBatches({ src: [{ earliest: '2026-12-21' }], ship: [{ no: 'A', method: '黑貓宅配', arrive: '2026-12-21', estOut: '2026-12-18' }] }, R, {}, [], Y)[0];
  ok(wk.checks.length === 0, '週一到貨、宅配推估出廠週五 12/18 → 跟往前推的製造日一樣，不警告', JSON.stringify(wk.checks));
  const arr = F.bbBatches({ src: [{ earliest: '2026-12-22' }], ship: [{ no: 'B', method: '黑貓宅配', arrive: '2026-12-20', estOut: '' }] }, R, {}, [], Y)[0];
  ok(arr.checks.length === 1 && /配送大表到貨 12\/20/.test(arr.checks[0]) && /生產單 12\/22/.test(arr.checks[0]), '配送大表到貨日和生產單不同 → 警告（以生產單為準）', JSON.stringify(arr.checks));
  const old = F.bbBatches({ src: [{ earliest: '2026-12-22' }], ship: [{ no: 'C', method: '黑貓宅配' }] }, R, {}, [], Y)[0];
  ok(old.checks.length === 0, '舊資料沒有 arrive／estOut → 不警告');
  const two = F.bbBatches({ src: [{ earliest: '2026-12-15' }, { earliest: '2026-12-22' }], ship: [{ no: 'D', method: 'Lalamove', arrive: '2026-12-22', estOut: '2026-12-22' }, { no: 'E', method: '黑貓宅配', arrive: '2026-12-15', estOut: '2026-12-14' }] }, R, {}, [], Y);
  ok(two[0].make === '2026-12-14' && two[1].make === '2026-12-22' && !two[0].checks.length && !two[1].checks.length, '分批：每批只看自己到貨日的配送單（12/15 黑貓、12/22 LALA）', JSON.stringify(two.map((b) => [b.make, b.checks])));
});

run('同一張配送單有好幾列（2026-12-17 PO-0811 實際資料）', () => {
  const Y = { 2026: true, 2027: true };
  const p = { src: [{ earliest: '2026-12-22' }], ship: [{ no: '心茶配送單-20261208-2', method: 'Lalamove/專車', arrive: '2026-12-21', estOut: '2026-12-18',
    rows: [{ way: '黑貓宅配 by 每箱', arrive: '2026-12-21', estOut: '2026-12-18' }, { way: 'Lalamove/專車', arrive: '2026-12-22', estOut: '2026-12-22' }] }] };
  const b = F.bbBatches(p, R, {}, [], Y)[0];
  ok(b.mixed && !b.sameDay && b.make === '2026-12-21', '一列黑貓、一列 LALA → 混合，照前一天 12/21 算', JSON.stringify([b.mixed, b.make, b.methods]));
  ok(b.checks.length === 1 && /黑貓/.test(b.checks[0]) && /到貨 12\/21/.test(b.checks[0]), '只警告對不上的那一列（黑貓 12/21），LALA 12/22 那列對得上', JSON.stringify(b.checks));
});

// 畫面與設定
ok(/b\.checks/.test(html.slice(html.indexOf('function bbHtml'), html.indexOf('function bbHtml') + 1500)), '賞味期限區塊顯示比對警告');
ok(/bbMethodHtml\(p\)/.test(html.slice(html.indexOf('function itemHtml'), html.indexOf('function shipHtml'))), '清單卡片外面顯示物流方式');
ok(/bbHtml\(p\)/.test(html.slice(html.indexOf('function itemHtml'), html.indexOf('function shipHtml'))), '清單卡片顯示賞味期限');
ok(/賞味期限（蓋章用）[\s\S]{0,200}bbHtml\(p\)/.test(html), '明細頁顯示賞味期限');
ok(/賞味期限設定/.test(html) && /BB_DOC = \{col:'xintea_b2b_settings', doc:'bestBefore'\}/.test(html), '管理分頁有「賞味期限設定」，存在 xintea_b2b_settings/bestBefore');
ok(/collection\('hub_settings'\)\.doc\('global'\)/.test(html) && /\.admins\b/.test(html) && !/superAdmins/.test(html), '管理員讀 hub_settings/global.admins');
ok(/假日表讀不到，請自行確認/.test(html), '讀不到行事曆會提示');
ok(!/toISOString\(\)\.slice\(0,\s*10\)[^\n]*ymd/.test(html), '日期加減不用 toISOString');
const ver = (html.match(/const APP_VERSION = '(v[\d-]+)'/) || [])[1];
ok(ver && ver > 'v2026-12-08-1', '版本號有更新', ver);

console.log(fail ? `\n❌ ${fail} 項失敗` : '\n✅ 全部通過');
process.exit(fail ? 1 : 0);
