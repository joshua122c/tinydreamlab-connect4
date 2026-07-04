# 四子棋 Connect Four Online

手機優先的網頁版四子棋遊戲，支援：

- 單人遊戲
- 雙人同機對戰
- 雙人線上即時對戰

目標正式網址：

```text
https://games.tinydreamlab.com/connect4
```

建議線上對戰後端網址：

```text
https://connect4-api.tinydreamlab.com
```

## 專案結構

```text
app/                 前端與後端主程式
app/src/             React 遊戲畫面與遊戲邏輯
app/server/          Socket.IO 線上對戰後端
app/tests/           核心邏輯測試
app/scripts/         建置與部署檢查腳本
render.yaml          Render 後端部署範本
```

## 本機啟動

在 `app` 資料夾：

```bash
npm install
npm run dev
npm run server
```

手機同 Wi-Fi 測試：

```bash
npm run dev:lan
npm run server
```

## 部署前檢查

在 `app` 資料夾：

```bash
npm run deploy:check
```

這會執行：

1. 核心測試
2. 後端正式編譯
3. 編譯後後端 `/health` 檢查
4. `/connect4/` 前端正式建置
5. Cloudflare Pages 輸出檔案檢查

## 部署文件

詳細步驟：

- [部署筆記](app/DEPLOYMENT.md)
- [上線清單](app/LAUNCH_CHECKLIST.md)
