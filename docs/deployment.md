# 部署與環境設定手冊（Deployment Guide）

> [!IMPORTANT]
> 本專案不預設或編造任何 Supabase 金鑰。實際上線前請依下列步驟取得貴專案之設定值並注入環境變數與 GitHub Secrets/Variables。

## 一、待補充之專案設定清單
| 項目 | 放置位置 | 用途說明 |
|---|---|---|
| `SUPABASE_URL` | GitHub Repo Variable / `.env` | Supabase 專案公開 HTTPS 網址 |
| `SUPABASE_PUBLISHABLE_KEY` | GitHub Repo Variable / `.env` | 前端公開識別金鑰（Publishable / Anon Key） |
| `SUPABASE_PROJECT_REF` | GitHub Repo Variable / `.env` | Supabase CLI 部署目標 Project Ref |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase 平台自動注入 Edge Functions / 本機維運 `.env` | **高機密**伺服器金鑰（嚴禁放入前端與 Git） |
| `SUPABASE_ACCESS_TOKEN` | GitHub Secret / 本機 CLI | Supabase CLI 自動部署用 Token |
| `SUPABASE_DB_PASSWORD` | GitHub Secret / 本機 CLI | 資料庫 Migration 執行密碼 |
| `ALLOWED_ORIGINS` | Supabase Edge Secret | 允許跨來源之 GitHub Pages 網域清單 |

## 二、Supabase 資料庫與資料匯入
1. 推送全部 4 支 Migrations（建立 16 張資料表、RLS、觸發器、交易式 RPC、圖形驗證碼與課表色塊筆記欄位，及 75 系所／畢業門檻基準；若改用 Supabase Dashboard SQL Editor，請依序執行 `database/schema.sql`、`database/policies.sql`、`database/seed.sql`）：
   ```bash
   npx --yes supabase db push --workdir backend --remote="<YOUR_PROJECT_REF>" --yes
   ```
2. 備妥 `.env`（或設定環境變數）後，從外層 `../課程查詢.xlsx` 轉換並匯入全部 8,875 筆完整 32 欄課程（含教師、上課人數、課表備註、中英文摘要與舊碼欄位）：
   ```bash
   node scripts/sync-courses-to-supabase.mjs ../課程查詢.xlsx
   ```

## 三、部署 Supabase Edge Functions 與 Secrets
*(註：`SUPABASE_URL`、`SUPABASE_ANON_KEY`、`SUPABASE_SERVICE_ROLE_KEY` 由 Supabase 平台自動注入，只需設定 `ALLOWED_ORIGINS`。請將 `<YOUR_PROJECT_REF>` 與 `<YOUR_GITHUB_USERNAME>` 替換成自己的設定；注意 `ALLOWED_ORIGINS` 僅填寫 origin，不含 `/repo/` 路徑。)*
```bash
npx --yes supabase secrets set --yes --workdir backend --remote="<YOUR_PROJECT_REF>" \
  ALLOWED_ORIGINS="https://<YOUR_GITHUB_USERNAME>.github.io,http://127.0.0.1:8765,http://localhost:8765"

for fn in auth-login courses favorites timetables completed-courses graduation-progress admin; do
  npx --yes supabase functions deploy "$fn" --yes --workdir backend --remote="<YOUR_PROJECT_REF>" --no-verify-jwt
done
```

## 四、建立系統帳號與匯入學生修課紀錄（安全注入密碼）
將 `.env` 填入 `SUPABASE_URL` 與 `SUPABASE_SERVICE_ROLE_KEY` 後，執行（腳本會自動讀取 `.env`）：
```bash
DEMO_STUDENT_EMAIL="<學號>@student.classpro.local" \
DEMO_STUDENT_ACCOUNT_ID="<學號>" \
DEMO_STUDENT_PASSWORD="<StrongStudentPass123!>" \
DEMO_ADMIN_EMAIL="adm_classpro@admin.classpro.local" \
DEMO_ADMIN_ACCOUNT_ID="adm_classpro" \
DEMO_ADMIN_PASSWORD="<StrongAdminPass123!>" \
node scripts/create-demo-accounts.mjs

STUDENT_ACCOUNT_ID="<學號>" \
ADMIN_ACCOUNT_ID="adm_classpro" \
node scripts/seed-student-transcript.mjs
```

## 五、關閉公開註冊（Supabase Dashboard）
請於 Supabase Dashboard → **Authentication → Sign In / Providers** 關閉 **Allow new users to sign up**，僅保留管理員後台與維運腳本配發帳號。

## 六、GitHub Pages 自動部署與安全標頭說明
1. 在 GitHub Repository Settings → **Secrets and variables** → **Actions** 設定：
   - Variables：`SUPABASE_URL`、`SUPABASE_PUBLISHABLE_KEY`（**必填**，供自動發佈 GitHub Pages 注入前端連線設定）；`SUPABASE_PROJECT_REF`（選填，僅自動部署 Edge/DB 時需要）
   - Secrets：`SUPABASE_ACCESS_TOKEN`、`SUPABASE_DB_PASSWORD`（選填，僅自動部署 Edge/DB 時需要）
2. Settings → **Pages** → Build and deployment 選擇 **GitHub Actions**。
3. 推送到 `main` 後，`.github/workflows/deploy.yml` 會先執行 `npm run test:unit && npm run test:integration`，再透過 `scripts/build-pages.mjs` 以 Vite 建置 `frontend/` 到 `dist/`，並執行 `scripts/verify-pages-artifact.mjs` 檢查無敏感檔或 `.xlsx` 後發佈至 GitHub Pages。
4. **HTTP 標頭限制**：`index.html` 內建嚴格 Meta CSP，但 GitHub Pages 無法自訂 HTTP 回應標頭。弱點掃描因此會出現中風險（缺少 `frame-ancestors`、缺少防嵌框標頭、`Access-Control-Allow-Origin: *`）。要消除這些項目，請改用下一節的 Cloudflare Pages。

## 七、部署到 Cloudflare Pages（可設定 HTTP 安全標頭）
`frontend/public/_headers` 會隨建置複製到 `dist/`，Cloudflare Pages 依此回傳安全標頭。GitHub Pages 會忽略這個檔案。

1. 登入 Cloudflare → **Workers & Pages** → **Create** → **Pages** → **Connect to Git**，選擇本儲存庫。
2. 建置設定：
   | 欄位 | 值 |
   |---|---|
   | Build command | `npm run build:pages` |
   | Build output directory | `dist` |
3. Environment variables 新增 `SUPABASE_URL` 與 `SUPABASE_PUBLISHABLE_KEY`（皆為公開值；**不要**放 `sb_secret_` 或 service role 金鑰）。Node 版本由 `.node-version` 指定。
4. 部署完成後取得網址（例如 `https://<專案名>.pages.dev`），把它加入後端允許清單。`secrets set` 會覆蓋整個值，原有網址要一起列出；結尾不加 `/`：
   ```bash
   npx --yes supabase secrets set --yes --workdir backend --remote="<YOUR_PROJECT_REF>" \
     ALLOWED_ORIGINS="https://<專案名>.pages.dev,https://<YOUR_GITHUB_USERNAME>.github.io"
   ```
5. 以 OWASP ZAP 掃描新網址，確認中、高風險為 0，再把報告放進 `reports/vulnerability-scan/`。
