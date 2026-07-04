# Launch Checklist

## 目標網址

```text
https://games.tinydreamlab.com/connect4
```

## 1. 先部署後端

部署前，在 `app` 資料夾先跑：

```bash
npm run deploy:check
```

建議服務：Render / Railway / Fly.io。

後端設定：

```text
Root Directory: app
Build Command: npm run build:server
Start Command: npm start
Health Check Path: /health
Node Version: 20+
```

後端環境變數：

```text
CLIENT_ORIGIN=https://games.tinydreamlab.com
```

大部分部署平台會自動提供 `PORT`，不用手動填。只有平台要求時才填 `PORT`。

部署完成後，確認：

```text
https://你的後端網址/health
```

應回傳：

```json
{ "ok": true }
```

## 2. 設定後端子網域

在 Cloudflare DNS 加：

```text
Type: CNAME
Name: connect4-api
Target: 後端平台提供的網域
```

確認：

```text
https://connect4-api.tinydreamlab.com/health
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
