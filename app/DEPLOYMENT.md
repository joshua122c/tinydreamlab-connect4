# 四子棋 Connect Four Online 部署筆記

## 本機開發

安裝依賴後，在 `app` 資料夾執行：

```bash
npm run dev
npm run server
```

預設前端是 `http://127.0.0.1:5173`，線上對戰伺服器是 `http://localhost:3001`。

## 手機同 Wi-Fi 測試

在 `app` 資料夾執行：

```bash
npm run dev:lan
npm run server
```

手機打開電腦的 LAN IP 與 Vite 端口，例如：

```text
http://192.168.x.x:5174
```

## 環境變數

可參考 `.env.example`。

前端需要：

```text
VITE_SOCKET_URL=https://你的後端網址
VITE_BASE_PATH=/connect4/
```

後端需要：

```text
CLIENT_ORIGIN=https://games.tinydreamlab.com
```

本機測試可把 `CLIENT_ORIGIN` 設為 `*`。正式上線建議填前端正式網址。大部分部署平台會自動提供 `PORT`，只有平台要求時才需要手動填。

## 目標網址

你的目標正式網址是：

```text
https://games.tinydreamlab.com/connect4
```

因此前端正式建置要設定：

```text
VITE_BASE_PATH=/connect4/
```

這會讓 JS/CSS/logo/頭像等資源都從 `/connect4/` 底下載入。

## 建議部署架構

前端：

```text
https://games.tinydreamlab.com/connect4
```

後端 Socket.IO：

```text
https://connect4-api.tinydreamlab.com
```

目前後端是 Node.js + Express + Socket.IO，不能只靠靜態 Pages 託管。最簡單做法是把後端放 Render / Railway / Fly.io，再在 Cloudflare DNS 加一個 `connect4-api` 子網域指向後端平台。

## 前端部署到 Cloudflare Pages

建議用 Cloudflare Pages，因為你的網域已經在 Cloudflare。

設定：

```text
Root Directory: app
Build Command: npm run build:connect4
Output Directory: dist
Custom Domain: games.tinydreamlab.com
Node Version: 20+
Environment Variables:
  VITE_SOCKET_URL=https://connect4-api.tinydreamlab.com
```

`npm run build:connect4` 會自動使用 `/connect4/` 子路徑建置，並輸出：

```text
dist/connect4/index.html
dist/connect4/assets/...
dist/_redirects
```

Cloudflare Pages 的 Output Directory 仍然填 `dist`。

專案也已加入 `wrangler.jsonc`：

```text
name: tinydreamlab-connect4
pages_build_output_dir: ./dist
```

若 `games.tinydreamlab.com` 已經指向其他 Pages 專案，可保留原有 DNS，改用
`wrangler.connect4-route.jsonc` 內的 Worker route，只攔截：

```text
https://games.tinydreamlab.com/connect4
https://games.tinydreamlab.com/connect4/*
```

部署 route Worker：

```bash
npx wrangler deploy --config wrangler.connect4-route.jsonc
```

## 後端部署

建議平台：Render / Railway / Fly.io。

設定：

```text
Root Directory: app
Build Command: npm run build:server
Start Command: npm start
Health Check Path: /health
Node Version: 20+
Environment Variables: PORT, CLIENT_ORIGIN
```

`CLIENT_ORIGIN` 要填前端正式網址，例如：

```text
CLIENT_ORIGIN=https://games.tinydreamlab.com
```

專案根目錄已加入 `render.yaml`，可作為 Render Blueprint 範本：

```text
Service name: tinydreamlab-connect4-api
Root Directory: app
Build Command: npm install && npm run build:server
Start Command: npm start
Health Check Path: /health
```

後端部署完成後，可在 Cloudflare DNS 設定：

```text
Type: CNAME
Name: connect4-api
Target: 後端平台提供的網域
Proxy: 依後端平台要求設定
```

前端的 `VITE_SOCKET_URL` 要填：

```text
https://connect4-api.tinydreamlab.com
```

## 上線後檢查

1. 首頁能正常打開。
2. 雙人對戰能完成一局。
3. 單人遊戲三個難度都能開始。
4. 線上對戰可建立房間。
5. 分享連結打開後會自動填入房間碼。
6. 兩部手機能即時同步落子。
7. 悔棋、投降、再來一局、離開房間都能同步。
8. 對戰紀錄能在同一瀏覽器保存最近 20 場。

## 上線前指令

```bash
npm run deploy:check
```

這會依次執行測試、後端正式編譯、編譯後後端 `/health` 檢查、`/connect4/` 前端正式建置，以及 Cloudflare Pages 輸出檢查。

若只想做普通本機建置，可執行：

```bash
npm run build
```
