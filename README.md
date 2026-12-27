# 2026 K-Pop 歌曲分級表

## 檔案結構
    index.html           版面
    style.css            樣式
    app.js               分級、拖曳、同步、播放器、備份
    firebase-config.js   Firebase 金鑰（自行填寫）
    database.rules.json  資料庫安全規則
    songs.json           曲庫
    tools/songs.csv      新歌清單
    tools/build_songs.py 整理腳本

## 本機執行
在專案資料夾執行 `python -m http.server 8000`，開啟 http://localhost:8000
（直接雙擊 index.html 無法讀取 songs.json，YouTube 也無法嵌入。）

## Firebase 設定
1. 建立專案與網頁應用程式，把設定貼到 firebase-config.js。
2. Authentication → 登入方式 → 啟用「匿名」。
3. 建立 Realtime Database，在「規則」貼上 database.rules.json。
4. 部署到 Firebase Hosting、GitHub Pages 等，並把網域加入 Authentication 的授權網域。

知道房間碼的人就能讀寫該房間，請只分享給朋友。
匯入備份會取代目前排榜。單機模式的排榜不會自動帶進房間，請先匯出再匯入。

## 新增歌曲
在 tools/songs.csv 填入資料（gender: female/male；groupType: group/solo；日期 YYYY-MM-DD），
執行 `python tools/build_songs.py`。自動搜尋到的影片請人工確認；YouTube API 有每日配額。
正式使用前可刪除 songs.json 裡的 demo- 示範資料。
