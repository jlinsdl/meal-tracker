# Meal Tracker

把餐點照片傳給 AI agent，由它估算營養並記錄，再回覆今天離目標還差多少。
agent 可以更換；資料存在自己的 Cloudflare 帳號。開發中。

## 開發

需要 Node.js 22.19 以上。

```sh
npm ci
npm run dev     # 在本機啟動
npm run check   # 合併前的全部檢查
```

## 流程

1. 從 `main` 開分支：`feat/…`、`fix/…`、`chore/…`、`docs/…`。
2. 開 PR。`premerge` 會檢查個資與金鑰、格式、型別、測試、建置和套件漏洞。
3. 檢查全部通過才合併，使用 squash merge。

這個 repo 是公開的：不放金鑰、個人目標、體重或飲食紀錄。測試一律用假資料。
