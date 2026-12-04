// 2026-12-04：送印有一個檔失敗（可出貨訂單-3 被刪了），再按送印不能把已經印好的託運單重印一次，只補印失敗的；
// 補印成功 → 送印工作完成 → 網頁「確認出貨」才會開放。
// 用法：node test-print-retry.js <放 b2c-ship.js 的資料夾>
// 跑真的 b2c-ship.js 的 b2cPrint；Firestore 用假的（有 where），/agent/print 用假的 fetch，不連網、不真的印。
'use strict';
const fs = require('fs'), path = require('path'), os = require('os');
const SRC_DIR = path.resolve(process.argv[2]);
const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'printretry-'));

function fakeDb() {
  const docs = new Map(); let seq = 0;
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const mkRef = (id) => ({ id,
    get: async () => ({ exists: docs.has(id), id, data: () => (docs.has(id) ? clone(docs.get(id)) : undefined) }),
    update: (o) => { docs.set(id, Object.assign(docs.get(id) || {}, clone(o))); return Promise.resolve(); },
    set: (o) => { docs.set(id, clone(o)); return Promise.resolve(); } });
  const col = { doc: (id) => mkRef(id),
    add: (o) => { const id = 'd' + (++seq); docs.set(id, clone(o)); return Promise.resolve(mkRef(id)); },
    where: (f, op, v) => ({ get: async () => ({ docs: [...docs.entries()].filter(([, d]) => d[f] === v).map(([id, d]) => ({ id, ref: mkRef(id), data: () => clone(d) })) }) }) };
  return { docs, collection: () => col };
}

const PLAN = [
  { path: '心茶1204/訂單明細_出廠1204_#5-10.pdf', name: '訂單明細_出廠1204_#5-10.pdf', printer: 'mpc5502' },
  { path: '心茶1204/託運單_新竹物流_出廠1204_#5-10.pdf', name: '託運單_新竹物流_出廠1204_#5-10.pdf', printer: 'TSC' },
  { path: '心茶1204/託運單_黑貓_出廠1204_#5-10.pdf', name: '託運單_黑貓_出廠1204_#5-10.pdf', printer: 'MPC5502_厚紙' },
  { path: '心茶1204/1204可出貨訂單-3-12單.xlsx', name: '1204可出貨訂單-3-12單.xlsx', printer: 'mpc5502', sheet: 'Worksheet' },
];

const src = fs.readFileSync(path.join(SRC_DIR, 'b2c-ship.js'), 'utf8');
const file = path.join(ROOT, 'b2c-ship.under-test.js'); fs.writeFileSync(file, src);
const db = fakeDb();
const S = require(file)({ db, COL_JOB: 'jobs' });
let missing = new Set(['心茶1204/1204可出貨訂單-3-12單.xlsx']);
let printed = [];
const realFetch = global.fetch;
global.fetch = async (u, o) => {
  if (String(u) === 'http://127.0.0.1:8080/agent/print') {
    const b = JSON.parse(o.body); printed.push(b.path);
    return { json: async () => (missing.has(b.path) ? { ok: false, error: '找不到檔案：' + b.path } : { ok: true }) };
  }
  throw new Error('測試不連網');
};
// 跟 b2b-worker 一樣：log 寫進工作文件、成功寫 result、失敗寫 error
async function runPrint() {
  const job = { type: 'b2cPrint', parent: 'p1', status: 'running' };
  const ref = await db.collection().add(job);
  const lines = [];
  const log = async (m) => { lines.push('17:25:48 ' + m); await ref.update({ log: lines.slice(-80) }); };
  printed = [];
  try { const result = await S.b2cPrint(ref, job, log); await ref.update({ status: 'done', result }); return { ok: true, result, lines }; }
  catch (e) { await ref.update({ status: 'error', error: e.message }); return { ok: false, err: e.message, lines }; }
}

const results = [];
const check = (name, ok, info) => { results.push(!!ok); console.log(`${ok ? '✅' : '❌'} ${name}${info ? '（' + info + '）' : ''}`); };

(async () => {
  await db.collection().doc('p1').set({ type: 'b2cShip', status: 'done', result: { printPlan: PLAN } });
  // 1. 第一次送印：4 個都送，可出貨訂單找不到 → 工作失敗
  let r = await runPrint();
  check('1 第一次：4 個檔都送印', printed.length === 4, printed.join('、'));
  check('1 有檔失敗 → 工作失敗', !r.ok && /1204可出貨訂單-3-12單/.test(r.err || ''), r.err);
  // 2. 補回檔案再按送印：只印失敗的那個，不重印 3 份 PDF
  missing = new Set();
  r = await runPrint();
  check('2 再按送印：只補印失敗的可出貨訂單', printed.length === 1 && printed[0] === PLAN[3].path, printed.join('、'));
  check('2 補印成功 → 工作完成（確認出貨會開放）', r.ok, r.err);
  check('2 執行紀錄寫出跳過哪些已印過的', r.lines.some((l) => /已經印過/.test(l) && /託運單_新竹物流/.test(l)), r.lines.join(' / '));
  // 3. 全部都印過了再按 → 不印、不失敗
  r = await runPrint();
  check('3 全部印過再按：一個都不印', printed.length === 0, printed.join('、'));
  check('3 全部印過再按：工作完成，不報錯', r.ok, r.err);
  // 4. 舊版的送印工作（只有執行紀錄、沒有 result）也認得：另一個 parent
  await db.collection().doc('p2').set({ type: 'b2cShip', status: 'done', result: { printPlan: PLAN } });
  await db.collection().add({ type: 'b2cPrint', parent: 'p2', status: 'error', error: '有檔案送印失敗：1204可出貨訂單-3-12單.xlsx',
    log: ['17:25:48 🖨 訂單明細_出廠1204_#5-10.pdf → mpc5502', '17:25:49 🖨 託運單_新竹物流_出廠1204_#5-10.pdf → TSC',
 '17:25:51 🖨 託運單_黑貓_出廠1204_#5-10.pdf → MPC5502_厚紙', '17:25:51 ❌ 1204可出貨訂單-3-12單.xlsx → mpc5502：只能列印下載資料夾裡的 PDF 或 Excel'] });
  const job = { type: 'b2cPrint', parent: 'p2', status: 'running' }; const ref = await db.collection().add(job);
  printed = []; let ok = true; try { await S.b2cPrint(ref, job, async () => {}); } catch (e) { ok = false; }
  check('4 舊版送印工作（從執行紀錄認）：只補印可出貨訂單', ok && printed.length === 1 && printed[0] === PLAN[3].path, printed.join('、'));
  // 5. 另一個 parent、從沒送印過 → 照舊全部印
  await db.collection().doc('p3').set({ type: 'b2cShip', status: 'done', result: { printPlan: PLAN } });
  const j3 = { type: 'b2cPrint', parent: 'p3' }; const ref3 = await db.collection().add(j3);
  printed = []; await S.b2cPrint(ref3, j3, async () => {}).catch(() => {});
  check('5 沒送印過：照舊 4 個都印', printed.length === 4, printed.join('、'));

  global.fetch = realFetch;
  const bad = results.filter((x) => !x).length;
  console.log(bad ? `失敗 ${bad}/${results.length}` : `全部通過 ${results.length}/${results.length}`);
  try { fs.rmSync(ROOT, { recursive: true, force: true }); } catch (e) {}
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.log('測試本身出錯：', e); process.exit(2); });
