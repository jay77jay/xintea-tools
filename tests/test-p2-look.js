// UX 優化規格 P2（2026-12-16）：統一外觀、外框登入一次、手機底部分頁、嵌入時藏大標題、改名、版本號放最底部
// 用法：node test-p2-look.js [xintea-tools 資料夾]
'use strict';
const fs = require('fs'), path = require('path');
const DIR = path.resolve(process.argv[2] || path.join(__dirname, '..'));
const read = (f) => fs.readFileSync(path.join(DIR, f), 'utf8');
const hub = read('index.html'), ship = read('xintea-ship.html'), b2b = read('xintea-b2b.html'), gift = read('xintea-giftbox.html');
const results = [];
const check = (name, ok, info) => { results.push(!!ok); console.log(`${ok ? '✅' : '❌'} ${name}${info ? '（' + info + '）' : ''}`); };
const scripts = (h) => [...h.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join('\n');

// ---- 版本 ----
const v = (h, re) => (h.match(re) || [])[1];
check('外框版本 > xintea-hub-2026-12-16-1', v(hub, /const VERSION = '(xintea-hub-[\d-]+)'/) > 'xintea-hub-2026-12-16-1');
check('出貨頁版本 > xintea-ship-2026-12-16-2', v(ship, /const VERSION = '(xintea-ship-[\d-]+)'/) > 'xintea-ship-2026-12-16-2');
check('B2B 版本 > v2026-12-16-1', v(b2b, /const APP_VERSION = '(v[\d-]+)'/) > 'v2026-12-16-1');
check('禮盒版本 v1.23.0（2026-12-16）', /const APP_VERSION = 'v1\.23\.0';/.test(gift) && /const APP_VERSION_DATE = '2026-12-16';/.test(gift));

// ---- 不能動的東西 ----
check('出貨頁設定邏輯沒變', ship.includes("const editable = !!user && (isAdmin() || !(S.admins || []).length);")
  && ship.includes("const isAdmin = () => !!user && (S.admins || []).map((x) => x.toLowerCase()).includes(user.email.toLowerCase());")
  && ship.includes("const can = (gate) => !!user && ((S.gates || {})[gate] !== 'admin' || isAdmin());")
  && ship.includes("doc('_settings').set({ admins, gates, updatedAt: new Date().toISOString(), updatedBy: user.email })"));
check('出貨頁送出格式沒變', ship.includes("addJob({ type: 'b2cStart', label, windowDays, dryRun: dry, hctDate: hctDate || null, mmdd: md(t), shipFrom, shipTo })"));
check('B2B 舊版偵測格式沒變', /const APP_VERSION = 'v[\d-]+';/.test(b2b) && /id="staleBar"/.test(b2b) && /id="staleReload"/.test(b2b));

// ---- 嵌入偵測（三頁都在 <head> 最前面加 class） ----
for (const [n, h] of [['出貨頁', ship], ['B2B', b2b], ['禮盒', gift]]) {
  const head = h.slice(0, h.indexOf('</head>'));
  check(`${n}：在外框裡時 <html> 加 embedded`, /window\.self !== window\.top[\s\S]{0,120}classList\.add\('embedded'\)/.test(head));
}
check('出貨頁：嵌入時藏大標題、登入鈕、使用者名', /html\.embedded header h1/.test(ship) && /html\.embedded #loginBtn/.test(ship) && /html\.embedded #who/.test(ship));
check('B2B：嵌入時藏標題列、分頁列貼頂', /html\.embedded header\s*\{[^}]*display:\s*none/.test(b2b) && /html\.embedded nav\s*\{[^}]*top:\s*0/.test(b2b));
check('B2B：嵌入時登入卡片改說「請按上方『Google 登入』」', /class="embed-only"[^>]*>請按上方「Google 登入」/.test(b2b) && /html\.embedded #btnLogin/.test(b2b));
check('禮盒：嵌入時藏標題區、上方留白 12px', /html\.embedded header\s*\{[^}]*display:\s*none/.test(gift) && /html\.embedded body\s*\{[^}]*padding-top:\s*12px/.test(gift));
check('禮盒：嵌入時登入列改說「請按上方『Google 登入』」', /class="embed-only"[^>]*>請按上方「Google 登入」/.test(gift) && /html\.embedded #login-btn/.test(gift));

// ---- 外框登入 ----
check('外框載入 Firebase 登入', /firebase-app-compat\.js/.test(hub) && /firebase-auth-compat\.js/.test(hub));
check('外框用同一個 Firebase 專案', /projectId: "ezfun-warehouse-billing"/.test(hub));
check('外框有登入／登出按鈕與名字', /id="hubLogin"/.test(hub) && /id="hubWho"/.test(hub) && /signInWithPopup/.test(scripts(hub)) && /signOut\(\)/.test(scripts(hub)));
check('外框只寫產能燈號設定 _loadSettings，其他都只讀（2026-12-28）', (hub.match(/\.set\(|\.update\(|\.add\((?!')|\.delete\(/g) || []).filter((x) => x !== '.add(').length === 1 && /doc\('_loadSettings'\)\.set\(/.test(hub));

// ---- 手機底部分頁 ----
check('外框有 640px 以下的手機版規則', /@media \(max-width:\s*639px\)/.test(hub));
check('底部分頁短字：出貨／比對／B2B／禮盒', ["short: '出貨'", "short: '比對'", "short: 'B2B'", "short: '禮盒'"].every((s) => hub.includes(s)));

// ---- 改名 ----
check('外框分頁改「🎁 禮盒每日增加數」', hub.includes("name: '🎁 禮盒每日增加數'") && !hub.includes('禮盒・用料'));
check('B2B 分頁改「B2B 用料」', /<button data-v="mat">B2B 用料<\/button>/.test(b2b));
check('B2B 用料頁標題改「B2B 目前總需要用料（茶點、茶包）」', b2b.includes('B2B 目前總需要用料（茶點、茶包）'));
check('禮盒第 11 張卡片沒改', gift.includes('用料統計（茶包／茶點）'));

// ---- 外觀 ----
check('B2B 主色改藍（標題列白底、按鈕藍）', /--pri:#2b6cb0/.test(b2b) && /header\{background:#fff/.test(b2b) && /button\.btn\{[^}]*background:var\(--pri\)/.test(b2b));
check('B2B 完成狀態仍是綠色', /\.tag\.ok\{background:var\(--g2\);color:var\(--g\)\}/.test(b2b));
check('禮盒不再用襯線字、不載 Google Fonts', !/Noto Serif TC/.test(gift) && !/fonts\.googleapis\.com/.test(gift));
check('禮盒主色改藍、底色改淺灰', /--moss:#2b6cb0;/i.test(gift) && /--cream:#f6f7f9;/i.test(gift));
check('禮盒點綴色保留（金、藍灰）', /--gold:#C9853B;/.test(gift) && /--info:#3E6B78;/.test(gift));

// ---- 版本號放最底部 ----
check('出貨頁版本移到最底部', /<footer[^>]*>[\s\S]{0,80}id="ver"/.test(ship) && !/<div class="sub" id="ver"><\/div>/.test(ship));
check('B2B 最底部有版本', /<footer[^>]*id="verFoot"/.test(b2b) && /verFoot'\)\.textContent/.test(b2b));
check('禮盒最底部有版本、標題下的拿掉', /<footer[^>]*id="ver-foot"/.test(gift) && !/id="version-tag"/.test(gift));

const pass = results.filter(Boolean).length;
console.log(pass === results.length ? `\n✅ 全部 ${pass} 項通過` : `\n❌ ${results.length - pass} 項沒過（${pass}/${results.length}）`);
process.exit(pass === results.length ? 0 : 1);
