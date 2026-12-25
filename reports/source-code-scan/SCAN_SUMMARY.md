# 原始碼靜態與機密掃描報告摘要（Source Code Scan Summary）

- **掃描時間**：2026-12-24
- **掃描結果**：**通過（Medium / High / Critical 問題數皆為 0）**

| 工具 | 掃描範圍 | 輸出報告檔案 | 實測結果 |
|---|---|---|---|
| **Gitleaks** (`zricethezav/gitleaks:latest`) | 專案目錄 3.98 MB（`.gitleaks.toml`） | `reports/source-code-scan/gitleaks-report.json` | **0 leaks found** |
| **Semgrep** (`semgrep` 1.189.0) | 全專案 88 檔（排除 `vendor`/`dist`/`reports`/`node_modules`，規則 `p/javascript`, `p/typescript`, `p/security-audit`, `.semgrep.yml`；295 rules 載入、100 rules 執行） | `reports/source-code-scan/semgrep-report.json` | **0 findings**（含 0 blocking，Medium+ 為 0） |
| **Code Quality Gate** | `frontend/js/`, `backend/supabase/functions/`, `scripts/` | `reports/source-code-scan/code-quality-gate.json` | **0 error(s), 0 warning(s)** |
| **CodeQL** | JavaScript / TypeScript (`security-extended`) | `.github/workflows/security-scan.yml` | 已建置 GitHub Actions 工作流程（推送至 GitHub 後於 Actions 自動執行） |
