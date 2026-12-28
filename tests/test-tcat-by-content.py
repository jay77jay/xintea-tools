# 2026-12-28：檔名沒寫「黑貓」的黑貓託運單要讀得到；認不出的要用 🛑 講出來。全部是假資料
# 用法：py -3 test-tcat-by-content.py [心茶自動化 資料夾]
import sys, os, json, subprocess, tempfile, datetime
A = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "心茶自動化")
sys.stdout.reconfigure(encoding="utf-8")
import pymupdf
root = tempfile.mkdtemp(prefix="xt_tcat_"); mmdd = datetime.date.today().strftime("%m%d"); ymd = datetime.date.today().strftime("%Y%m%d")
dd = os.path.join(root, "心茶" + mmdd); os.makedirs(dd)
T = ["契約", "月結", "包裹查詢", "號碼", "910000000001"]           # 真的黑貓單關鍵字也會被拆成兩行
def pdf(name, pages, size=(595, 842)):
    d = pymupdf.open()
    for lines in pages:
        p = d.new_page(width=size[0], height=size[1])
        for i, t in enumerate(lines): p.insert_text((60, 80 + i * 20), t, fontname="china-t")
    d.save(os.path.join(dd, name))
pdf("托運單2026X Ｂ Ｃ.pdf", [T, T])
pdf("托運單尾頁空白.pdf", [T, []])
pdf(f"{ymd}_官網訂單_黑貓 託運單.pdf", [["x"]])
pdf("託運單認不出.pdf", [["不知道哪一家"]])
pdf("託運單混到別家.pdf", [T, ["交貨便", "取件人"]])
pdf("託運單沒有單號.pdf", [T[:4]])
pdf("託運單號碼太長.pdf", [T[:4] + ["91000000000123"]])
pdf(f"{ymd}_官網訂單_711 託運單.pdf", [["交貨便 1 收件資料 " * 3] * 14])
pdf(f"{ymd}_看不出種類.pdf", [["x"]])
pdf("心茶自建新竹託運單.pdf", [["x"]], (283, 283))
pdf("託運單_黑貓_出廠1228_#1-12.pdf", [T])
r = subprocess.run([sys.executable, os.path.join(A, "xintea_stage2.py"), "pdfs", "--mmdd", mmdd], capture_output=True, env={**os.environ, "XT_DOWNLOADS": root, "PYTHONUTF8": "1"})
o = r.stdout.decode("utf-8"); R = json.loads(o[o.index("RESULT_JSON: ") + 13:].splitlines()[0])
up = [os.path.basename(x) for x in R["pdfs"]]; W = R["warnings"]; bad = 0
def ck(n, ok, info=""):
    global bad; bad += not ok; print("✅" if ok else "❌", n, "" if ok else info)
ck("檔名沒寫黑貓、內容是黑貓 → 上傳", "托運單2026X Ｂ Ｃ.pdf" in up, up)
ck("最後一頁空白也認得", "托運單尾頁空白.pdf" in up, up)
ck("認得的不再提醒「沒有讀進去」", not any("2026X" in w for w in W), W)
ck("檔名有寫黑貓的照舊上傳", f"{ymd}_官網訂單_黑貓 託運單.pdf" in up, up)
for n in ("託運單認不出.pdf", "託運單混到別家.pdf", "託運單沒有單號.pdf", "託運單號碼太長.pdf"):
    w = [x for x in W if n in x]
    ck(f"{n}：不上傳、只講一次、🛑 開頭", n not in up and len(w) == 1 and w[0].startswith("🛑"), (n in up, w))
ck("看不出是明細還是託運單 → 🛑", any("看不出種類" in w and w.startswith("🛑") for w in W), W)
ck("🛑 排在其他提醒前面", [w.startswith("🛑") for w in W] == sorted([w.startswith("🛑") for w in W], reverse=True) and any(not w.startswith("🛑") for w in W), W)
ck("7-11 照舊裁切後上傳", f"{ymd}_官網訂單_711 託運單裁切.pdf" in up, up)
ck("標籤尺寸的新竹單照舊直接上傳", "心茶自建新竹託運單.pdf" in up, up)
ck("出貨頁自己產生的黑貓列印檔不會再上傳", not any("出廠1228" in x for x in up), up)
print(f"{'全部通過' if not bad else str(bad) + ' 項失敗'}"); sys.exit(bool(bad))
