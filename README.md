# xintea-tools

心茶工作台：https://jay77jay.github.io/xintea-tools/

| 分頁 | 單獨網址 | 用途 |
|---|---|---|
| 🚚 B2C 出貨 | xintea-ship.html | ① 出貨開始、② 第 2 段、送印、確認出貨、關卡權限設定 |
| 🔍 出貨比對 | http://localhost:8080/shipment.html | 公司電腦本機的 shipment.html（要先開 start-shipment.bat；手機、別台電腦打不開；第一次在分頁裡要再登入一次 Google） |
| 📦 B2B 生產回報 | xintea-b2b.html | 同仁回報、用料、月底清單、搜尋新訂單、掃描 SG 接收 |
| 🎁 禮盒・用料 | xintea-giftbox.html | 每日禮盒增加數、SG 採購單匯出、用料統計 |

搜尋新訂單可設定日期區間；缺生產單或託運單的採購單一樣建立，卡片會標示缺什麼，可再按鈕搜尋下載。工作程式要配合的欄位見 [b2b-worker-jobs.md](b2b-worker-jobs.md)。

`index.html` 只是外框（分頁＋iframe），三個頁面各自獨立，原本的網址與 QR 碼照常可用。按鈕送出的工作由公司電腦上的 B2B 工作程式（b2b-worker.js）執行。
