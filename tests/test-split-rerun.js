// 2026-12-04：同一批重跑第 2 段（SG出 沿用上一批結果）不要再多產生一份可出貨訂單（1204可出貨訂單-3 跟 -2 一樣）
// 用法：node test-split-rerun.js <B2B 資料夾> <心茶自動化 資料夾> <一份 order_import_result.xlsx>
// A：真的跑 xintea_stage2.py split（XT_DOWNLOADS 換成暫存資料夾）：帶 --reuse-shippable 就覆蓋同一份，不多一份
// B：b2c-ship.js 的 rememberShippable／splitArgs：拆完記住這批的可出貨檔，同一批重跑才帶 --reuse-shippable
// 結果檔只複製到暫存資料夾，測試結束刪掉；這支測試不含任何訂單資料。
'use strict';
const fs = require('fs'), path = require('path'), os = require('os');
const { execFileSync } = require('child_process');
const B2B = path.resolve(process.argv[2]), PYDIR = path.resolve(process.argv[3]), RESULT = path.resolve(process.argv[4]);
const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'splitrerun-'));

const results = [];
const check = (name, ok, info) => { results.push(!!ok); console.log(`${ok ? '✅' : '❌'} ${name}${info ? '（' + info + '）' : ''}`); };

function split(DLs, extra) {
  const day = path.join(DLs, '心茶1204');
  try {
    const out = execFileSync('py', ['-3', path.join(PYDIR, 'xintea_stage2.py'), 'split', '--mmdd', '1204', '--batch', '2', ...extra, path.join(day, 'r.xlsx')],
      { encoding: 'utf8', env: Object.assign({}, process.env, { XT_DOWNLOADS: DLs, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' }), stdio: ['ignore', 'pipe', 'pipe'] });
    const m = out.match(/RESULT_JSON: (.*)\s*$/m);
    return m ? JSON.parse(m[1]) : { err: out.slice(-300) };
  } catch (e) { return { err: String(e.stderr || e.message).slice(-300) }; }
}
const shippables = (DLs) => fs.readdirSync(path.join(DLs, '心茶1204')).filter((n) => /^1204可出貨訂單-/.test(n)).sort();

(async () => {
  /* ---------- A：xintea_stage2.py split ---------- */
  const DLs = path.join(ROOT, 'DL');
  fs.mkdirSync(path.join(DLs, '心茶1204'), { recursive: true });
  fs.mkdirSync(path.join(DLs, '無庫存訂單--------'), { recursive: true });
  fs.copyFileSync(RESULT, path.join(DLs, '心茶1204', 'r.xlsx'));

  let r = split(DLs, []);
  const first = r.shippable_file ? r.shippable_file.split('/').pop() : null;
  check('A1 第一次拆：產生 1204可出貨訂單-1', first && /^1204可出貨訂單-1-\d+單\.xlsx$/.test(first), r.err || first);

  r = split(DLs, ['--reuse-shippable', first || 'x']);
  check('A2 同一批重跑帶 --reuse-shippable：沿用同一個檔名', r.shippable_file && r.shippable_file.split('/').pop() === first, r.err || r.shippable_file);
  check('A2 資料夾裡還是只有 1 份可出貨訂單', shippables(DLs).length === 1, shippables(DLs).join('、'));

  r = split(DLs, ['--reuse-shippable', '1204可出貨訂單-9-1單.xlsx']);
  check('A3 記住的檔不在了 → 照舊用下一個序號（-2），不會出錯', r.shippable_file && /1204可出貨訂單-2-/.test(r.shippable_file), r.err || r.shippable_file);

  r = split(DLs, []);
  check('A4 沒帶 --reuse-shippable（新的一批）→ 照舊下一個序號（-3）', r.shippable_file && /1204可出貨訂單-3-/.test(r.shippable_file), r.err || r.shippable_file);

  /* ---------- B：b2c-ship.js ---------- */
  const dir = path.join(ROOT, 'js'), DL = path.join(dir, 'DL'), day = path.join(DL, '心茶1204');
  fs.mkdirSync(day, { recursive: true });
  const man0 = { batches: [[{ name: '心茶20261204SG出-1.xlsx', ok: 4 }], [{ name: '心茶20261204SG出-2.xlsx', ok: 12 }]] };
  fs.writeFileSync(path.join(day, 'sg_uploads.json'), JSON.stringify(man0));
  const src = fs.readFileSync(path.join(B2B, 'b2c-ship.js'), 'utf8').replace(/const DL = '.*?';/, `const DL = ${JSON.stringify(DL)};`);
  const file = path.join(dir, 'b2c-ship.under-test.js'); fs.writeFileSync(file, src);
  const T = require(file)({ db: null })._test || {};
  check('B0 b2c-ship 有 rememberShippable／splitArgs', typeof T.rememberShippable === 'function' && typeof T.splitArgs === 'function');
  if (typeof T.rememberShippable === 'function' && typeof T.splitArgs === 'function') {
    T.rememberShippable(day, 2, '心茶1204/1204可出貨訂單-2-12單.xlsx');
    const man = JSON.parse(fs.readFileSync(path.join(day, 'sg_uploads.json'), 'utf8'));
    check('B1 sg_uploads.json 記住第 2 批的可出貨檔', man.shippable && man.shippable['2'] === '1204可出貨訂單-2-12單.xlsx', JSON.stringify(man.shippable));
    check('B1 原本的 batches 沒被動到', JSON.stringify(man.batches) === JSON.stringify(man0.batches));

    const base = { dayDir: day, mmdd: '1204', batch: 2, results: ['a.xlsx'] };
    let a = T.splitArgs(Object.assign({ reused: true }, base));
    check('B2 同一批重跑但檔不在了 → 不帶', !a.includes('--reuse-shippable'), a.join(' '));
    fs.writeFileSync(path.join(day, '1204可出貨訂單-2-12單.xlsx'), 'x');
    a = T.splitArgs(Object.assign({ reused: true }, base));
    check('B3 同一批重跑、檔還在 → 帶 --reuse-shippable 那個檔名', a.join(' ') === 'xintea_stage2.py split --mmdd 1204 --batch 2 --reuse-shippable 1204可出貨訂單-2-12單.xlsx a.xlsx', a.join(' '));
    a = T.splitArgs(Object.assign({ reused: false }, base));
    check('B4 新的一批 → 不帶', a.join(' ') === 'xintea_stage2.py split --mmdd 1204 --batch 2 a.xlsx', a.join(' '));
    a = T.splitArgs(Object.assign({}, base, { reused: true, batch: 1 }));
    check('B5 第 1 批沒記錄 → 不帶', !a.includes('--reuse-shippable'), a.join(' '));
  }

  const bad = results.filter((x) => !x).length;
  console.log(bad ? `失敗 ${bad}/${results.length}` : `全部通過 ${results.length}/${results.length}`);
  try { fs.rmSync(ROOT, { recursive: true, force: true }); } catch (e) {}
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.log('測試本身出錯：', e); process.exit(2); });
