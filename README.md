# snapeat

把餐點照片傳給 AI agent，由它估算營養並記錄，再回覆今天離目標還差多少。
agent 可以更換；資料存在自己的 Cloudflare 帳號。開發中。

## 開發

需要 Node.js 22.19 以上。

```sh
npm ci
npm run dev     # 在本機啟動
npm run check   # 合併前的全部檢查
```

## 登入

使用 Google 登入，只取帳號識別碼，不取姓名和 Email。能新增自訂連接器的 app 貼上 `/mcp` 網址，就會帶使用者來登入。目前只實測過 Claude。

1. 在 Google Cloud 建立「網頁應用程式」用戶端，重新導向 URI 填 `https://服務網址/auth/google`。
2. 在自己的終端機執行 `npx wrangler secret put GOOGLE_CLIENT_ID` 和 `npx wrangler secret put GOOGLE_CLIENT_SECRET`。
3. 擁有者執行一次 `npm run owner:link -- https://服務網址`，把自己的 Google 帳號綁到現有資料。

## 網頁

`web/` 是使用者看到的頁面，由同一個服務提供。登入後首頁直接帶著本人的紀錄；沒登入只會看到歡迎畫面。

「手繪」風格的插圖放在 `web/painted/`，由 `python scripts/paint.py web/painted` 畫出來（需要 numpy、scipy、Pillow）。

## 流程

1. 從 `main` 開分支：`feat/…`、`fix/…`、`chore/…`、`docs/…`。
2. 開 PR。`premerge` 會檢查個資與金鑰、格式、型別、測試、建置和套件漏洞。
3. 檢查全部通過才合併，使用 squash merge。

這個 repo 是公開的：不放金鑰、個人目標、體重或飲食紀錄。測試一律用假資料。
