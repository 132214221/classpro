# 北護課程查詢系統（classpro）

國立臺北護理健康大學的課程查詢、預排課表與畢業學分估算系統。前端使用 **Vue 3 + Vite**，後端使用 **Supabase**（Edge Functions、Auth、PostgreSQL），支援繁體中文／English。

## 目錄
1. [功能](#1-功能)
2. [系統架構圖](#2-系統架構圖)
3. [程式分層與資料夾結構](#3-程式分層與資料夾結構)
4. [使用技術](#4-使用技術)
5. [資料庫](#5-資料庫)
6. [角色與權限](#6-角色與權限)
7. [本機執行](#7-本機執行)
8. [部署說明](#8-部署說明)
9. [測試](#9-測試)
10. [資安檢測與掃描報告](#10-資安檢測與掃描報告)
11. [團隊分工與 Git 協作流程](#11-團隊分工與-git-協作流程)
12. [已知限制](#12-已知限制)
13. [其他文件](#13-其他文件)

## 1. 功能

帳號由管理員配發，不開放訪客瀏覽與自行註冊。

**學生**
- 以學號、密碼與一次性圖形驗證碼登入，可自行修改密碼。
- 課程查詢：學期、課名（中英文、全形半形皆可）、系所、課別、年級、星期、節次、班組、教室、科目編號、授課教師；可排序、只看無衝堂、匯出 32 欄 `.xls`。
- 收藏課程。
- 預排課表：多個方案、週課表與清單、衝堂檢查、超過 25 學分提示、自訂色塊與筆記；可匯出 PNG、XLS、ICS、分享代碼並匯入他人分享的課表、列印。
- 歷年修課與畢業學分進度（依系所＋入學年度的門檻），可把預排課程計入模擬。

**管理員**
- 課程新增、編輯、下架／復原、匯出 JSON。
- 試算表批次匯入（先預覽新增／更新／錯誤，再確認寫入）。
- 配發學生帳號、維護學籍與修課紀錄（含 CSV 匯入）。
- 畢業學分門檻設定、帳號清單與操作稽核紀錄。

## 2. 系統架構圖

三層式架構：瀏覽器只負責畫面，所有權限與資料規則都在後端與資料庫檢查。

```mermaid
flowchart TB
    subgraph P["1. 展示層：瀏覽器（Vue 3 單頁應用，靜態網站託管）"]
        V["views / components\n畫面"]
        S["stores / composables\n狀態與流程"]
        SV["services\nAPI 呼叫、IndexedDB 快取"]
        C["core\n衝堂、匯出、學分試算（純邏輯）"]
        V --> S --> SV
        S --> C
        V --> C
    end

    subgraph A["2. 應用層：Supabase Edge Functions（TypeScript / Deno）"]
        F1["auth-login\n圖形驗證碼與登入"]
        F2["courses / favorites / timetables"]
        F3["completed-courses / graduation-progress"]
        F4["admin"]
    end

    AUTH["Supabase Auth\n密碼驗證、JWT"]

    subgraph D["3. 資料層：Supabase PostgreSQL"]
        DB[("16 張資料表\nRow Level Security、交易 RPC")]
    end

    SV -->|"HTTPS + Bearer JWT"| F1 & F2 & F3 & F4
    SV -->|"Session 更新、改密碼"| AUTH
    F1 & F2 & F3 & F4 -->|"驗簽、確認帳號啟用"| AUTH
    F1 & F2 & F3 & F4 -->|"RPC / 參數化查詢"| DB
```

### 登入與查詢的資料流程

```mermaid
sequenceDiagram
    actor U as 使用者
    participant FE as 前端 (Vue)
    participant EF as Edge Functions
    participant AU as Supabase Auth
    participant DB as PostgreSQL

    FE->>EF: GET /auth-login/captcha
    EF->>DB: 儲存驗證碼雜湊與到期時間
    EF-->>FE: captchaId、SVG 圖片
    U->>FE: 輸入帳號、密碼、驗證碼
    FE->>EF: POST /auth-login
    EF->>DB: 核銷驗證碼（只能用一次）
    EF->>AU: 驗證密碼
    EF-->>FE: Session JWT、使用者資料
    FE->>EF: GET /courses/options（帶 JWT）
    EF->>DB: 讀取學期、系所與最新學期課程
    DB-->>FE: 課程資料（快取於 IndexedDB，之後在本機篩選）
```

## 3. 程式分層與資料夾結構

```text
classpro/
├─ frontend/                  展示層（Vue 3 + Vite）
│  ├─ index.html              唯一的 HTML 入口（含 CSP）
│  ├─ public/                 原樣複製的檔案：_headers、404.html、config.js、圖示、SheetJS
│  └─ src/
│     ├─ views/               各頁面
│     ├─ components/          畫面元件（common、layout、search、schedule、credits、admin…）
│     ├─ composables/         畫面共用流程（查詢、提示與例外處理、路由…）
│     ├─ stores/              跨頁面狀態與快取
│     ├─ services/            後端 API 與 IndexedDB
│     ├─ core/                純邏輯模組（不依賴 DOM，可單獨測試）
│     ├─ i18n/                中英文字典
│     ├─ utils/               下載、CSRF Token 等小工具
│     └─ styles/              CSS
├─ backend/supabase/
│  ├─ functions/              7 支 Edge Functions 與 _shared 共用模組
│  └─ migrations/             資料庫版本遷移
├─ database/                  schema.sql、policies.sql、seed.sql
├─ scripts/                   建置、預覽伺服器、匯入與帳號建立
├─ tests/                     unit／integration／security
├─ reports/                   掃描報告
└─ docs/                      詳細文件
```

相依方向是 `views → components → composables/stores → services → core`，下層不引用上層。命名規則：元件用 PascalCase（`CourseEditorDialog.vue`），其他模組用 kebab-case（`admin-catalog.js`）。詳見 [docs/architecture.md](docs/architecture.md)。

## 4. 使用技術

| 分層 | 技術 |
|---|---|
| 前端 | Vue 3（Composition API）、Vite、原生 CSS、IndexedDB、Canvas（課表圖片）、`@supabase/supabase-js`、SheetJS CE（用到時才載入） |
| 後端 | Supabase Edge Functions（TypeScript / Deno）、JWKS 驗簽、角色檢查、輸入驗證、CORS 白名單、速率限制 |
| 資料 | PostgreSQL、Row Level Security、PL/pgSQL 交易函式 |
| 測試與資安 | Node.js Test Runner、無頭 Chrome、Gitleaks、Semgrep、CodeQL、npm audit、OWASP ZAP、GitHub Actions |

## 5. 資料庫

完整定義見 [database/schema.sql](database/schema.sql) 與 [database/policies.sql](database/policies.sql)；16 張資料表都強制啟用 Row Level Security。

| 類別 | 資料表 |
|---|---|
| 帳號 | `profiles`、`auth_captchas`、`departments` |
| 課程 | `course_subjects`、`course_subject_aliases`、`courses`、`course_meetings`、`catalog_state` |
| 學生資料 | `favorites`、`timetables`、`timetable_courses`、`completed_courses` |
| 管理 | `graduation_requirements`、`catalog_import_batches`、`catalog_import_rows`、`audit_logs` |

## 6. 角色與權限

| 功能 | 未登入 | 學生 | 管理員 |
|---|:---:|:---:|:---:|
| 切換中英文 | ✅ | ✅ | ✅ |
| 查詢、匯出課程 | ❌ | ✅ | ✅ |
| 收藏、預排課表 | ❌ | ✅（本人） | ❌ |
| 查看修課紀錄與畢業進度 | ❌ | ✅（本人、唯讀） | ✅（可維護） |
| 課程維護、批次匯入、配發帳號、門檻與稽核 | ❌ | ❌ | ✅ |

前端隱藏按鈕只是介面處理；實際權限由 Edge Functions 與資料庫檢查。

## 7. 本機執行

需要 Node.js 22.12 以上。

```bash
git clone https://github.com/132214221/classpro.git
cd classpro
npm ci
cp .env.example .env          # 填入 SUPABASE_URL 與 SUPABASE_PUBLISHABLE_KEY
npm run build:pages           # 建置到 dist/
npm run preview               # http://127.0.0.1:8765/
```

`npm run preview` 回傳的安全標頭取自 `frontend/public/_headers`（另放行本機 API）。修改畫面時可改用 `npm run dev`（存檔即更新）；開發伺服器讀取 `frontend/public/js/config.js`，需要連後端時在該檔填入公開值，**提交前清空**。

後端要允許本機網址，`ALLOWED_ORIGINS` 需包含 `http://127.0.0.1:8765`（預覽）或 `http://localhost:5173`（開發）。

## 8. 部署說明

順序：資料庫與後端 → 前端。詳細步驟見 [docs/deployment.md](docs/deployment.md)，從零開始見 [docs/supabase-handover-guide.md](docs/supabase-handover-guide.md)。

### 8.1 環境變數

| 名稱 | 設定位置 | 是否機密 |
|---|---|---|
| `SUPABASE_URL`、`SUPABASE_PUBLISHABLE_KEY` | `.env`、GitHub Variables、Cloudflare | 否（會出現在前端） |
| `ALLOWED_ORIGINS` | Supabase Edge Function Secrets | 否 |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase 自動注入；維運腳本用本機 `.env` | **是** |
| `SUPABASE_ACCESS_TOKEN`、`SUPABASE_DB_PASSWORD` | GitHub Secrets、本機 | **是** |
| `DEMO_STUDENT_*`、`DEMO_ADMIN_*` | 只放本機 `.env` 或當次指令 | **是** |

`.env` 已列在 `.gitignore`，不可提交。

### 8.2 資料庫與 Edge Functions

```bash
npx --yes supabase db push --workdir backend --remote="<YOUR_PROJECT_REF>" --yes

npx --yes supabase secrets set --yes --workdir backend --remote="<YOUR_PROJECT_REF>" \
  ALLOWED_ORIGINS="https://<YOUR_GITHUB_USERNAME>.github.io,http://127.0.0.1:8765"

for fn in auth-login courses favorites timetables completed-courses graduation-progress admin; do
  npx --yes supabase functions deploy "$fn" --yes --workdir backend --remote="<YOUR_PROJECT_REF>" --no-verify-jwt
done
```

函式使用 `--no-verify-jwt`，改由 `_shared/supabase-adapter.ts` 以 JWKS 驗簽並確認帳號仍啟用。

接著在 Supabase Dashboard 關閉公開註冊，並建立帳號（密碼自行設定，不要寫進任何檔案）：

```bash
node scripts/create-demo-accounts.mjs    # 讀取 .env 的 DEMO_STUDENT_* / DEMO_ADMIN_*
```

### 8.3 前端：GitHub Pages

1. Repository → Settings → Secrets and variables → Actions → **Variables**：新增 `SUPABASE_URL`、`SUPABASE_PUBLISHABLE_KEY`。
2. Settings → Pages → Source 選 **GitHub Actions**。
3. 推送到 `main` 後，[deploy.yml](.github/workflows/deploy.yml) 依序執行測試、建置、檢查產物沒有金鑰與 `.xlsx`，再發佈。

GitHub Pages 無法設定 HTTP 安全標頭，弱點掃描會出現中風險。需要通過掃描的正式網址請用 8.4。

### 8.4 前端：Cloudflare Pages（可設定安全標頭）

1. Cloudflare → Workers & Pages → Create → Pages → 連結本儲存庫。
2. Build command：`npm run build:pages`；Build output directory：`dist`。
3. 環境變數：`SUPABASE_URL`、`SUPABASE_PUBLISHABLE_KEY`。
4. 把新網址加進 `ALLOWED_ORIGINS`（原有網址一起列出，結尾不加 `/`）。

[frontend/public/_headers](frontend/public/_headers) 會回傳 CSP（含 `frame-ancestors 'none'`）、HSTS、`X-Frame-Options`、`X-Content-Type-Options` 等標頭，並移除 `Access-Control-Allow-Origin: *`。

## 9. 測試

```bash
npm run test:unit          # 純邏輯與後端規則
npm run test:integration   # API 權限、無頭 Chrome 操作（需安裝 Chrome，否則略過瀏覽器測試）
npm run test:security      # 原始碼禁用寫法、安全標頭、RLS（需要 Docker）
npm test                   # 全部
```

## 10. 資安檢測與掃描報告

[security-scan.yml](.github/workflows/security-scan.yml) 在每次推送到 `main` 與對 `main` 的 Pull Request 執行。除 CodeQL（結果顯示在 Security 分頁）外，任一項發現中風險以上問題，該工作即失敗：

| 工具 | 檢查內容 |
|---|---|
| Gitleaks | 原始碼與 Git 歷史中的金鑰、Token |
| Semgrep | 危險寫法（含 [.semgrep.yml](.semgrep.yml) 自訂規則） |
| CodeQL | JavaScript／TypeScript 資料流分析 |
| npm audit | 相依套件漏洞 |
| OWASP ZAP baseline | 對建置後網站做弱點掃描 |

報告放在 [reports/](reports/)，取得方式見 [reports/README.md](reports/README.md)。

主要防護措施：嚴格 CSP、不使用 `v-html`、一次性驗證碼、速率限制、CORS 白名單、RLS、稽核紀錄、匯入與匯出的試算表公式注入防護。詳見 [docs/security/threat-model-and-scans.md](docs/security/threat-model-and-scans.md)。

**不可寫進儲存庫**：密碼、`sb_secret_`／service role 金鑰、資料庫密碼、Access Token、`.env`、真實學號與成績。

## 11. 團隊分工與 Git 協作流程

分工表：[docs/team.md](docs/team.md)

每位組員用**自己的 GitHub 帳號**提交自己做的部分，commit 紀錄才能反映分工。

```bash
git switch main && git pull
git switch -c docs/你的名字          # 功能用 feat/…，修錯用 fix/…
# 修改檔案
git status                           # 確認沒有 .env 等不該提交的檔案
git add 檔案路徑
git commit -m "docs: 說明做了什麼"   # feat／fix／docs／test／refactor
git push -u origin 分支名稱
```

接著到 GitHub 開 Pull Request，掃描通過、組員看過後合併到 `main`。

## 12. 已知限制

- 畢業學分進度僅供參考，未串接校務系統的正式審核與抵免流程。
- GitHub Pages 版本缺少 HTTP 安全標頭（見 8.3）。
- 課程資料含教師與修課人數等資訊，僅供登入後查詢。

## 13. 其他文件

- [系統架構](docs/architecture.md)
- [部署手冊](docs/deployment.md)
- [Supabase 接手指南](docs/supabase-handover-guide.md)
- [使用者操作手冊](docs/user-manual.md)
- [資安設計與修復紀錄](docs/security/threat-model-and-scans.md)
