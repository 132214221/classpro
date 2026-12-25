# 北護課程查詢系統（classpro v2）

## 1. 專案名稱
**北護課程查詢系統（NTUNHS Course Query & Graduation Credit Progress System）**

## 2. 專案介紹
本系統將原純靜態版「北護課程查詢」網站重構升級為完整的**三層式架構（Three-Tier Architecture）**全端專題系統，在**保留原本校務視覺風格、藍色系配色、排版與操作習慣**的前提下，整合 **Supabase Auth**（搭配一次性 SVG 圖形驗證碼）、**PostgreSQL 16 + Row Level Security (RLS)**、**Supabase Edge Functions**、**IndexedDB 零延遲快取引擎**、**繁體中文／English 雙語切換**與自動化資安檢測流水線，提供課程查詢、個人雲端課表（自訂色塊、個人筆記、PNG 圖片與 JSON 分享匯入匯出）、收藏課程、歷年正式修課紀錄檢視與後端畢業學分進度估算功能。

## 3. 系統功能
### 學生功能（Student，由校方／管理員配發帳號登入）
- **安全登入與圖形驗證碼**：進入首頁即顯示登入畫面（不開放訪客瀏覽與自行註冊），由後端 `GET /auth-login/captcha` 核發一次性 SVG Data URI 圖形驗證碼（搭配 `public.auth_captchas` 雜湊防重放），支援旋轉重新整理動效與登入後「改密碼」。
- **極速課程查詢**：
  - 支援 11 項查詢條件（開課學期、科目名稱中英文模糊與 NFKC 全形查詢、系所代碼、課別、年級、星期、節次、班組、教室編號、科目編號、授課教師）。
  - 登入即透過 `/courses/options?includeLatestBundle=1` 取得最新學期精簡包，並以併發背景預載其餘學期至記憶體與 `IndexedDB`（`catalog-cache-db.mjs`），跨次登入保留快取（隨 `catalogRevision` 自動更新），所有關鍵字搜尋、排序、篩選與分頁皆本地即時執行，無載入遮罩或「正在連線」閃爍。
  - 支援條件晶片單一移除、已修過／衝堂標記、「只看可排（無衝堂）」篩選、詳情視窗（含人數、課表備註、中英文摘要與舊碼對照）與全結果完整 32 欄 `.xls` 匯出。
- **收藏課程**（僅限學生）：依登入學生帳號儲存感興趣課程，最新學期課程可直接加入預排或取消收藏；點擊課程名稱可查看完整詳情。
- **個人預排課表**（僅限學生）：
  - 依學生帳號隔離儲存於資料庫（僅開放規劃最新開課學期課程，歷史學期課表唯讀檢視／匯出／刪除），支援多份課表建立／重新命名／刪除、7 日 × 14 節週課表（全學期與第 1–18 週切換）、課程清單切換與前後端雙重時段衝堂檢查。
  - **學分上下限警示（9 / 25 學分）**：預排課表頁低於 9 學分不常駐干擾，僅於超過 25 學分時顯示精簡 `超修 (>25)` 標籤；至畢業學分模擬勾選預排課表時，同步顯示低於 9 學分或超過 25 學分提醒。
  - **自訂色塊與課程筆記**：預設維持原課別配色（`default`），支援切換 8 種校務色票（`sky`、`indigo`、`teal`、`emerald`、`amber`、`rose`、`plum`、`slate`；衝堂仍優先紅色警示）及最多 200 字個人筆記，透過 `rpc_update_timetable_course_meta` 交易儲存。
  - **分享匯入匯出與整張圖片匯出**：支援 `.classpro.json` 分享代碼複製／下載與匯入（驗證當期學期、還原色塊與筆記並排除關課／衝堂）；Canvas 繪製高解析 PNG 課表圖片（保留色塊，格內標註 `[1]` 徽章並於課表正下方「課程筆記」區塊依序列出完整註解）；完整 32 欄 `.xls` 匯出（自動附加「課表筆記」分頁）；`.ics` 行事曆匯出（筆記寫入 `DESCRIPTION`）與 A4 橫式列印。
- **歷年修課與畢業學分進度估算**：
  - 僅唯讀檢視校方／管理員維護之正式修課紀錄，依**系所＋入學年度**動態取得門檻（絕不寫死 128 學分），呈現進度卡片、SVG 組成圖表（進場僅播放一次）與各學期平均成績，並支援「計入目前預排課表模擬進度」試算。
- **多語言切換（繁體中文 / English）**：頁首支援隨時切換中／英文介面，登入前、學生端、管理員端與課表圖片／匯出皆即時同步切換並保存於 `localStorage`。

### 管理員後台（Admin）
- **課程管理**：透過 `GET /admin/courses/compact` 與 `IndexedDB` 快取全校課程索引，實現零網路延遲即時搜尋／篩選／分頁；點擊「編輯」透過 `GET /admin/courses/:id` 載入完整時段與 32 欄明細、支援新增／軟下架／復原與匯出完整 JSON。
- **試算表批次匯入**：提供標準 32 欄範本下載，送後端建立預覽批次（單批上限 2 MB / 500 列，攔截試算表公式與未知欄位），顯示新增／更新／略過／錯誤明細後原子提交。
- **學生帳號與修課紀錄管理**：於後台配發學生帳號（關閉公開註冊），支援**學號／姓名＋系所＋入學年度＋帳號狀態**多條件即時篩選學生，維護學籍及新增／編輯／刪除／CSV 批次匯入正式修課紀錄。
- **畢業門檻與帳號稽核**：依「系所＋入學年度」設定門檻與重修採計政策；分頁搜尋系統帳號／角色／狀態並查閱 `audit_logs` 稽核紀錄。

## 4. 使用技術
- **Presentation Layer**：HTML5、CSS3（含純 CSS 微動效 `animations.css`、`html[lang="en"]` 排版適配與 `prefers-reduced-motion` 無障礙支援）、原生 ES Modules JavaScript（無重型前端框架）、`IndexedDB` 本地持久化快取、Canvas 2D 課表出圖、自託管 `@supabase/supabase-js` v2.120.1 與按需延遲載入之 SheetJS CE 0.20.3（Apache-2.0）、GitHub Pages。
- **Application Layer**：Supabase Edge Functions（TypeScript / Deno Runtime）、本地 ES256/RS256 JWKS 簽章驗證與即時資料庫啟用檢查、Schema 嚴格請求驗證、RBAC 權限檢查、CORS 白名單與速率限制。
- **Data Layer**：Supabase PostgreSQL 16、Row Level Security (`FORCE ROW LEVEL SECURITY`)、PL/pgSQL 交易式 RPC 與觸發器、`pg_trgm` 索引。
- **Testing & Security**：Node.js 22 Test Runner、PostgreSQL 16 Docker 實機 RLS 測試、無頭 Chromium E2E 測試、Gitleaks、Semgrep、npm audit、CodeQL（GitHub Actions）、OWASP ZAP。

## 5. 三層式系統架構圖
```mermaid
flowchart TB
    subgraph Presentation["1. Presentation Layer（GitHub Pages）"]
        UI["HTML / CSS / ES Modules\n(index.html 單一入口 + i18n.mjs)"]
        Cache["IndexedDB 公開目錄快取\n(catalog-cache-db.mjs)"]
        Export["Canvas PNG / Share JSON / XLS / ICS\n(timetable-image.mjs, timetable-share.mjs)"]
        Vendor["Self-hosted Vendor\n(supabase.min.js, Lazy SheetJS)"]
    end

    subgraph Auth["Supabase Auth"]
        GoTrue["JWKS / JWT 驗證 / 帳號配發 / 登入 / 改密碼"]
    end

    subgraph Application["2. Application Layer（Supabase Edge Functions）"]
        FnAuth["auth-login（圖形驗證碼 + 帳號登入）"]
        FnCourses["courses（選項 / 精簡學期包 / 詳情）"]
        FnFav["favorites（個人收藏）"]
        FnTT["timetables（課表 / 色塊筆記 / 分享匯入）"]
        FnComp["completed-courses（正式修課紀錄唯讀）"]
        FnGrad["graduation-progress（個人資料 / 學分估算）"]
        FnAdmin["admin（精簡目錄 / 多條件學生搜尋 / 門檻 / 稽核）"]
    end

    subgraph Data["3. Data Layer（Supabase PostgreSQL + RLS）"]
        DB[("PostgreSQL 16\nFORCE RLS / 16 張資料表 / 交易 RPC")]
    end

    UI --> Cache & Export & Vendor
    Vendor --> GoTrue
    UI -->|"HTTPS + Bearer JWT"| FnAuth & FnCourses & FnFav & FnTT & FnComp & FnGrad & FnAdmin
    FnAuth & FnCourses & FnFav & FnTT & FnComp & FnGrad & FnAdmin -->|"JWKS / Session 驗證"| GoTrue
    FnAuth & FnCourses & FnFav & FnTT & FnComp & FnGrad & FnAdmin -->|"Service Role + 交易 RPC / 參數化查詢"| DB
```

## 6. 系統資料流程圖
```mermaid
sequenceDiagram
    actor S as 學生 (Student)
    actor A as 管理員 (Admin)
    participant FE as 前端 (GitHub Pages + IndexedDB)
    participant Auth as Supabase Auth
    participant Edge as Edge Functions
    participant DB as PostgreSQL + RLS

    A->>FE: 登入後台配發學生帳號、維護課表與正式修課紀錄
    FE->>Edge: GET /admin/courses/compact & GET /admin/users (Bearer JWT)
    Edge->>DB: 驗證 role='admin' & is_active=true 並執行 RPC
    DB-->>FE: 回傳精簡目錄索引（前端即時本地搜尋）

    S->>FE: 開啟登入頁取得一次性圖形驗證碼
    FE->>Edge: GET /auth-login/captcha
    Edge->>DB: 寫入 auth_captchas（SHA-256 雜湊＋到期時間）
    Edge-->>FE: 回傳 captchaId 與 SVG Data URI

    S->>FE: 輸入學號／密碼／驗證碼登入
    FE->>Edge: POST /auth-login
    Edge->>DB: 核銷一次性驗證碼（防重放）
    Edge->>Auth: 帳號對照與密碼驗證
    Edge-->>FE: 回傳 Session JWT 與使用者資料

    S->>FE: 查詢課程與規劃色塊／筆記／分享課表
    FE->>Edge: GET /courses/options?includeLatestBundle=1 & PATCH /timetables/:id/courses/:courseId
    Edge->>DB: 呼叫 rpc_get_semester_courses / rpc_update_timetable_course_meta
    DB-->>FE: 寫入 color_key / note（其餘學期預載至 IndexedDB 本地秒查）
```

## 7. 資料庫架構說明
完整 DDL 位於 [database/schema.sql](database/schema.sql)、RLS 政策位於 [database/policies.sql](database/policies.sql)、初始系所與示範門檻位於 [database/seed.sql](database/seed.sql)，對應版控遷移位於 `backend/supabase/migrations/`（含 `202612240001_v2_features.sql`）：
- `departments`：75 個北護真實系所代碼（支援英數混合碼如 `1D120`）與系所名稱對照。
- `profiles`：綁定 `auth.users(id)`，含 `role`（`student`/`admin`，觸發器強制註冊為 `student` 並禁止網頁端修改 `role`）、`account_id`、`department_id`、`admission_year`（民國年）、`is_active`。
- `auth_captchas`：存放一次性登入驗證碼雜湊、過期時間與核銷時間（啟用 `FORCE ROW LEVEL SECURITY`，僅 `service_role` 可讀寫）。
- `course_subjects` & `course_subject_aliases`：科目標準身分與等價對照，確保重修課程不重複計入畢業學分。
- `courses` & `course_meetings`：課程主表（保留 `semester:full_code` 唯一識別鍵與下架旗標 `is_archived`）與一對多上課時段（`weekday`、`periods[]`、`weeks[]`、`classroom`）。
- `favorites`、`timetables`、`timetable_courses`：依登入使用者隔離之收藏與預排課表；以 `(timetable_id, semester)` 與 `(course_id, semester)` 複合外鍵在資料庫層阻止跨學期選課，並於 `timetable_courses` 儲存自訂色塊 `color_key` 與課程筆記 `note`（上限 200 字）。
- `completed_courses`：由校方／管理員確認並維護之正式歷年修課紀錄（支援作廢保留追蹤與樂觀鎖版本控制，學生端唯讀）。
- `graduation_requirements`：依 `(department_id, admission_year)` 管理總學分、必修、選修與可擴充之通識／校訂／系訂／專業選修門檻及重修採計規則。
- `catalog_state`、`catalog_import_batches`、`catalog_import_rows`：批次試算表匯入預覽暫存與樂觀鎖版本控制。
- `audit_logs`：記錄管理員寫入操作與未授權拒絕事件（Append-only）。

## 8. 使用者角色與權限說明
| 功能項目 | 未登入訪客 | 學生 (Student) | 管理員 (Admin) |
|---|---|---|---|
| 登入系統（限學號／管理員帳號＋驗證碼） | ✅（首頁即登入） | ✅ | ✅ |
| 自行註冊帳號 | ❌（帳號由校方／管理員配發） | ❌ | ✅（於後台配發學生帳號） |
| 查詢／篩選／排序／匯出課程 | ❌（須先登入） | ✅ | ✅ |
| 收藏課程／個人預排課表（含色塊／筆記／PNG／分享） | ❌ | ✅（僅限本人） | ❌（管理員無個人收藏與預排課表功能） |
| 檢視個人正式修課紀錄與畢業進度模擬 | ❌ | ✅（唯讀，僅限本人） | ✅（多條件搜尋學生並維護紀錄） |
| 修改個人密碼／中英文介面切換 | ❌（未登入僅可切換中英文） | ✅ | ✅ |
| 課程 CRUD／下架／批次匯入 | ❌ | ❌ | ✅（後端＋RPC 二次驗證） |
| 管理系所畢業門檻／查看使用者與稽核 | ❌ | ❌ | ✅（不可透過網頁改 `role`） |

## 9. Supabase 設定與同學接手教學
> 不需 AI 工具即可獨立從零建置 Supabase 與上架 GitHub Pages，請直接參閱：
> - 專案內指南：[docs/supabase-handover-guide.md](docs/supabase-handover-guide.md)
> - 系統架構細節：[docs/architecture.md](docs/architecture.md)
> - 部署參數與 CI/CD：[docs/deployment.md](docs/deployment.md)
> - 使用者操作手冊：[docs/user-manual.md](docs/user-manual.md)

## 10. 環境變數設定
複製 `.env.example` 為 `.env`（已被 `.gitignore` 排除，不會進版控）：
- 前端公開變數：`SUPABASE_URL`、`SUPABASE_PUBLISHABLE_KEY`、`ALLOWED_ORIGINS`
- 後端 Secrets（設定於 Supabase Edge Functions Secrets）：`ALLOWED_ORIGINS`（`SUPABASE_URL`、`SUPABASE_ANON_KEY`、`SUPABASE_SERVICE_ROLE_KEY` 由 Supabase 平台自動注入）
- 維運／帳號建置腳本：`SUPABASE_PROJECT_REF`、`SUPABASE_ACCESS_TOKEN`、`SUPABASE_DB_PASSWORD`、`DEMO_STUDENT_*`、`DEMO_ADMIN_*`

## 11. 本機執行方式
複製 `.env.example` 為 `.env` 並填入公開與維運設定後，依序執行建置、安全驗證、測試與本機預覽：
```bash
npm ci
npm run build:pages
npm run verify:pages
npm test
npm run preview
```
若要匯入 `課程查詢.xlsx`（放置於專案外層 `../課程查詢.xlsx`，完整保留全部 32 欄課程細項）：
```bash
node scripts/sync-courses-to-supabase.mjs ../課程查詢.xlsx
```

## 12. GitHub Pages 部署方式
本專案已附 `.github/workflows/deploy.yml`：
1. 在 GitHub Repository Settings → Variables 設定 `SUPABASE_URL` 與 `SUPABASE_PUBLISHABLE_KEY`（選填 `SUPABASE_PROJECT_REF`）。
2. Settings → Pages → Source 選擇 **GitHub Actions**。
3. 推送至 `main` 分支後，工作流程會執行單元與整合測試、`npm run build:pages`（僅從白名單複製 `frontend/` 與注入公開設定至 `dist/`）、`npm run verify:pages`（確保無 `.xlsx` 與私密憑證），再自動發佈至 GitHub Pages。

## 13. Supabase Edge Functions 與資料庫部署方式
```bash
npx --yes supabase db push --workdir backend --remote="<YOUR_PROJECT_REF>" --yes
npx --yes supabase secrets set --yes --workdir backend --remote="<YOUR_PROJECT_REF>" \
  ALLOWED_ORIGINS="https://<YOUR_GITHUB_USERNAME>.github.io,http://127.0.0.1:8765,http://localhost:8765"
for fn in auth-login courses favorites timetables completed-courses graduation-progress admin; do
  npx --yes supabase functions deploy "$fn" --yes --workdir backend --remote="<YOUR_PROJECT_REF>" --no-verify-jwt
done
```
*(註：7 支函式皆透過 `--no-verify-jwt` 交由函式內部 `_shared/supabase-adapter.ts` 以 `JWKS` ES256/RS256 本地驗簽與即時資料庫啟用檢查把關，不依賴舊式固定 HS256 閘道器設定。)*

## 14. 資安檢測與掃描報告
整合 GitHub Actions（`.github/workflows/security-scan.yml`）與本機可重現檢測工具：
- **Gitleaks**：偵測程式碼與設定中的密鑰／Token 洩漏（`.gitleaks.toml`）。
- **Semgrep**：搭配 `p/javascript`、`p/typescript`、`p/security-audit` 與自訂規則 `.semgrep.yml` 檢查危險 DOM、動態執行與敏感關鍵字。
- **Code Quality Gate**：檢查程式結構、模組化與靜態安全規範。
- **npm audit**：以 `--audit-level=moderate` 檢查套件相依性漏洞。
- **CodeQL**：於 GitHub Actions 執行 `javascript-typescript` (`security-extended`) 安全資料流分析。
- **OWASP ZAP**：針對安全預覽伺服器上的 `dist/` 執行 `zap-baseline.py` 掃描 HTTP 標頭與 Web 弱點。

掃描報告位置：
- 原始碼與靜態掃描報告：`reports/source-code-scan/`（`gitleaks-report.json`、`semgrep-report.json`、`code-quality-gate.json`、`SCAN_SUMMARY.md`）
- 套件與網站弱點掃描報告：`reports/vulnerability-scan/`（`npm-audit.json`、`zap-report.json`、`zap-report.html`、`SCAN_SUMMARY.md`）

## 15. 系統帳號配發方式
帳號密碼**絕不硬編碼於前端或 Git Repository**。請於本機安全注入環境變數後執行帳號建置與修課紀錄匯入腳本：
```bash
DEMO_STUDENT_EMAIL=113214001@student.classpro.local DEMO_STUDENT_ACCOUNT_ID=113214001 DEMO_STUDENT_PASSWORD='<StrongStudentPassword!>' \
DEMO_ADMIN_EMAIL=adm_classpro@admin.classpro.local DEMO_ADMIN_ACCOUNT_ID=adm_classpro DEMO_ADMIN_PASSWORD='<StrongAdminPassword!>' \
node scripts/create-demo-accounts.mjs

STUDENT_ACCOUNT_ID=113214001 ADMIN_ACCOUNT_ID=adm_classpro node scripts/seed-student-transcript.mjs
```

## 16. 專案限制及未來擴充方向
- **專案限制**：
  1. 畢業學分進度屬「估算參考」，尚未對接校務教務系統即時成績與轉系／抵免人工核定流程。
  2. GitHub Pages 屬靜態託管，無法自訂 HTTP 回應標頭（`frame-ancestors` 需透過自訂域名或反向代理補齊，前端已配置嚴格 Meta CSP 與 `dev-server.mjs` 安全標頭）。
  3. 課程目錄包含授課教師、上課人數、課表備註、中英文摘要與舊碼等全部 32 欄詳細資訊，僅供正式登入後查詢，公開註冊已關閉，須由管理員統一配發帳號。
- **未來擴充**：支援多領域通識細分檢核（人文／自然／社會）、擋修／先修課程檢核、教師課表查詢，以及匯入學生修課 Excel 批次核對。
