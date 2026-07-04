# Launch Checklist

## 目標網址

```text
https://games.tinydreamlab.com/connect4
```

## 1. 先跑部署前檢查

部署前，在 `app` 資料夾先跑：

```bash
npm run deploy:check
```

## 2. 部署線上對戰 API

線上對戰 API 使用 Cloudflare Worker + Durable Object。

```bash
npx wrangler deploy --config wrangler.connect4-api.jsonc
```

部署完成後，確認：

```text
https://connect4-api.tinydreamlab.com/health
```

應回傳：

```json
{ "ok": true, "runtime": "cloudflare-workers" }
```

## 3. 部署前端到 Cloudflare Pages

Cloudflare Pages 設定：

```text
Project name: tinydreamlab-connect4
Root Directory: app
Build Command: npm run build:connect4
Build Output Directory: dist
Node Version: 20+
Custom Domain: games.tinydreamlab.com
```

前端環境變數：

```text
VITE_SOCKET_URL=https://connect4-api.tinydreamlab.com
```

目前 `npm run build:connect4` 已預設使用這個 API 網址。

## 4. 上線後測試

```text
https://games.tinydreamlab.com/connect4
```

檢查：

1. 首頁 logo 和頭像正常。
2. 單人遊戲可開始。
3. 雙人對戰可完成一局。
4. 線上對戰可建立房間。
5. 分享連結可打開並自動填入房間碼。
6. 兩部手機可即時落子同步。
7. 悔棋、投降、再來一局可同步。
8. 對戰紀錄可保存。
