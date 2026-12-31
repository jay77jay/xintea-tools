// 追單（規格第 41 節）回歸測試，全部假資料
// 用法：NM=order-batcher/tests/node_modules node test-track.js <放 xintea_change.py、xintea_sg_split.py 和 B2B 的資料夾> [shipment.html]
'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), { spawnSync } = require('child_process');
const DIR = path.resolve(process.argv[2]), PY = process.env.PY || 'python';
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'xttrk-')), DL = path.join(TMP, 'dl'), DAY = path.join(DL, '心茶0104');
fs.mkdirSync(path.join(DL, '無庫存'), { recursive: true }); fs.mkdirSync(DAY, { recursive: true });
const env = Object.assign({}, process.env, { XT_DOWNLOADS: DL, XT_NOSTOCK_DIR: '無庫存', PYTHONIOENCODING: 'utf-8' });
const T = require(path.join(DIR, 'B2B', 'b2c-track.js')), change = require(path.join(DIR, 'B2B', 'b2c-change.js'));
let fail = 0; const ok = (c, m, d) => { console.log((c ? '✅ ' : '❌ ') + m + (c || d === undefined ? '' : '\n   ' + JSON.stringify(d))); if (!c) fail++; };
const py = (code, ...a) => { const r = spawnSync(PY, ['-c', code, ...a], { env, encoding: 'utf8' }); if (r.status) throw new Error(r.stderr); return r.stdout; };
const write = (files) => py(`import openpyxl,json,sys
from openpyxl.styles import PatternFill
for f,rows in json.loads(sys.argv[1]).items():
    wb=openpyxl.Workbook(); ws=wb.active; ws.title='Worksheet'
    for r in rows: ws.append([None if c=='' else (c[1:] if isinstance(c,str) and c.startswith('!') else c) for c in r])
    for i,r in enumerate(rows,1):
        for j,c in enumerate(r,1):
            if isinstance(c,str) and c.startswith('!'): ws.cell(i,j).fill=PatternFill(fill_type='solid',fgColor='FFFFFF00')
    wb.save(f)`, JSON.stringify(files));
const D = '2027-01-04';
const MH = ['廠商訂單確認', '訂單狀態', '訂單key值', '拋轉時間', '最早可出廠日', '電商平台訂單單號', '生產廠商', '物流方式', '收件人', '收件人電話', '收件人地址', '數量', '料號', 'EIP品名'];
const m = (no, sku, q, o = {}) => [o.vc || '已確認', o.st || '新增', `#${no}-1`, '2026-12-28 10:00', o.date || D, '#' + no, '俬儲', '黑貓宅配', '測', '0', 'x', q, sku, sku];
// 45 欄的 SG 匯入結果：1 訂單編號、8 訂單日期、42 商品SKU、44 商品數量、45 商城訂單編號、46 結果
const RH = Array.from({ length: 46 }, (_, i) => ({ 0: '訂單編號', 7: '訂單日期', 8: '配送方式', 28: '收件人姓氏', 30: '收件人電話', 32: '收件地址一', 41: '商品SKU', 43: '商品數量', 44: '商城訂單編號', 45: '結果' }[i] || '欄' + (i + 1)));
const res = (id, no, sku, q, msg) => { const r = Array(46).fill(''); r[0] = id; r[7] = D; r[41] = sku; r[43] = q; r[44] = '#' + no; r[45] = msg; return r; };
const DUP = '1. 商城訂單編號已經存在';
const sgo = (id, no, items, sent) => ({ id, order_no: 'S' + id, marketplace_order_id: '#' + no, order_date: '2026-12-28', fulfillment_status: sent ? 'fulfilled' : 'unfulfilled', status: { name: 'Pending Process' }, products: Object.entries(items).map(([sku, quantity]) => ({ sku, quantity })) });
const store = {}, logs = [], log = async (x) => { logs.push(x); };
const db = { collection: () => ({ doc: (id) => ({ get: async () => ({ data: () => store[id] }), set: async (o, x) => { if (JSON.stringify(o) !== JSON.stringify(JSON.parse(JSON.stringify(o)))) throw new Error('undefined'); store[id] = x && x.merge ? Object.assign({}, store[id], o) : o; } }) }) };
let SG = []; const page = { evaluate: async (fn, a) => ({ out: SG.filter((x) => a.nos.includes(x.marketplace_order_id)) }) };
const runPy = async (a) => { const r = spawnSync(PY, a, { env, encoding: 'utf8' }); const x = r.stdout.split('\n').find((s) => s.startsWith('RESULT_JSON: ')); return { stderr: r.stderr, result: x && r.status === 0 ? JSON.parse(x.slice(13)) : null }; };
const script = path.join(DIR, 'xintea_change.py'); let shipped = [];
const C = change({ db, COL_JOB: 'j', runPy, script, storeId: 1, isShipped: async (n) => shipped.includes(n) });
(async () => {
  // ---- 編號已存在 → 可出貨 ----
  const mst = path.join(DAY, '廠商訂單確認_20270104_100000.xlsx'), r1 = path.join(DAY, 'order_import_result_1.xlsx');
  const N = (i) => '2026122800000000' + i;
  write({ [mst]: [MH, m(N(1), 'AA1', 14), m(N(1), 'YY1', 1), m(N(2), 'AA2', 1), m(N(3), 'AA3', 5), m(N(4), 'AA4', 1), m(N(5), 'AA5', 2)],
    [r1]: [RH, res('1', N(2), 'AA2', 1, '成功'), res('8', N(1), 'AA1', 14, DUP), res('8', N(1), 'YY1', 1, ''), res('9', N(3), 'AA3', 5, DUP), res('10', N(4), 'AA4', 1, DUP), res('11', N(5), 'AA5', 2, '1. 錯誤: 訂單商品庫存不足 (SKU: AA5).')] });
  SG = [sgo(1, N(1), { AA1: 14, YY1: 1 }), sgo(3, N(3), { AA3: 9 }), sgo(4, N(4), { AA4: 1 })]; shipped = [N(4)];
  const rv = await C.resolveDups({ page, dayDir: DAY, mmdd: '0104', results: [r1], log });
  ok(rv && rv.orders.join() === N(1), '內容一樣、還沒出貨 → 補出；內容不同、已出貨的不補', rv);
  ok(store._changes.notices.length === 1 && store._changes.notices[0].order === N(3) && /不同/.test(store._changes.notices[0].why), '內容不同的請人看', store._changes);
  const sp = spawnSync(PY, ['-c', 'import sys,json;sys.path.insert(0,sys.argv[1]);import xintea_sg_split as s;r=s.run(sys.argv[3:],sys.argv[2],1);print("R:"+json.dumps(r))', DIR, '0104', ...rv.results], { env, encoding: 'utf8' });
  const sr = JSON.parse((sp.stdout.split('\n').find((x) => x.startsWith('R:')) || 'R:{}').slice(2));
  ok(sr.success_orders === 2 && sr.fail_orders === 1 && sr.dup_orders === 2, '拆檔：可出貨多了補出的那張，缺貨照舊', sp.stderr || sr);
  const rows = JSON.parse(py('import openpyxl,json,sys;print(json.dumps([[str(c) for c in (r[44],r[45])] for r in openpyxl.load_workbook(sys.argv[1]).worksheets[0].iter_rows(min_row=2,values_only=True)]))', sr.merged));
  ok(rows.filter((r) => r[0] === '#' + N(1)).map((r) => r[1]).join() === '成功,None', '給比對頁的檔：那張只出現一次、結果是成功（兩個品項）', rows);
  ok((await C.resolveDups({ page, dayDir: DAY, mmdd: '0104', results: [], log })).results.length === 1, '只重傳無庫存、這批沒有它：從當天的結果檔找回來');
  shipped = [N(1), N(4)]; ok(await C.resolveDups({ page, dayDir: DAY, mmdd: '0104', results: [r1], log }) === null, '出貨以後不會再補出一次');

  // ---- 還沒出完的單 ----
  store._changes = { notices: [{ order: N(3), kind: 'delete' }] };
  write({ [path.join(DL, '無庫存', '無庫存訂單 心茶0104-1單.xlsx')]: [RH.slice(0, 45), res('1', N(5), '!AA5', 2, '').slice(0, 45)],
    [mst]: [MH, m(N(1), 'AA1', 14), m(N(2), 'AA2', 1), m(N(3), 'AA3', 5), m(N(4), 'AA4', 1), m(N(5), 'AA5', 2), m(N(6), 'AA6', 1), m(N(7), 'AA7', 1, { vc: '待確認', date: '2026-12-31' }), m(N(8), 'AA8', 1, { date: '2027-01-18' }), m(N(9), 'AA9', 1), m(N(0), 'AA0', 1, { st: '訂單刪除' })] });
  const full = { status: 'pending', noDetail: false, noWaybill: false };
  const ships = { [N(1)]: full, [N(2)]: { status: 'pending', noDetail: false, noWaybill: true }, [N(4)]: { status: 'shipped' }, [N(5)]: full, [N(6)]: full, [N(9)]: Object.assign({ cancelFlag: true }, full) };
  SG = [sgo(1, N(1), { AA1: 14 }), sgo(2, N(2), { AA2: 1 }), sgo(6, N(6), { AA6: 1 }), sgo(9, N(9), { AA9: 1 })];
  const TR = T({ db, COL_JOB: 'j', DL, runPy, script, changes: C, getShip: async (nos) => Object.fromEntries(nos.filter((n) => ships[n]).map((n) => [n, ships[n]])) });
  await TR.refresh({ page, today: '2026-12-31', shipDate: D, printed: { [N(6)]: '0104' }, log });
  const by = Object.fromEntries(store._track.open.map((o) => [o.no, o])), k = (i) => (by[N(i)] || {}).kind;
  ok(store._track.open[0].red && k(1) === 'lost', '單據齊、SG 有、沒排進出貨 → 紅字排最上面', store._track.open);
  ok(k(2) === 'docs' && /託運單/.test(by[N(2)].text), '缺託運單'); ok(k(3) === 'change', '改單待處理'); ok(!by[N(4)] && !by[N(0)], '已出貨、取消的不列');
  ok(k(5) === 'stock' && /AA5×2/.test(by[N(5)].text), '缺貨寫出缺哪個', by[N(5)]); ok(k(6) === 'printed' && /心茶0104/.test(by[N(6)].text), '已印還沒確認出貨');
  ok(k(7) === 'new', 'BPM 待確認'); ok(!by[N(8)] && JSON.parse(store._track.all)[N(8)][0] === '2027-01-18', '還沒到出廠日的不列，但查得到'); ok(k(9) === 'lost' && by[N(9)].red, '比對頁誤標取消 → 紅字');
  ok(!JSON.stringify(store._track).includes('測'), '不存收件人');
  await TR.refresh({ page, today: '2026-12-31', shipDate: D, log }); ok(store._track.open.find((o) => o.no === N(6)).kind === 'printed', '下次更新還記得已經印過');
  await TR.refresh({ page: { evaluate: async () => ({ error: 'SG 沒有登入' }) }, today: '2026-12-31', shipDate: D, log }); ok(store._track.open.some((o) => o.no === N(1)) && logs.some((l) => /查不到 SG/.test(l)), 'SG 查不到：清單照樣更新');
  SG = []; await TR.refresh({ page, today: '2026-12-31', shipDate: D, log }); ok(/SG 沒有這張單/.test(store._track.open.find((o) => o.no === N(1)).text), 'BPM 確認了但 SG 沒有 → 紅字');

  // ---- 比對頁：同一秒的 異動刪除＋異動 ----
  if (process.argv[3]) {
    const h = fs.readFileSync(process.argv[3], 'utf8'), g = (re) => h.match(re)[0];
    const { pickLiveRows: p } = new Function([/const CANCEL_STATUSES = \[.*?\];/, /const ITEM_LEVEL_ISSUE_STATUSES = \[.*?\];/, /function pickLiveRows\(entries\)\{[\s\S]*?\n\}/].map(g).join('\n') + 'return { pickLiveRows };')();
    const E = (st, tt) => ({ st, tt }), a = p([E('異動刪除', '1'), E('異動', '1'), E('異動', '1')]);
    ok(a.rethrow && a.rows.length === 2, '只改出廠日（同一秒）→ 用新的那列，不算取消');
    ok(!p([E('訂單刪除', '1'), E('異動', '1')]).rethrow && !p([E('異動刪除', '1')]).rethrow && !p([E('異動刪除', '1'), E('訂單刪除', '1'), E('異動', '1')]).rethrow, '真的取消的不受影響');
  }
  // ---- 出貨頁 ----
  if (process.env.NM) {
    const { chromium } = require(path.join(process.env.NM, 'playwright'));
    const root = path.join(process.env.LOCALAPPDATA || '', 'ms-playwright'), dd = fs.existsSync(root) ? fs.readdirSync(root).filter((x) => /^chromium-\d+$/.test(x)).sort().pop() : null;
    const b = await chromium.launch(fs.existsSync(chromium.executablePath()) ? {} : { executablePath: path.join(root, dd, 'chrome-win64/chrome.exe') }), p = await b.newPage({ viewport: { width: 390, height: 900 } }); const errs = [];
    p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (x) => x.accept());
    SG = [sgo(1, N(1), { AA1: 14 }), sgo(2, N(2), { AA2: 1 }), sgo(6, N(6), { AA6: 1 }), sgo(9, N(9), { AA9: 1 })]; await TR.refresh({ page, today: '2026-12-31', shipDate: D, log });
    const FAKE = `(() => { const TRK = ${JSON.stringify(store._track)}; window.JOBS = []; const auth = () => ({ onAuthStateChanged: (f) => setTimeout(() => f({ email: 't@t.t', displayName: '測試' })) }); auth.GoogleAuthProvider = function () {};
      const q = { where: () => q, orderBy: () => q, limit: () => q, onSnapshot: (f) => { setTimeout(() => f({ docs: [], empty: true })); return () => {}; }, add: async (d) => { JOBS.push(d); },
        doc: (id) => ({ onSnapshot: (f) => { const d = id === '_track' ? TRK : id === '_worker' ? { at: new Date().toISOString(), version: 't' } : id === '_changes' ? null : { gates: {}, admins: [] }; setTimeout(() => f({ exists: !!d, id, data: () => d })); return () => {}; },
          get: async () => { const s = id === '心茶__${N(4)}' ? { status: 'shipped', shippedAt: { toDate: () => new Date(2026, 11, 29) }, waybillSources: [{ carrier: '黑貓', trackingNo: '9100' }] } : null; return { exists: !!s, data: () => s }; } }) };
      window.firebase = { initializeApp() {}, auth, firestore: () => ({ collection: () => q }) }; })();`;
    const html = fs.readFileSync(path.join(__dirname, '..', 'xintea-ship.html'), 'utf8');
    await p.route('**/*', (r) => r.request().url() === 'http://t.local/' ? r.fulfill({ contentType: 'text/html; charset=utf-8', body: html }) : r.fulfill({ contentType: 'application/javascript', body: /firebase-app/.test(r.request().url()) ? FAKE : '' }));
    await p.goto('http://t.local/'); await p.waitForTimeout(700);
    ok(/沒有人在處理（2 張）/.test(await p.innerText('#trkBox')) && /缺貨（1 張）/.test(await p.innerText('#trkBox')), '出貨頁列出紅字與分類', await p.innerText('#trkBox'));
    await p.fill('#trkQ', `#${N(4)}\n${N(8)}, ${N(2)}　20990101999999999`); await p.click('#trkGo'); await p.waitForTimeout(200); const t = await p.innerText('#trkA');
    ok(/已出貨 12\/29/.test(t) && /黑貓 9100/.test(t) && /還沒到出廠日（1\/18）/.test(t) && /缺託運單/.test(t) && /查不到/.test(t), '一次查四張：已出貨、還沒到、缺單據、查不到', t);
    ok(await p.evaluate(() => trkRes.map((r) => r.reply).join('|')) === `${N(4)}：12/29 已出貨，黑貓 9100|${N(8)}：預計 1/18 出貨|${N(2)}：我們缺託運單，麻煩補給我們，收到就安排出貨|`, '回覆廠商的文字', await p.evaluate(() => trkRes.map((r) => r.reply)));
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), '手機寬度沒有左右捲動');
    if (process.env.SHOT) await p.locator('#trk').screenshot({ path: process.env.SHOT });
    await p.click('#trkBox button:has-text("更新清單")'); ok(await p.evaluate(() => JOBS[0] && JOBS[0].track === true), '更新清單送得出去'); ok(!errs.length, '沒有程式錯誤', errs); await b.close();
  }
  console.log(fail ? `\n❌ ${fail} 項沒過` : '\n全部通過'); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
