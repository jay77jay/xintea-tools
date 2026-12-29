// 2026-12-29：心茶把黑貓單拆成「… 訂單1.pdf」「… 訂單2.pdf」「… 托運單 1.pdf」→ 訂單明細沒認出來、沒上傳
// 用法：node test-stage2-names.js <放 xintea_stage2.py 的資料夾>（只測檔名判斷，不碰真的資料夾）
'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), { execFileSync } = require('child_process');
const DIR = path.resolve(process.argv[2]);
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'stage2names-'));
const results = [];
const check = (n, ok, info) => { results.push(!!ok); console.log(`${ok ? '✅' : '❌'} ${n}${info ? '（' + info + '）' : ''}`); };
const py = (code, ...a) => JSON.parse(execFileSync('py', ['-3', '-X', 'utf8', '-B', '-c', `import sys,json\nsys.path.insert(0,sys.argv[1])\nimport xintea_stage2 as s\n${code}`, DIR, ...a], { encoding: 'utf8' }));
const detail = (names) => py('print(json.dumps([s.is_order_detail(n) for n in json.loads(sys.argv[2])]))', JSON.stringify(names));
let k = 0;
const pairs = (names) => { const d = path.join(TMP, String(++k)); fs.mkdirSync(d); names.forEach((n) => fs.writeFileSync(path.join(d, n), '')); return py('print(json.dumps(s.check_pairs(sys.argv[2],"20261229")))', d); };

const yes = ['20261229_官網訂單_黑貓（宅配） 訂單1.pdf', '20261229_官網訂單_黑貓（宅配） 訂單 2.pdf', '20261229_官網訂單_黑貓 訂單-3.pdf', '20261229_官網訂單_黑貓 訂單(1).pdf', '20261229_官網訂單_711 訂單 .pdf', '訂單明細.pdf'];
const no = ['20261229_官網訂單_黑貓（宅配） 托運單2.pdf', '採購單_PO-0846.pdf', '20261229_官網訂單_黑貓.pdf', '20261229_訂單20261229021210478.pdf'];
check('有編號的「訂單1／訂單 2／訂單-3／訂單(1)」都認得', detail(yes).every(Boolean), JSON.stringify(detail(yes)));
check('託運單、採購單、其他檔不會被當成訂單明細', !detail(no).some(Boolean), JSON.stringify(detail(no)));

const T = '20261229_官網訂單_黑貓（宅配） ';
let w = pairs([1, 2, 3].flatMap((i) => [`${T}托運單${i === 1 ? ' ' : ''}${i}.pdf`, `${T}訂單${i}.pdf`]));
check('三組都齊：不提醒', !w.length, w.join('；'));
w = pairs([`${T}托運單1.pdf`, `${T}托運單2.pdf`, `${T}訂單1.pdf`]);
check('少了訂單2：提醒', w.length === 1 && /托運單2/.test(w[0]), w.join('；'));
w = pairs([`${T}托運單1.pdf`, `${T}托運單2.pdf`, `${T}訂單.pdf`]);
check('託運單分兩檔、訂單只有一檔沒編號：不提醒', !w.length, w.join('；'));
w = pairs([`${T}托運單.pdf`, `${T}訂單1.pdf`, `${T}訂單2.pdf`]);
check('託運單一檔、訂單分兩檔：不提醒', !w.length, w.join('；'));
w = pairs(['20261229_官網訂單_全家 託運單.pdf', '20261229_官網訂單_全家 託運單裁切.pdf']);
check('沒編號的照舊：缺訂單會提醒', w.length === 1, w.join('；'));

const bad = results.filter((x) => !x).length;
console.log(bad ? `失敗 ${bad}/${results.length}` : `全部通過 ${results.length}/${results.length}`);
process.exit(bad ? 1 : 0);
