# 《骸樹低語：盧恩協議》專案文件與程式碼即時檢視站

- **公開觀看網址（GitHub Pages）**：https://zhazha1129.github.io/yggdrasil-docs/
- **同步來源專案（私人儲存庫）**：`ZHAZHA1129/yggdrasil-severed-protocol`（`main` 分支）

讓原始專案維持 **Private（私人）**，訪客只需開啟 GitHub Pages 網址即可用 Notion × GitHub 風格瀏覽最新企劃書（支援表格、Mermaid 流程圖、GitHub Alerts、里程碑進度條、右側目錄）、完整程式碼檔案樹與 Commit 紀錄。

---

## 讓 GitHub Pages 全自動同步（只需設定 1 次，約 1 分鐘）

本儲存庫已內建自動同步工作流 [`.github/workflows/sync-and-deploy.yml`](./.github/workflows/sync-and-deploy.yml)（每 15 分鐘自動檢查並重新部署，亦可手動觸發或由來源專案 push 即時觸發）。

因為來源儲存庫 `ZHAZHA1129/yggdrasil-severed-protocol` 是**私人專案**，請補上 1 組唯讀 Token 授權給本儲存庫的 GitHub Actions：

1. 到 GitHub：**Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**
   - **Repository access**：選擇 *Only select repositories* → 只勾選 `ZHAZHA1129/yggdrasil-severed-protocol`
   - **Permissions → Repository permissions**：只將 **Contents** 設為 **Read-only**（Metadata 會自動為 Read-only）
   - 產生並複製 `github_pat_...`
2. 回到本儲存庫 `ZHAZHA1129/yggdrasil-docs` 的 **Settings → Secrets and variables → Actions → New repository secret**：
   - **Name**：`SOURCE_REPO_TOKEN`
   - **Secret**：貼上剛剛複製的 `github_pat_...`
3. 完成！之後你只要在 `yggdrasil-severed-protocol` push 更新：
   - GitHub Actions 會自動拉取最新文件與程式碼並更新 `https://zhazha1129.github.io/yggdrasil-docs/`；
   - 若不想等排程，也可隨時到本儲存庫的 **Actions → Sync & Deploy GitHub Pages → Run workflow** 按一下立刻同步。

> **小提示（選配）**：若想在 `yggdrasil-severed-protocol` 一 `git push` 的瞬間（零等待）立刻觸發重編，可將同組 Token 也允許觸發 `yggdrasil-docs` 的 `repository_dispatch`（`Contents: Read and write`），並在來源專案加上 dispatch workflow 即可。

---

## 也支援本機預覽與 Vercel 即時代理模式

本專案採**雙模式自動偵測架構**：
- **GitHub Pages 靜態模式**：自動讀取 `public/data/` 的同步快照（零伺服器需求）。
- **本機／Vercel 即時 API 模式**：若將 `public/data/` 移除並設定 `.env` 中的 `GITHUB_TOKEN`，執行 `npm start`（或雙擊 `啟動本機預覽.bat`）即可透過 `/api/*` 即時代理查詢 GitHub API。
