// 第 2 段上傳 SG出 前先查 SG 有沒有這些品項；缺的問人要不要建成「不計庫存小物件」（手上庫存 999999）
// 用法：node test-ship-newitem.js <放 b2c-ship.js、b2c-start.js 的資料夾>
// 2026-12-17 Jay：SG出 裡有一項小物件 SG 沒建 → 上傳失敗。禮盒在第 1 段建採購單時已會自動建（手上庫存 0），
//   這裡補「出庫單遇到沒建的品項」：上傳前先查 → 問 → 建小物件 → 再上傳。禮盒與 SKU 打錯不能被建成 999999。
// 只在暫存資料夾讀寫（DL 換成暫存資料夾），不連 SG、不連 Firestore。
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), { execFileSync } = require('child_process');
const SRC_DIR = path.resolve(process.argv[2]);
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'shipnewitem-'));
const results = [];
const check = (name, ok, info) => { results.push(!!ok); console.log(`${ok ? '✅' : '❌'} ${name}${info ? '（' + info + '）' : ''}`); };

global.setTimeout = (fn) => setImmediate(fn);   // 快轉 sleep
global.fetch = async (u) => { if (String(u).startsWith('https://sg.example/')) return { ok: true, arrayBuffer: async () => new ArrayBuffer(8) }; throw new Error('測試不連網 ' + u); };

/** 產生 SG出 格式的 xlsx：表頭照 xintea_zhengdan.py（商品名稱、商品SKU 在後面），rows = [[訂單編號, 商品名稱, 商品SKU], …] */
function sgOut(file, rows, { swap = false } = {}) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  execFileSync('py', ['-3', '-c', `import openpyxl,sys,json
rows=json.loads(sys.argv[2]); swap=sys.argv[3]=='1'
wb=openpyxl.Workbook(); ws=wb.active
h=['訂單編號','收件人','商品類型','商品名稱','商品SKU','商品數量','商城訂單編號']
if swap: h=['訂單編號','商品SKU','收件人','商品名稱','商品數量','商城訂單編號']
ws.append(h)
for o,n,s in rows:
  r=[None]*len(h); r[h.index('訂單編號')]=o; r[h.index('商品名稱')]=n; r[h.index('商品SKU')]=s
  ws.append(r)
wb.save(sys.argv[1])`, file, JSON.stringify(rows), swap ? '1' : '0']);
  return file;
}

let n = 0;
function load(W = {}) {
  const dir = path.join(TMP, 'm' + (++n)), DL = path.join(dir, 'DL');
  fs.mkdirSync(DL, { recursive: true });
  const src = fs.readFileSync(path.join(SRC_DIR, 'b2c-ship.js'), 'utf8').replace(/const DL = '.*?';/, `const DL = ${JSON.stringify(DL)};`);
  const file = path.join(dir, 'b2c-ship.under-test.js'); fs.writeFileSync(file, src);
  return { S: require(file)(Object.assign({ db: null, COL_JOB: 'jobs' }, W)), DL, dir };
}

(async () => {
  /* ---------- 切面 1：列出要查的 SKU ---------- */
  {
    const { S, DL } = load();
    const day = path.join(DL, '心茶1217');
    const a = sgOut(path.join(day, '心茶20261217SG出-1.xlsx'), [['1', '茶包禮盒', 'AA00350'], ['1', '小提袋', 'BAG01'], ['2', '茶包禮盒', 'AA00350'], ['3', '小提袋', ' bag01 ']]);
    const b = sgOut(path.join(DL, '無庫存訂單--------', '無庫存訂單 心茶1216-1單.xlsx'), [['9', '舊單小物', 'GIFT-S'], ['9', '', '']], { swap: true });
    const got = await S._test.readOrderSkus([a, b]);
    const skus = (got || []).map((x) => x.sku);
    check('1 讀出不重複的 SKU（今天的 SG出＋無庫存舊單）', JSON.stringify(skus) === JSON.stringify(['AA00350', 'BAG01', 'GIFT-S']), JSON.stringify(got));
    check('1 帶出品名', got && got.find((x) => x.sku === 'GIFT-S').name === '舊單小物' && got.find((x) => x.sku === 'BAG01').name === '小提袋');
    check('1 欄位位置不同也讀得到（用表頭文字找）', skus.includes('GIFT-S'));
    check('1 SKU 大小寫、前後空格不同算同一個', skus.filter((s) => s.toUpperCase() === 'BAG01').length === 1);
  }

  /* ---------- 切面 2：缺的品項分類（可建小物件／禮盒擋下） ---------- */
  {
    const { S, DL } = load();
    const day = path.join(DL, '心茶1217'); fs.mkdirSync(day, { recursive: true });
    fs.writeFileSync(path.join(day, '採購單_PO-0123.json'), JSON.stringify({ po_no: '#0123', items: [{ sku: 'AA00376', name: '新品', qty: 5 }] }));
    const poSkus = S._test.dayPoSkus(day);
    check('2 讀到今天採購單上的 SKU', poSkus instanceof Set && poSkus.has('AA00376'), JSON.stringify([...(poSkus || [])]));
    check('2 沒有採購單的資料夾 → 空的，不會出錯', S._test.dayPoSkus(path.join(DL, '心茶0101')).size === 0);
    const c = S._test.classifyMissing([{ sku: 'BAG01', name: '小提袋' }, { sku: 'aa00376', name: '新年款' }, { sku: 'X9', name: '《新年禮盒2027》喜茶' }], poSkus);
    check('2 一般小物件 → 可以建成小物件', c.small.length === 1 && c.small[0].sku === 'BAG01', JSON.stringify(c));
    check('2 在今天採購單上的 SKU（大小寫不同也算）→ 擋下、寫原因', c.blocked.some((x) => x.sku === 'aa00376' && /採購單/.test(x.why)));
    check('2 品名有「禮盒」→ 擋下、寫原因', c.blocked.some((x) => x.sku === 'X9' && /禮盒/.test(x.why)));
  }

  /* ---------- 切面 3：批量創建檔的手上庫存（小物件 999999、禮盒照舊 0） ---------- */
  {
    const S1 = require(path.join(SRC_DIR, 'b2c-start.js'))({ db: null, COL_JOB: 'jobs' });
    const out = path.join(TMP, 'newitem.xlsx');
    let err = null;
    try { await S1.makeNewItemXlsx(out, [{ sku: 'BAG01', name: '小提袋', stock: 999999 }, { sku: 'AA00376', name: '新年禮盒' }]); } catch (e) { err = e.message; }
    let rows = null;
    if (!err) rows = JSON.parse(execFileSync('py', ['-3', '-c', `import openpyxl,json,sys
ws=openpyxl.load_workbook(sys.argv[1]).worksheets[0]; h=[c.value for c in ws[1]]
print(json.dumps([{k:ws.cell(r,h.index(k)+1).value for k in ('庫存SKU','手上庫存','客戶','倉庫')} for r in range(2,ws.max_row+1)],ensure_ascii=False))`, out], { encoding: 'utf8', env: Object.assign({}, process.env, { PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' }) }));
    check('3 產生得出批量創建檔', !err && rows && rows.length === 2, err || JSON.stringify(rows));
    check('3 小物件手上庫存 999999', rows && rows[0]['庫存SKU'] === 'BAG01' && Number(rows[0]['手上庫存']) === 999999, JSON.stringify(rows && rows[0]));
    check('3 沒指定的（第 1 段禮盒）照舊 0', rows && rows[1]['庫存SKU'] === 'AA00376' && Number(rows[1]['手上庫存']) === 0, JSON.stringify(rows && rows[1]));
    check('3 客戶、倉庫沿用範本（汐止-心茶、汐止倉）', rows && rows[0]['客戶'] === '汐止-心茶' && rows[0]['倉庫'] === '汐止倉');
  }

  /* ---------- 切面 4：上傳流程（先查 → 問 → 建 → 再上傳） ---------- */
  const CREATE = '建成小物件（庫存 999999）', SKIP = '不建，照舊上傳', STOP = '停止', RECHECK = '已上傳，重新檢查';
  // sg：SG 已有的 SKU；answers：依序回答；batchWorks：批量創建會不會真的建好
  async function flow({ sg = ['AA00350'], rows = [['1', '茶包禮盒', 'AA00350'], ['2', '小提袋', 'BAG01']], answers = [], batchWorks = true,
    dryRun = false, manifest = null, withHelpers = true, poJson = null, badFile = false } = {}) {
    const have = new Set(sg.map((s) => s.toUpperCase()));
    const ev = [];   // 依序記事件：check／ask／make／batch／upload
    const asks = [], made = [];
    const W = withHelpers ? {
      sgMissingSkus: async (page, skus) => { ev.push('check'); return skus.filter((s) => !have.has(s.trim().toUpperCase())); },
      ask: async (ref, log, q) => { ev.push('ask'); asks.push(q); const v = answers.shift(); if (v === undefined) throw new Error('測試沒有準備答案：' + q.msg); return { value: v, by: '測試員' }; },
      makeNewItemXlsx: async (out, items) => { ev.push('make'); made.push(...items); fs.writeFileSync(out, 'x'); return { rows: items.length }; },
      sgBatchCreate: async (page, file) => { ev.push('batch'); if (batchWorks) for (const it of made) have.add(it.sku.toUpperCase()); return { preview: '' }; },
    } : {};
    const { S, DL } = load(W);
    const day = path.join(DL, '心茶1217');
    if (badFile) { fs.mkdirSync(day, { recursive: true }); fs.writeFileSync(path.join(day, '心茶20261217SG出-1.xlsx'), 'not xlsx'); }
    else sgOut(path.join(day, '心茶20261217SG出-1.xlsx'), rows);
    if (manifest) fs.writeFileSync(path.join(day, 'sg_uploads.json'), JSON.stringify(manifest));
    if (poJson) fs.writeFileSync(path.join(day, '採購單_PO-0123.json'), JSON.stringify(poJson));
    const uploads = [];
    const rec = (name) => ({ file_name: '123_' + name, created_at: new Date().toISOString(), completed_at: 'now', result_file_url: 'https://sg.example/r.xlsx',
      result_file_name: 'order_import_result_1.xlsx', completed_rows: 2, failed_rows: 0, total_rows: 2 });
    const page = { evaluate: async (fn, a) => {
      if (a && a.b64) { ev.push('upload'); uploads.push(a.name); return { status: 200, json: { filepath: '123_' + a.name }, text: '' }; }
      if (a && a.url === 'orders/import/list') return { status: 200, ok: true, json: { response: { data: uploads.map(rec) } }, text: '' };
      throw new Error('假 SG 沒有這個呼叫');
    } };
    const logs = []; let out = null, err = null;
    try { out = await S._test.uploadOrders(page, async (m) => logs.push(m), day, dryRun, false, { id: 'job1' }); } catch (e) { err = e.message; }
    return { out, err, ev, asks, made, uploads, logs, day };
  }

  let r = await flow({ sg: ['AA00350', 'BAG01'] });
  check('4a 品項都有 → 不問、照常上傳', !r.err && r.asks.length === 0 && r.uploads.length === 1 && r.ev[0] === 'check', r.err || r.ev.join(','));

  r = await flow({ answers: [CREATE] });
  check('4b 缺小物件 → 先問，選項有「建成小物件」', r.asks.length === 1 && r.asks[0].options.includes(CREATE) && /BAG01/.test(r.asks[0].msg) && /小提袋/.test(r.asks[0].msg), JSON.stringify(r.asks[0]));
  check('4b 選建 → 建檔手上庫存 999999', r.made.length === 1 && r.made[0].sku === 'BAG01' && r.made[0].stock === 999999, JSON.stringify(r.made));
  check('4b 建好之後才上傳（順序：查→問→建→傳）', r.ev.indexOf('batch') > -1 && r.ev.indexOf('batch') < r.ev.indexOf('upload') && !r.err, r.err || r.ev.join(','));
  check('4b 建立檔放在今天資料夾、檔名寫明小物件', fs.readdirSync(r.day).some((n) => /^心茶1217-SG創建小物件-\d{6}\.xlsx$/.test(n)), fs.readdirSync(r.day).join('、'));
  check('4b 結果記下建了哪些', r.out && r.out.newItems && r.out.newItems.created && r.out.newItems.created.includes('BAG01'), JSON.stringify(r.out && r.out.newItems));

  r = await flow({ answers: [STOP] });
  check('4c 選停止 → 不上傳、工作停下來並寫明原因', r.err && /停止/.test(r.err) && r.uploads.length === 0 && r.made.length === 0, r.err);

  r = await flow({ answers: [SKIP] });
  check('4d 選不建 → 不建、照舊上傳', !r.err && r.made.length === 0 && r.uploads.length === 1, r.err || '');
  check('4d 結果記下沒建的品項', r.out && r.out.newItems && r.out.newItems.skipped && r.out.newItems.skipped.includes('BAG01'), JSON.stringify(r.out && r.out.newItems));

  r = await flow({ rows: [['1', '《新年禮盒2027》喜茶', 'AA09999']], answers: [SKIP] });
  check('4e 只缺禮盒 → 問的時候沒有「建成小物件」，只能不建或停止', r.asks.length === 1 && !r.asks[0].options.includes(CREATE) && r.asks[0].options.includes(SKIP) && r.asks[0].options.includes(STOP), JSON.stringify(r.asks[0] && r.asks[0].options));
  check('4e 禮盒不會被建成 999999', r.made.length === 0 && r.uploads.length === 1);

  r = await flow({ rows: [['1', '小提袋', 'BAG01'], ['2', '新年款', 'AA00376']], poJson: { items: [{ sku: 'AA00376' }] }, answers: [CREATE] });
  check('4f 小物件＋採購單上的禮盒一起缺 → 只建小物件', r.made.length === 1 && r.made[0].sku === 'BAG01' && /AA00376/.test(r.asks[0].msg) && /採購單/.test(r.asks[0].msg), JSON.stringify(r.made) + ' ' + (r.asks[0] && r.asks[0].msg));

  r = await flow({ dryRun: true });
  check('4g 試跑 → 只列出會建哪些，不問、不建', r.asks.length === 0 && r.made.length === 0 && r.logs.some((l) => /試跑/.test(l) && /BAG01/.test(l)), r.logs.join(' / '));

  r = await flow({ manifest: { batches: [[{ kind: '今天', name: '心茶20261217SG出-1.xlsx', ok: 2, fail: 0, total: 2, result: 'nope.xlsx' }]] } });
  check('4h 同一批重跑（不重傳）→ 不檢查', !r.ev.includes('check'), r.ev.join(','));

  r = await flow({ answers: [CREATE, SKIP], batchWorks: false });
  check('4i 自動建立沒生效 → 再問，可選「已上傳，重新檢查」', r.asks.length === 2 && r.asks[1].options.includes(RECHECK), JSON.stringify(r.asks.map((q) => q.options)));
  check('4i 第二次選不建 → 照舊上傳', !r.err && r.uploads.length === 1, r.err || '');

  r = await flow({ withHelpers: false });
  check('4j 工作程式沒接上新品檢查 → 照舊上傳、不出錯', !r.err && r.uploads.length === 1 && r.logs.some((l) => /新品/.test(l)), r.err || r.logs.join(' / '));

  r = await flow({ badFile: true });
  check('4k SKU 讀不到 → 寫 ⚠、照舊上傳（跟以前一樣，缺的單進無庫存）', !r.err && r.uploads.length === 1 && r.logs.some((l) => /⚠/.test(l)), r.err || r.logs.join(' / '));

  const ok = results.every(Boolean);
  console.log(`\n${results.filter(Boolean).length}/${results.length} 通過`);
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
