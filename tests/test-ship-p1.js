// UX 優化規格 P1（2026-12-16）：xintea-ship.html 步驟條、試跑醒目、同一天第二次提醒時段
// 用法：node test-ship-p1.js [xintea-ship.html 路徑]
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const HTML = path.resolve(process.argv[2] || path.join(__dirname, '..', 'xintea-ship.html'));
const html = fs.readFileSync(HTML, 'utf8');
const results = [];
const check = (name, ok, info) => { results.push(!!ok); console.log(`${ok ? '✅' : '❌'} ${name}${info ? '（' + info + '）' : ''}`); };

const ver = (html.match(/const VERSION = '(xintea-ship-[\d-]+)'/) || [])[1];
check('版本號 > xintea-ship-2026-12-16-1', ver && ver > 'xintea-ship-2026-12-16-1', ver);

// ---- 不能動的東西 ----
check('設定邏輯沒變：editable', html.includes("const editable = !!user && (isAdmin() || !(S.admins || []).length);"));
check('設定邏輯沒變：isAdmin／can', html.includes("const isAdmin = () => !!user && (S.admins || []).map((x) => x.toLowerCase()).includes(user.email.toLowerCase());")
  && html.includes("const can = (gate) => !!user && ((S.gates || {})[gate] !== 'admin' || isAdmin());"));
check('設定存檔格式沒變', html.includes("doc('_settings').set({ admins, gates, updatedAt: new Date().toISOString(), updatedBy: user.email })"));
check('送出格式沒變：b2cStart', html.includes("addJob({ type: 'b2cStart', label, windowDays, dryRun: dry, hctDate: hctDate || null, mmdd: md(t), shipFrom, shipTo })"));
check('送出格式沒變：b2cShip', html.includes("addJob(Object.assign({ type: 'b2cShip', mmdd, dryRun: dry, retryOnly }, pick ? { parent: pick.id } : {}))"));

// ---- 頁面結構 ----
check('P1-1 ①② 卡片有靜態步驟條', /id="steps1"/.test(html) && /id="steps2"/.test(html));
check('P1-1 原本說明收進「ⓘ 這段在做什麼」', (html.match(/<summary>ⓘ 這段在做什麼<\/summary>/g) || []).length === 2);
check('P1-2 ①② 卡片有 id 與試跑標籤', /id="card1"/.test(html) && /id="card2"/.test(html) && /id="dryTag1"/.test(html) && /id="dryTag2"/.test(html));
check('P1-2 按鈕文字跟著變', /【試跑】出貨開始/.test(html) && /【試跑】開始第 2 段/.test(html));
check('P1-3 時段旁有提醒欄', /id="err_label"/.test(html));
check('P1-1 紀錄卡片用 stepBar', /function stepBar\(/.test(html) && /stepBar\(stepsView1\(j\)\)/.test(html) && /stepBar\(stepsView2\(j\)\)/.test(html));

// ---- 純函式 ----
const from = html.indexOf('/* ---- P1 UX 純函式 ---- */'), to = html.indexOf('/* ---- end P1 UX ---- */');
if (from < 0 || to < 0) { check('找得到 P1 UX 純函式區', false); }
else {
  const ctx = {}; vm.createContext(ctx);
  vm.runInContext(html.slice(from, to) + '\nthis.v1 = stepsView1; this.v2 = stepsView2; this.sd = sameDayRuns; this.lw = labelWarn;', ctx);
  const st = (cells) => cells.map((c) => c.name + ':' + c.state).join(' | ');
  const get = (cells, n) => cells.find((c) => c.name === n) || {};

  // stepsView1
  let c = ctx.v1({ status: 'queued' });
  check('第 1 段排隊中：8 格都還沒跑（沒有重拋單）', c.length === 8 && c.every((x) => x.state === 'todo') && !get(c, '重拋單').name, st(c));
  c = ctx.v1({ status: 'running', partial: { step: '禮盒增加數', steps: { 'BPM 總表': { ok: true } } } });
  check('第 1 段執行中：總表完成、禮盒進行中、後面還沒跑', get(c, 'BPM 總表').state === 'ok' && get(c, '禮盒增加數').state === 'run' && get(c, '整單').state === 'todo', st(c));
  c = ctx.v1({ status: 'running', partial: { step: '新竹上傳＋託運單', steps: { 'BPM 總表': { ok: true }, '新竹上傳＋託運單': { ok: false, uploaded: true, error: '已上傳，託運單還沒好' } } } });
  check('新竹上傳中途的暫存失敗 → 仍算進行中', get(c, '新竹上傳＋託運單').state === 'run', st(c));
  c = ctx.v1({ status: 'done', result: { step: '完成', steps: { 'BPM 總表': { ok: true }, '禮盒增加數': { ok: true }, 'SG 採購單': { ok: false, error: 'SG 登入失敗' }, 'BPM 物流表': { ok: true }, '批次確認': { ok: true }, '整單': { ok: true }, '新竹上傳＋託運單': { ok: false, error: '驗證碼錯' }, 'Drive 訂單明細／託運單': { ok: true } } } });
  const sg = get(c, 'SG 採購單'), hct = get(c, '新竹上傳＋託運單');
  check('optional 失敗 → ⚠️ 沒完成但後面照跑', sg.state === 'warn' && hct.state === 'warn', st(c));
  check('SG 採購單失敗的下一步：重跑禮盒＋採購單', /重跑禮盒＋採購單/.test(sg.next || ''), sg.next);
  check('新竹失敗的下一步：補上傳新竹', /補上傳新竹/.test(hct.next || ''), hct.next);
  check('失敗格帶錯誤訊息', hct.note === '驗證碼錯', hct.note);
  c = ctx.v1({ status: 'done', result: { steps: { 'BPM 總表': { ok: true }, '禮盒增加數': { ok: true }, 'SG 採購單': { ok: true }, 'BPM 物流表': { ok: true }, 'Drive 訂單明細／託運單': { ok: false, error: 'x' } } } });
  check('完成但沒做的步驟 → ➖ 這次不用做', get(c, '整單').state === 'skip' && get(c, '新竹上傳＋託運單').state === 'skip', st(c));
  check('Drive 失敗的下一步：再抓 Drive＋先 OCR', /再抓 Drive＋先 OCR/.test(get(c, 'Drive 訂單明細／託運單').next || ''));
  c = ctx.v1({ status: 'error', error: '找不到總表', partial: { step: '整單', steps: { 'BPM 總表': { ok: true }, '禮盒增加數': { ok: true }, 'BPM 物流表': { ok: true }, '批次確認': { ok: true }, '整單': { ok: false, error: 'Excel 打不開' } } } });
  check('必要步驟失敗 → ❌ 整個停住，下一步截圖給 Jay，後面還沒跑', get(c, '整單').state === 'fail' && /截圖給 Jay/.test(get(c, '整單').next || '') && get(c, '新竹上傳＋託運單').state === 'todo', st(c));
  c = ctx.v1({ status: 'done', result: { steps: { '重拋單': { ok: true }, 'BPM 總表': { ok: true } } } });
  check('有做重拋單才多一格，位置在物流表之後', c.length === 9 && c[4].name === '重拋單', st(c));
  c = ctx.v1({ status: 'done', dryRun: true, result: { steps: { 'BPM 總表': { ok: true }, '禮盒增加數': { ok: true, dryRun: true } } } });
  check('試跑沒建採購單 → ➖', get(c, 'SG 採購單').state === 'skip', st(c));
  c = ctx.v1({ status: 'done', only: 'hct', result: { steps: { '新竹上傳＋託運單': { ok: true } } } });
  check('補上傳新竹只顯示一格', c.length === 1 && c[0].state === 'ok', st(c));
  c = ctx.v1({ status: 'done', only: 'giftbox', result: { steps: { '禮盒增加數': { ok: true }, 'SG 採購單': { ok: true } } } });
  check('重跑禮盒只顯示總表（沿用）＋禮盒＋採購單', c.length === 3 && c[0].state === 'skip' && c[2].state === 'ok', st(c));
  c = ctx.v1({ status: 'done', result: { steps: { '批次確認': { ok: true, skipped: true, by: '小明' } } } });
  check('批次確認選「不確認，繼續」→ 算完成', get(c, '批次確認').state === 'ok', st(c));

  // stepsView2
  c = ctx.v2({ status: 'queued' });
  check('第 2 段 6 格', c.length === 6 && c.map((x) => x.name).join('/') === 'SG 入庫/SG出 上傳/拆可出貨・無庫存/Drive 補抓＋託運單裁切/比對/產生列印檔', c.map((x) => x.name).join('/'));
  check('排隊中都還沒跑', c.every((x) => x.state === 'todo'));
  c = ctx.v2({ status: 'running', partial: { stockIn: {}, uploads: [] } });
  check('執行中：做完的 ✅、下一格進行中', get(c, 'SG 入庫').state === 'ok' && get(c, 'SG出 上傳').state === 'ok' && get(c, '拆可出貨・無庫存').state === 'run' && get(c, '比對').state === 'todo', st(c));
  c = ctx.v2({ status: 'error', error: 'SG 上傳失敗', partial: { stockIn: {} } });
  check('失敗：卡住那格 ❌＋錯誤＋截圖給 Jay', get(c, 'SG出 上傳').state === 'fail' && get(c, 'SG出 上傳').note === 'SG 上傳失敗' && /截圖給 Jay/.test(get(c, 'SG出 上傳').next) && get(c, '拆可出貨・無庫存').state === 'todo', st(c));
  c = ctx.v2({ status: 'done', result: { stockIn: {}, uploads: [], split: {}, drive: { error: 'Drive 逾時' }, pdfs: {}, shipment: { ok: false, stoppedAt: '② 人工比對' }, step: '需要 Jay 確認' } });
  check('Drive 補抓失敗 → 託運單格 ⚠️', get(c, 'Drive 補抓＋託運單裁切').state === 'warn', st(c));
  check('比對沒過 → ❌，下一步寫停在哪', get(c, '比對').state === 'fail' && /到出貨比對頁處理：停在 ② 人工比對/.test(get(c, '比對').next || ''), get(c, '比對').next);
  check('比對沒過 → 列印檔 ⬜', get(c, '產生列印檔').state === 'todo', st(c));
  c = ctx.v2({ status: 'done', dryRun: true, result: { stockIn: {}, uploads: [], step: '試跑結束' } });
  check('試跑：上傳之後都 ➖', get(c, '拆可出貨・無庫存').state === 'skip' && get(c, '產生列印檔').state === 'skip', st(c));
  c = ctx.v2({ status: 'done', result: { stockIn: {}, uploads: [], split: {}, drive: {}, pdfs: {}, shipment: { ok: true }, printPlan: [] } });
  check('全部完成', c.every((x) => x.state === 'ok'), st(c));

  // sameDayRuns(jobs, nowMs, todayMmdd, shipFrom, shipTo)
  const NOW = Date.parse('2026-12-16T06:00:00Z'), ago = (h) => new Date(NOW - h * 3600e3).toISOString();
  const S = (id, o) => Object.assign({ id, type: 'b2cStart', status: 'done', label: '', mmdd: '1216', createdAt: ago(3) }, o);
  check('沒有紀錄 → 沒跑過', ctx.sd([], NOW, '1216', '2026-12-16', '2026-12-16').length === 0);
  check('今天資料夾已有一次正式 → 跑過', ctx.sd([S('a')], NOW, '1216', '2026-12-16', '2026-12-16').length === 1);
  check('失敗、試跑、重跑禮盒、補新竹、取消都不算', ctx.sd([S('e', { status: 'error' }), S('d', { dryRun: true }), S('g', { only: 'giftbox' }), S('h', { only: 'hct' }), S('c', { status: 'cancelled' })], NOW, '1216', '2026-12-16', '2026-12-16').length === 0);
  check('出廠日重疊（資料夾用出廠日命名）→ 跑過', ctx.sd([S('b', { mmdd: '1218', result: { mmdd: '1218', shipDate: '2026-12-18' } })], NOW, '1216', '2026-12-16', '2026-12-20').length === 1);
  check('出廠日不重疊 → 沒跑過', ctx.sd([S('b', { mmdd: '1218', result: { mmdd: '1218', shipDate: '2026-12-18' } })], NOW, '1216', '2026-12-16', '2026-12-17').length === 0);
  check('排隊中用它選的從～到判斷重疊', ctx.sd([S('q', { status: 'queued', mmdd: '1215', shipFrom: '2026-12-17', shipTo: '2026-12-19' })], NOW, '1216', '2026-12-18', '2026-12-18').length === 1);
  check('去年同一天的資料夾不算', ctx.sd([S('o', { createdAt: ago(24 * 365) })], NOW, '1216', '2026-12-10', '2026-12-10').length === 0);

  // labelWarn(runs, label, dry) → { block, warn }
  const runs = [S('a', { label: '上午' })];
  let w = ctx.lw(runs, '', false);
  check('跑過＋一天一次 → 擋下', /今天已跑過一次，請選上午／中午／下午/.test(w.block || ''), w.block);
  w = ctx.lw(runs, '', true);
  check('試跑不擋', !w.block);
  w = ctx.lw(runs, '上午', false);
  check('時段重複 → 只提醒不擋', !w.block && /今天已經有一次「上午」了/.test(w.warn || ''), w.warn);
  w = ctx.lw(runs, '下午', false);
  check('換別的時段 → 不提醒', !w.block && !w.warn);
  w = ctx.lw([], '', false);
  check('沒跑過 → 不提醒', !w.block && !w.warn);
}

const pass = results.filter(Boolean).length;
console.log(pass === results.length ? `\n✅ 全部 ${pass} 項通過` : `\n❌ ${results.length - pass} 項沒過（${pass}/${results.length}）`);
process.exit(pass === results.length ? 0 : 1);
