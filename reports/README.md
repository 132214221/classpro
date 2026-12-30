# 掃描報告

通過標準：無中風險（Medium）及高風險（High／Critical）問題。

掃描日期：2026-12-30　正式網址：<https://classpro-4j5.pages.dev/>

| 類型 | 工具 | 範圍 | 中風險以上 | 證明 |
|---|---|---|---|---|
| 原始碼檢測 | Semgrep 1.190.0（javascript、typescript、security-audit、**owasp-top-ten**、專案自訂規則） | 135 條規則、172 個檔案 | 0 | [semgrep-report.json](source-code-scan/semgrep-report.json) |
| 原始碼檢測 | CodeQL `security-extended` | JavaScript／TypeScript | 0 | Repository → Security → Code scanning |
| 金鑰檢查 | Gitleaks | Git 紀錄 | 0 | Actions 工作紀錄 |
| 相依套件 | npm audit | `package-lock.json` | 0 | [npm-audit.json](vulnerability-scan/npm-audit.json) |
| 弱點掃描 | OWASP ZAP 2.17.1 baseline | 正式網址 | 0 | [zap-report.html](vulnerability-scan/zap-report.html) |

## 判讀與限制

- ZAP 報告中的項目全部是 Informational（提示）。`Informational (High)` 括號內是「判斷可信度」，不是風險等級。
- ZAP baseline 是被動掃描，而且沒有登入，登入後的功能不在弱點掃描範圍內。
- 重新掃描：Actions → **Security & Vulnerability Scan** 與 **Live Site ZAP Scan** → Run workflow。
