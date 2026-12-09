// 2026-12-09：「再抓 Drive＋先 OCR」也要重抓 BPM 總表（心茶補的 PDF 常是新訂單，早上的總表沒有 → 掉進待人工比對）
// 用法：node test-ocr-master.js <放 b2c-start.js、b2c-ship.js 的資料夾>
// 不連網、不開瀏覽器；資料夾存在檢查與封存複製都攔截，不寫 Downloads。
'use strict';
const fs = require('fs'), path = require('path'), os = require('os');
const B2B = path.resolve(process.argv[2] || '.') + path.sep;
const realExists = fs.existsSync;
fs.existsSync = (p) => (/心茶9999$/.test(String(p)) ? true : realExists(p));
const cp = require('child_process');
cp.execFile = (cmd, args, opt, cb) => cb(null, 'RESULT_JSON: ' + JSON.stringify({ master: '心茶9999/廠商訂單確認_x.xlsx', pdfs: [], cut: [], warnings: [] }) + '\n', '');
global.fetch = async () => ({ json: async () => ({ version: 'mock' }) });
let fail = 0; const ok = (c, m) => { console.log((c ? '✅ ' : '❌ ') + m); if (!c) fail++; };

const db = { collection: () => ({ doc: () => ({ get: async () => ({ exists: true, data: () => ({ type: 'b2cStart', status: 'done', label: '下午', result: { mmdd: '9999' } }) }) }) }) };
const ref = { update: async () => {} };

(async () => {
  // A. b2cOcr drive:true 會呼叫 fetchMaster，在 Drive 之後、託運單準備之前
  for (const mode of ['ok', 'throw']) {
    const calls = [], logs = [];
    const W = { db, COL_JOB: 'x', drivePdfs: async () => { calls.push('drive'); return { found: [], downloaded: [] }; },
      fetchMaster: async (log, dayDir, label) => { calls.push(['master', path.basename(dayDir), label]); if (mode === 'throw') throw new Error('BPM 掛了'); return { full: path.join(dayDir, '廠商訂單確認_20261209_170000.xlsx'), rows: 5500 }; } };
    const S = require(B2B + 'b2c-ship.js')(W);
    let R, err; try { R = await S.b2cOcr(ref, { parent: 'p', drive: true }, async (s) => logs.push(s)); } catch (e) { err = e; }
    ok(!err, `[${mode}] 沒丟錯 ${err ? err.message : ''}`);
    ok(calls[0] === 'drive' && Array.isArray(calls[1]) && calls[1][0] === 'master', `[${mode}] 順序 Drive → 總表：${JSON.stringify(calls)}`);
    ok(calls[1] && calls[1][1] === '心茶9999' && calls[1][2] === '下午', `[${mode}] 傳入資料夾與時段`);
    if (mode === 'ok') ok(R && R.master && R.master.rows === 5500, '[ok] 記下總表列數');
    else ok(logs.some((s) => /重抓總表失敗.*沿用/.test(s)) && R && R.step === '沒有 PDF', '[throw] 失敗只警告、照舊往下跑');
  }
  // B. 自動排的先 OCR（沒有 drive）不重抓總表
  { const calls = []; const W = { db, COL_JOB: 'x', drivePdfs: async () => calls.push('drive'), fetchMaster: async () => { calls.push('master'); return { full: 'x', rows: 1 }; } };
    await require(B2B + 'b2c-ship.js')(W).b2cOcr(ref, { parent: 'p', auto: true }, async () => {});
    ok(calls.length === 0, '自動先 OCR 不重抓 Drive／總表'); }

  // C. fetchMaster：存進 dayDir、另存每日下載總表（攔截 copy，不寫真的封存資料夾）
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fm-'));
  const copies = []; const realCopy = fs.copyFileSync, realMk = fs.mkdirSync;
  fs.copyFileSync = (a, b) => copies.push([a, b]);
  fs.mkdirSync = (p, o) => (String(p).includes('每日下載總表') ? undefined : realMk(p, o));
  const rows = Array.from({ length: 5400 }, (_, i) => ({ auto: i }));
  const page = { url: () => 'https://xintea.jwcpas.com.tw/x', evaluate: async (fn, arg) => (arg && arg.download === 'summary'
    ? { rows, file: { name: '廠商訂單確認_20261209_171234.xlsx', type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', b64: Buffer.from('XLSX').toString('base64') } } : true) };
  const S1 = require(B2B + 'b2c-start.js')({ db, browser: async () => ({ pages: () => [page] }) });
  const m = await S1.fetchMaster(async () => {}, tmp, '下午');
  ok(path.basename(m.full) === '廠商訂單確認_20261209_171234.xlsx' && fs.readFileSync(m.full, 'utf8') === 'XLSX', '總表存進資料夾，檔名前綴對（stage2 找得到）');
  ok(copies.length === 1 && /每日下載總表[\\/]廠商訂單確認_20261209_171234 下午補抓\.xlsx$/.test(copies[0][1]), '另存每日下載總表：' + (copies[0] && path.basename(copies[0][1])));
  page.evaluate = async (fn, arg) => (arg && arg.download ? { rows: rows.slice(0, 10), file: null } : true);
  let e2; try { await S1.fetchMaster(async () => {}, tmp, ''); } catch (e) { e2 = e; }
  ok(e2 && /只有 10 列/.test(e2.message), '列數太少就停');
  fs.copyFileSync = realCopy; fs.mkdirSync = realMk; fs.rmSync(tmp, { recursive: true, force: true });
  console.log(fail ? `\n${fail} 項失敗` : '\n全部通過'); process.exit(fail ? 1 : 0);
})();
