// 心茶產能燈號的計算（2026-12-28）。index.html 載入；tests/test-load-calc.js 測試。純函式，不讀寫任何資料。
// 規則寫在 b2b-worker-jobs.md 第 38 節。
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.LoadCalc = make(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const DEFAULTS = { hours: 6, perHour: 17, days: {} };                 // 一個人一天做幾小時、1 小時做幾盒（Melvin 2026-12-29 的平均）、單獨改的日子
  const HOLIDAYS = { '2026-12-25': 0, '2027-01-01': 0 };                // 內建休假；其他假日在設定裡加
  const DAY_START = 9, DAY_END = 18;                                    // 今天剩多少工時：照 9:00～18:00 的比例
  const STALE_MIN = 30;
  const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
  const r1 = (v) => Math.round(v * 10) / 10;
  const tw = (ms) => { const d = new Date(ms + 8 * 3600e3); return { date: d.toISOString().slice(0, 10), hour: d.getUTCHours() + d.getUTCMinutes() / 60 }; };   // 已先加 8 小時，取到的是台灣日期
  const addDays = (ymd, n) => new Date(Date.parse(ymd + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
  const dow = (ymd) => new Date(ymd + 'T00:00:00Z').getUTCDay();
  const isYmd = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '') && !isNaN(Date.parse(s));
  const maxD = (a, b) => (a > b ? a : b);

  function calendar(settings) {
    const s = Object.assign({}, DEFAULTS, settings), days = Object.assign({}, HOLIDAYS, s.days);
    const hours = (d) => (d in days ? num(days[d]) : dow(d) % 6 === 0 ? 0 : num(s.hours));
    const onOrAfter = (d) => { let x = d; for (let i = 0; i < 60; i++) { if (hours(x) > 0) return x; x = addDays(x, 1); } return d; };
    const prev = (d) => { let x = d; for (let i = 0; i < 60; i++) { x = addDays(x, -1); if (hours(x) > 0) return x; } return addDays(d, -1); };
    return { hours, prev, onOrAfter };
  }
  /** 「到貨區間 1/5(二) - 1/11(一)」→ 第一天；沒寫年份，取離 near 最近的那一年 */
  function windowStart(text, near) {
    const m = String(text || '').match(/(\d{1,2})\/(\d{1,2})/);
    if (!m || !isYmd(near)) return '';
    const c = [-1, 0, 1].map((k) => `${+near.slice(0, 4) + k}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`).filter(isYmd);
    return c.sort((a, b) => Math.abs(Date.parse(a) - Date.parse(near)) - Math.abs(Date.parse(b) - Date.parse(near)))[0] || '';
  }
  /* 短品名：盒型＋幾入（天地盒 12入）。同盒型同入數有好幾款時才補差別（茶點款、顏色…），還分不出來就補料號，避免做錯款 */
  function nameParts(sku, name) {
    let s = String(name || '').trim(); if (!s) return { base: sku, more: [] };
    let head = ''; for (let m; (m = s.match(/^(《[^》]*》|【停用】)_?\s*/));) { head = m[1]; s = s.slice(m[0].length); }
    let m = s.match(/^茶葉.*?-\s*(.+?)\s*【\s*(\d+克)/); if (m) return { base: `${m[1]}茶葉 ${m[2]}`, more: [] };
    m = s.match(/^【\s*(.+?)\s*】\s*(.*?)[_\s]*(\d+)入/); if (m) return { base: `${m[1]} ${m[2]} ${m[3]}入`.replace(/\s+/g, ' '), more: [] };
    const seg = s.split('_').map((x) => x.trim()).filter(Boolean), box = seg.find((x) => /盒/.test(x) && !/\d盒/.test(x));
    if (!box) return { base: s.length > 18 ? s.slice(0, 18) + '…' : s, more: [] };
    const lead = seg.map((x) => x.match(/^(\d+)盒?入/)).filter(Boolean)[0], all = [...s.matchAll(/(\d+)盒?入/g)], n = lead ? lead[1] : all.length ? all[all.length - 1][1] : '';
    const more = seg.filter((x) => x !== box && !/xiincha/i.test(x)).map((x) => x.replace(/^(\d+)盒?入/, '').replace(/([款組選])\d+入$/, '$1').trim()).filter(Boolean);
    const odd = n ? '' : (seg.find((x) => /試吃|空盒/.test(x)) || '');   // 沒有入數的：寫明是試吃品或空盒
    return { base: box.replace('禮盒', '盒') + (n ? ` ${n}入` : odd ? ` ${odd}` : ''), more: more.concat(head.replace(/[《》]/g, '')).filter(Boolean) };
  }
  function shortNames(list) {
    const p = {}; (list || []).forEach((x) => { if (x && x.sku && !(x.sku in p)) p[x.sku] = nameParts(x.sku, x.name); });
    const out = {};
    Object.keys(p).forEach((k) => {
      let rivals = Object.keys(p).filter((o) => o !== k && p[o].base === p[k].base); const add = [];
      for (const d of p[k].more) { if (!rivals.length) break; const rest = rivals.filter((o) => p[o].more.includes(d)); if (rest.length < rivals.length) { add.push(d); rivals = rest; } }
      if (rivals.length) add.push(k);
      out[k] = p[k].base + (add.length ? `（${add.join('・')}）` : '');
    });
    return out;
  }
  const mondayOnOrAfter = (d) => addDays(d, (8 - dow(d)) % 7);
  /** 沒有到貨區間：跟著週一那一輪；週一當天（或之後）才新增、或過了週一沒做完 → 下一輪 */
  function softDue(ship, added, cal, today) {
    let mon = mondayOnOrAfter(ship || today);
    if (added && added >= mon) mon = mondayOnOrAfter(addDays(added, 1));
    if (mon < today) mon = mondayOnOrAfter(today);
    const out = cal.hours(mon) > 0 ? mon : cal.prev(mon);
    return { ship: out, due: maxD(cal.prev(out), today), hard: false };
  }
  /** 最早可出廠日比新增日早半年以上＝年份打錯（1 月的單常打成去年），加一年 */
  const fixYear = (o) => { const a = String(o.added || '').slice(0, 10); return isYmd(o.ship) && isYmd(a) && o.ship < addDays(a, -180) ? Object.assign({}, o, { ship: +o.ship.slice(0, 4) + 1 + o.ship.slice(4) }) : o; };
  /** 一筆 B2C 訂單 → 哪天寄、哪天前做完、是不是硬期限 */
  function dueOf(o, cal, today) {
    const added = String(o.added || '').slice(0, 10), first = o.win ? windowStart(o.win, o.ship || added || today) : '';
    if (!first) return Object.assign(softDue(o.ship, added, cal, today), { bad: !!o.win });
    const ship = isYmd(o.ship) ? cal.onOrAfter(o.ship) : cal.prev(first);   // 直接照最早可出廠日寄（Jay 2026-12-29）；沒填才用區間第一天的前一個工作天
    return { ship, due: maxD(maxD(cal.prev(ship), added && added <= ship ? added : ''), today), hard: true, first };
  }

  const isLate = (ship, today, over) => ship < today || (ship === today && over);   // 過了該寄出的日子（當天下班後也算）
  // base＝從哪天開始算還能做：上班時間內是今天，下班後或休假日是下一個工作天
  function b2cItems(b2c, cal, today, base, over, warnings) {
    const items = [], left = {};
    (b2c.pos || []).forEach((p) => (p.items || []).forEach((i) => { const n = Math.max(0, num(i.qty) - num(i.rec)); if (n) left[i.sku] = (left[i.sku] || 0) + n; }));
    const snap = b2c.snapAt ? Date.parse(b2c.snapAt) : 0;
    const inPo = (o) => (!b2c.shipTo || o.permit <= b2c.shipTo) && !(snap && Date.parse(String(o.added).replace(' ', 'T') + '+08:00') > snap);
    const orders = (b2c.orders || []).map((o) => Object.assign({ o, issued: inPo(o) }, dueOf(o, cal, base)));
    const sum = (f) => orders.filter(f).reduce((a, x) => a + num(x.o.qty), 0);
    const bad = [...new Set(orders.filter((x) => x.bad).map((x) => x.o.win))];
    if (bad.length) warnings.push(`到貨區間讀不懂，先當成沒有區間（${sum((x) => x.bad)} 盒）：${bad.join('、')}`);
    const push = (x, qty, issued) => items.push({ kind: 'b2c', sku: x.o.sku, qty, ship: x.ship, due: x.due, hard: x.hard, win: x.hard ? x.o.win : '', factory: x.o.ship, issued, late: x.hard && isLate(x.ship, today, over) });
    // 做完的先算給寄出日最早的（同一天先算有到貨區間的），所以還沒做的從最晚的開始放
    orders.filter((x) => x.issued).sort((a, b) => (a.ship < b.ship ? 1 : a.ship > b.ship ? -1 : a.hard - b.hard)).forEach((x) => {
      const n = Math.min(left[x.o.sku] || 0, num(x.o.qty)); if (!n) return;
      left[x.o.sku] -= n; push(x, n, true);
    });
    const rest = Object.assign({ o: { ship: '' } }, softDue('', '', cal, base));
    const next = dow(today) === 1 && today === base ? softDue('', today, cal, base) : rest;    // 對不到訂單的：算這一輪；今天是週一就算下週一
    Object.entries(left).forEach(([sku, n]) => { if (n) items.push({ kind: 'b2c', sku, qty: n, ship: next.ship, due: next.due, hard: false, win: '', factory: '', issued: true, loose: true }); });
    orders.filter((x) => !x.issued).forEach((x) => { if (num(x.o.qty)) push(x, num(x.o.qty), false); });
    return items;
  }
  function b2bItems(pos, cal, today, base, over, days, warnings) {
    const items = [], noDate = [], locked = [];
    const day = (d) => (days[d] = days[d] || {});
    (pos || []).forEach((p) => {
      if (p.status === 'void') return;
      const rep = {}, reps = p.reports || (p.done ? [p.done] : []);
      reps.forEach((b) => (b.lines || []).forEach((l) => { const n = num(l.qty); rep[l.sku] = (rep[l.sku] || 0) + n; if (isYmd(b.date)) day(b.date).b2bDone = (day(b.date).b2bDone || 0) + n; }));
      const ord = {}; (p.lines || []).forEach((l) => { ord[l.sku] = (ord[l.sku] || 0) + num(l.qty); });
      const d0 = String(p.date || '').slice(0, 10); if (isYmd(d0)) day(d0).b2bAdd = (day(d0).b2bAdd || 0) + Object.values(ord).reduce((a, b) => a + b, 0);
      if (p.status === 'done') return;
      const n = Object.entries(ord).reduce((a, [k, q]) => a + Math.max(0, q - (rep[k] || 0)), 0);
      if (!n) return;
      if (p.sgGone || p.xtDel) { locked.push(p.po); return; }
      const src = Array.isArray(p.src) ? p.src : Object.values(p.src || {}), arrive = src.map((s) => s && s.earliest).filter(isYmd).sort()[0] || '';
      if (!arrive) noDate.push(p.po);
      const ship = arrive ? cal.prev(arrive) : '';
      Object.entries(ord).forEach(([sku, q]) => { const m = Math.max(0, q - (rep[sku] || 0)); if (m) items.push({ kind: 'b2b', po: p.po, sku, qty: m, ship, arrive, due: arrive ? maxD(cal.prev(ship), base) : '', hard: !!arrive, issued: true, late: !!arrive && isLate(ship, today, over) }); });
    });
    if (noDate.length) warnings.push(`B2B 沒有到貨日，盒數有算、沒算進燈號：${noDate.join('、')}`);
    if (locked.length) warnings.push(`B2B 已鎖住（刪單待確認），沒有算進去：${locked.join('、')}`);
    return items;
  }

  /* 最難做的盒子（Melvin：大木盒、精裝、三層、天地盒，1 小時 10～12 盒）；長韻松木盒當大木盒，方韻當中木盒 */
  const HARD_RATE = 11, isHard = (name) => /三層|天地|長韻松木|大木|精裝/.test(name || '');

  function compute({ now, b2c, b2b, settings }) {
    const s = Object.assign({}, DEFAULTS, settings), cal = calendar(s), t = tw(now), today = t.date, warnings = [], days = {};
    const perHour = num(s.perHour) > 0 ? num(s.perHour) : DEFAULTS.perHour;
    Object.entries((b2c && b2c.days) || {}).forEach(([d, v]) => { days[d] = { b2cAdd: num(v.add), b2cDone: num(v.done) }; });
    const frac = Math.min(1, Math.max(0, (DAY_END - t.hour) / (DAY_END - DAY_START))), over = !frac;
    let base = today; if (over || !cal.hours(today)) for (let i = 0; i < 60; i++) { base = addDays(base, 1); if (cal.hours(base) > 0) break; }
    if (b2c) b2c = Object.assign({}, b2c, { orders: (b2c.orders || []).map(fixYear) });
    const items = (b2c ? b2cItems(b2c, cal, today, base, over, warnings) : []).concat(b2bItems(b2b, cal, today, base, over, days, warnings));
    const full = ((b2c && b2c.names) || []).slice(); (b2b || []).forEach((p) => (p.lines || []).forEach((l) => full.push({ sku: l.sku, name: l.name })));
    const fullOf = {}; full.forEach((x) => { if (x.name && !fullOf[x.sku]) fullOf[x.sku] = x.name; });
    items.forEach((i) => { i.h = i.qty / perHour; });
    const hoursOf = (list) => list.reduce((a, i) => a + i.h, 0);
    const stale = !b2c || !b2c.at || now - Date.parse(b2c.at) > STALE_MIN * 60e3;
    if (b2c && b2c.at && !(b2c.orders || []).length) warnings.push('讀不到今天的總表，B2C 剩下的先全部算這一輪');
    const avail = (to) => { let h = cal.hours(today) * frac; for (let d = addDays(today, 1), i = 0; d <= to && i < 400; d = addDays(d, 1), i++) h += cal.hours(d); return h; };
    // 每個期限：到那天為止全部要做完的（B2C＋B2B）÷ 到那天為止有的人工時
    let cum = 0;
    const deadlines = [...new Set(items.map((i) => i.due).filter(Boolean))].sort().map((due) => {
      const g = items.filter((i) => i.due === due), q = (f) => g.filter(f).reduce((a, i) => a + i.qty, 0);
      const row = { due, b2c: q((i) => i.kind === 'b2c' && i.issued), unissued: q((i) => !i.issued), b2b: q((i) => i.kind === 'b2b'), hard: q((i) => i.hard) };
      cum += hoursOf(g);
      return Object.assign(row, { need: r1(cum), avail: r1(avail(due)) });
    });
    const sum = (f) => items.filter(f).reduce((a, i) => a + i.qty, 0);
    // 遲到的一定紅燈，做完才解除。不判斷做不做得完（要先知道有幾個人），只算每天要幾個人
    const lamp = (f) => {
      const mine = items.filter(f), left = mine.filter((i) => i.issued).reduce((a, i) => a + i.qty, 0), lt = mine.filter((i) => i.late), late = lt.reduce((a, i) => a + i.qty, 0);
      return { left, unissued: mine.reduce((a, i) => a + i.qty, 0) - left, late, lateHours: r1(hoursOf(lt)), light: stale ? 'gray' : late ? 'red' : 'green', word: stale ? '資料沒更新' : late ? `遲到 ${late} 盒` : `剩 ${left} 盒` };
    };
    const B = lamp((i) => i.kind === 'b2c'), C = lamp((i) => i.kind === 'b2b'), all = lamp(() => true);
    // 到 to 為止每天要幾個人（只看 from 之後的期限，前面的各自有一列）：中間每個期限都要趕得上，取最多的。遲到的平均分在這段時間，不算成今天要全部做完
    const lateH = hoursOf(items.filter((i) => i.late));
    const people = (from, to) => {
      const ds = [...new Set(items.filter((i) => !i.late && i.due && i.due > from && i.due <= to).map((i) => i.due).concat(to))];
      return r1(Math.max(...ds.map((d) => { const h = hoursOf(items.filter((i) => !i.late && (i.due ? i.due <= d : d === to))) + (d === to ? lateH : 0), a = avail(d); return h && a ? h / a : 0; })));
    };
    // 先做清單：遲到的 → 期限早的 → 一定要準時的 → 盒數多的
    const nm = shortNames(full.filter((x) => x.name));
    const poOf = {}; ((b2c && b2c.pos) || []).forEach((p) => (p.items || []).forEach((i) => { if (num(i.qty) > num(i.rec)) (poOf[i.sku] = poOf[i.sku] || []).push('PO-' + p.po); }));
    const g = {};
    items.filter((i) => i.due).forEach((i) => {
      const k = [i.kind, i.po || '', i.sku, i.due, i.late, i.issued].join('|');
      const x = g[k] = g[k] || { kind: i.kind, po: i.po || (i.issued ? [...new Set(poOf[i.sku] || [])].join('、') : ''), sku: i.sku, name: nm[i.sku] || i.sku, full: fullOf[i.sku] || '', qty: 0, h: 0, due: i.due, ship: i.ship, late: !!i.late, hard: false, issued: i.issued };
      x.qty += i.qty; x.h += i.h; x.hard = x.hard || i.hard; if (i.ship < x.ship) x.ship = i.ship;
    });
    const todo = Object.values(g).map((x) => Object.assign(x, { hours: r1(x.h) })).sort((a, b) => b.late - a.late || (a.due < b.due ? -1 : a.due > b.due ? 1 : 0) || b.issued - a.issued || b.hard - a.hard || b.qty - a.qty);
    // 每個到貨區間：還沒過寄出日的都列（做完的顯示剩 0）；過了寄出日的，有剩才列
    const wins = {};
    ((b2c && b2c.orders) || []).forEach((o) => {
      if (!o.win) return; const x = dueOf(o, cal, today); if (!x.hard) return;
      const k = o.win + '|' + x.ship, w = wins[k] = wins[k] || { win: o.win, ship: x.ship, due: x.due, left: 0, unissued: 0, total: 0 };
      w.total += num(o.qty); w.due = maxD(w.due, x.due);
    });
    items.filter((i) => i.win).forEach((i) => { wins[i.win + '|' + i.ship][i.issued ? 'left' : 'unissued'] += i.qty; });
    Object.keys(wins).forEach((k) => { if (wins[k].ship < today && !(wins[k].left + wins[k].unissued)) delete wins[k]; });
    const last3 = []; for (let d = cal.prev(today); last3.length < 3; d = cal.prev(d)) last3.push(d);
    const avg3 = (k) => r1(last3.reduce((a, d) => a + num((days[d] || {})[k]), 0) / 3);
    const mons = []; for (let d = dow(today) === 1 ? today : addDays(mondayOnOrAfter(today), -7); mons.length < 4; d = addDays(d, -7)) mons.push(d);
    // 簡單版：每個週一前還剩幾盒 ÷ 1 小時做幾盒。只看盒數，跟一天有幾人工時無關；遲到的併進最近的週一
    const first = mondayOnOrAfter(base), byMon = { [first]: [] };
    items.forEach((i) => { const m = i.ship ? maxD(mondayOnOrAfter(i.ship), first) : first; (byMon[m] = byMon[m] || []).push(i); });
    let seen = '';
    const rounds = Object.keys(byMon).sort().map((mon) => {
      const x = byMon[mon], q = (f) => x.filter(f).reduce((a, i) => a + i.qty, 0), usual = cal.prev(cal.hours(mon) > 0 ? mon : cal.prev(mon)), early = {};
      x.forEach((i) => { if (!i.late && i.due && i.due < usual) early[i.due] = (early[i.due] || 0) + i.qty; });
      const total = q(() => true), until = maxD(usual, base), ppl = people(seen, until); seen = until;
      // 一半以上是難做的盒子、而且多花 1 人工時以上 → 提醒人數抓鬆
      const hx = x.filter((i) => isHard(fullOf[i.sku])), hq = hx.reduce((a, i) => a + i.qty, 0), more = hq / HARD_RATE - hq / perHour, hn = {};
      hx.forEach((i) => { const k = nameParts('', fullOf[i.sku]).base.replace(/ (\d+(入|克)|試吃.*|空盒.*)$/, ''); hn[k] = (hn[k] || 0) + i.qty; });
      const hard = hq * 2 >= total && more >= 1 ? { qty: hq, more: Math.round(more), names: Object.entries(hn).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n} 盒`) } : null;
      return { mon, hard, late: q((i) => i.late), b2c: q((i) => i.kind === 'b2c'), b2b: q((i) => i.kind === 'b2b'), unissued: q((i) => !i.issued), total, hours: r1(hoursOf(x)), h: hoursOf(x), until, people: ppl, early: Object.keys(early).sort().map((due) => ({ due, qty: early[due] })) };
    });
    return { rounds, perHour, perDay: num(s.hours), today, now, stale, at: (b2c && b2c.at) || '', items, todo, deadlines, b2c: B, b2b: C, all, days, warnings,
      windows: Object.values(wins).sort((a, b) => (a.ship < b.ship ? -1 : 1)),
      shipToday: sum((i) => i.kind === 'b2c' && i.issued && i.factory === today),
      speed: { days: last3, b2cAdd: avg3('b2cAdd'), b2cDone: avg3('b2cDone'), b2bAdd: avg3('b2bAdd'), b2bDone: avg3('b2bDone') },
      mondayAvg: Math.round(mons.reduce((a, d) => a + num((days[d] || {}).b2cAdd), 0) / 4) };
  }
  return { compute, shortNames, isHard, calendar, windowStart, dueOf, tw, addDays, DEFAULTS, HOLIDAYS };
});
