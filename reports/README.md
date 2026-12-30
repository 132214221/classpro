# 掃描報告

通過標準：無中風險（Medium）及高風險（High／Critical）問題。

## 本資料夾內的報告（2026-12-30，於開發環境對 Vue 版本執行）

| 檔案 | 工具 | 範圍 | 結果 |
|---|---|---|---|
| `vulnerability-scan/npm-audit.json` | npm audit | `package-lock.json` | 0 項 |
| `source-code-scan/semgrep-local-rules.json` | Semgrep 1.190.0 | 僅專案自訂規則 `.semgrep.yml`，134 個檔案 | 0 項 |

## 由 GitHub Actions 產生、尚待放入的報告

以下檢查在開發環境無法完整執行，**這個資料夾目前沒有它們對 Vue 版本的結果**：

| 工具 | 取得方式 |
|---|---|
| Semgrep（`p/javascript`、`p/typescript`、`p/security-audit`） | Actions 執行結果頁的 `semgrep-report` |
| OWASP ZAP baseline | Actions 執行結果頁的 `zap-scan-reports` |
| npm audit | Actions 執行結果頁的 `npm-audit-report` |
| Gitleaks | Actions 的 Gitleaks 工作紀錄與摘要 |
| CodeQL | Repository → Security → Code scanning |

步驟：GitHub → **Actions** → **Security & Vulnerability Scan** → 最新一次執行 → 頁面下方 **Artifacts** 下載，解壓縮後放進對應資料夾再提交。

正式網站的 ZAP 掃描請對部署後的網址另外執行；改寫前版本在 GitHub Pages 上有中風險（缺少 HTTP 安全標頭），見 [README 8.3](../README.md#83-前端github-pages)。
