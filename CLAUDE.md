# CLAUDE.md — xintea-tools

## 溝通與做法

- 以繁體中文回覆；專有名詞第一次出現先用白話解釋。
- Jay 提出設計時，先查現行程式已經做到哪裡、有哪些現成方案，再給建議（附理由與代價）。
- 改程式：先講根本原因 → 先寫測試看到紅燈 → 改之前先留退路（見下一條）→ 更新版本號 → `node --check` → 測試轉綠。
- 留退路：在 git 的程式（這個 repo、`心茶自動化\B2B`、`shipment\`）改之前先確認 git 是乾淨的，改完提交並推送，不再存 `.bak_…`。不在 git 的（`xintea_stage2.py`、`shipment_handoff.md`）照舊先備份 `.bak_…`。
- 規格與實作紀錄寫在 `b2b-worker-jobs.md`（各節「實作狀態」寫版本號、備份檔名、測試結果、還沒驗證的地方）。
- 讀 Firestore 正式工作紀錄前要先問 Jay。

## 程式在哪裡

- 這個 repo 只有網頁（GitHub Pages）、規格、測試。
- 工作程式（`b2b-worker.js`、`b2c-start.js`、`b2c-ship.js`）在 `D:\AI Design Project\心茶自動化\B2B`，GitHub 私人 repo `jay77jay/xintea-b2b-worker`。`.gitignore` 是白名單，新增程式檔要在裡面加一行；`credentials.json`、`firebase-key.json`、`chrome-profile` 不可進 git。
- 推上 GitHub 不會自動部署：公司電腦要 pull（或直接在那裡改），再重新啟動。換電腦要自己補 `credentials.json`、`firebase-key.json`，並跑 `npm install`。
- `shipment\shipment.html`、`agent-driver.js` 在私人 repo `jay77jay/shipment`（註解不可寫真實收件人個資）；`xintea_stage2.py` 只在公司電腦，雲端 session 改不到也測不到。`tests/` 裡的測試大多要傳這些資料夾（或 B2B 資料夾）的路徑才跑得起來。
- 公司電腦的程式改完要：shipment.html 分頁重新整理、b2b-worker 重新啟動。
- PR 一律用 merge commit 合併；沒有 CI，合併後看 Pages 有沒有更新到新版本字串。

## OCR（圖片文字辨識）開發借鏡

適用於所有要從 PDF／圖片讀字的功能（shipment 託運單比對、往後任何單據辨識）。來源：暮雨專案「新竹自印單讀不到」的經驗＋Tesseract 官方文件〈Improving the quality of the output〉。

名詞：
- **OCR**：把圖片裡的字認成文字。
- **Tesseract.js**：在瀏覽器裡跑的 OCR 函式庫（shipment.html 用 5.0.4，從 jsdelivr CDN 載入）。
- **語言檔**：辨識某種文字要下載的資料；`eng`（英數）只有幾 MB，`chi_tra`（繁中）大很多也慢很多。
- **文字層**：有些 PDF 裡的字本來就是文字（可以選取複製），不用 OCR 就讀得到。
- **白名單（whitelist）**：限定 OCR 只能認出哪些字元（例如只有 0-9、A-Z），減少把 0 認成 O 之類的錯。
- **二值化**：把圖片轉成只有黑白兩色，讓字的邊緣清楚。
- **編輯距離**：兩串字要改幾個字才會一樣（YY6111469930 和 YY6111469980 差 1）。

原則（照順序用，前面的便宜、後面的貴）：
1. **先讀文字層**（pdf.js `getTextContent`），讀得到就不用 OCR。
2. **條碼／QR 先解**；解不出來再 OCR。
3. **OCR 只做在對不到的單上**：第一輪照舊；第二輪只處理第一輪對不到的頁，大部分單子不會變慢。
4. **第二輪限縮範圍**：只用 `eng` 語言檔＋白名單（訂單編號、電話用得到的字元），只裁要讀的那一塊。
5. **辨識前先處理圖片**：放大到字高約 30 像素以上（例如 pdf.js scale 3～4 或裁切後再放大）、轉灰階、二值化；可試 `tessedit_pageseg_mode` 6（一塊文字）或 11（零散文字）。
6. **只跟已知答案比，允許錯一兩個字**：候選只用這一批「還沒配到託運單」的訂單的編號與電話；編輯距離 ≤1（電話）、≤2（長訂單編號）。
7. **剛好一筆符合才自動配**；兩筆以上或零筆 → 照樣交給人工。寧可多交人工，也不能配錯人。
8. **量了才算數**：改之前、改之後用同一套真實檔案跑，記「認出 X、要人工 Y」，並分物流商／單據種類記，才知道哪一種單在拖累。
9. 共用一個 worker（不要每頁重建）；第二輪用另一個 `eng` worker，第一次用到才建立。
10. CDN 只用允許的來源，版本寫死（例如 `tesseract.js@5.0.4`）。
