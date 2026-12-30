# 系統架構文件（Architecture Specification）

## 1. 總覽與三層式職責切分
本系統將舊版純靜態單層網站拆分為三個清楚隔離的層級，並保留原前端視覺、色票、導覽結構與使用者操作習慣：

```mermaid
flowchart LR
    Browser["瀏覽器 (Presentation + IndexedDB)"] -->|"HTTPS + Bearer JWT"| Edge["Edge Functions (Application)"]
    Browser -->|"Auth SDK"| SupaAuth["Supabase Auth"]
    Edge -->|"JWKS / Session 驗證"| SupaAuth
    Edge -->|"受限 RPC / 參數化查詢"| PG[("PostgreSQL 16 + FORCE RLS (Data)")]
```

### Presentation Layer (`frontend/`)
Vue 3（Composition API、`<script setup>`）+ Vite。相依方向固定由上往下：畫面 → 狀態／流程 → 服務 → 純邏輯，下層不得引用上層。

| 目錄 (`frontend/src/`) | 職責 | 代表檔案 |
|---|---|---|
| `views/` | 每個頁面的進入點 | `LoginView`、`SearchView`、`FavoritesView`、`ScheduleView`、`CreditsView`、`AdminView` |
| `components/` | 可重複使用的畫面元件，依功能分資料夾 | `common/BaseDialog`、`common/TablePager`、`schedule/WeekGrid`、`admin/CourseEditorDialog` |
| `composables/` | 畫面共用的流程邏輯 | `course-search`、`notice`（提示與例外處理）、`confirm`、`hash-route`、`admin-catalog` |
| `stores/` | 跨頁面共用的響應式狀態與快取 | `session`、`catalog`、`planner`、`favorites`、`credits`、`admin` |
| `services/` | 與後端、IndexedDB 溝通 | `api-client`（統一 `ApiError`）、`auth-service`、`catalog-service`、`student-service`、`admin-service` |
| `core/` | 不依賴 DOM 的純邏輯，可單獨測試 | 衝堂與學分上下限、課表圖片／ICS／XLS、分享代碼解析、匯入驗證、學分試算 |
| `i18n/` | 繁體中文／English 字典與 `t()` | `zh-Hant.js`、`en.js` |
| `utils/` | 與業務無關的小工具 | 檔案下載、CSRF Token、試算表套件延遲載入 |
| `styles/` | 外部 CSS（無 inline style） | `base`、`controls`、`schedule`、`admin`、`responsive`、`animations` |

- **路由**：以網址 `#hash` 切換頁面（`composables/hash-route.js`）；未登入一律停在登入頁，管理員與學生看到不同功能。
- **例外處理**：使用者操作一律透過 `composables/notice.js` 的 `run()` 執行；`401` 交由登入流程，其他錯誤顯示於頁面上方；對話框表單的錯誤顯示在表單內。
- **安全**：只用樣板插值輸出文字（不使用 `v-html`）；建置後僅含預先編譯的元件，符合 `script-src 'self'` 的嚴格 CSP。
- **建置**：`scripts/build-pages.mjs` 以 Vite 打包到 `dist/`，再寫入部署環境的公開設定 `js/config.js`。`frontend/public/` 內的檔案原樣複製（含 `_headers`、`404.html`、SheetJS）。

### Application Layer (`backend/supabase/functions/`)
- 共用基礎模組位於 `_shared/`（`http.ts`、`validation.ts`、`auth.ts`、`rate-limit.ts`、`edge-runner.ts`、`supabase-adapter.ts` 支援 ES256/RS256 JWKS 本地驗簽、`graduation-calc.ts`、`conflict-check.ts`、`workbook-import.ts`）。
- 7 支獨立部署之 Edge Functions：
  1. `auth-login`：`GET /auth-login/captcha` 核發一次性 SVG 圖形驗證碼（雜湊寫入 `auth_captchas`），`POST /auth-login` 核銷驗證碼並僅接受 `account_id` 登入。
  2. `courses`：需登入驗證之課程選項（含 `includeLatestBundle=1`）、單學期精簡快取包 (`/courses/bundle?compact=1`)、摘要快取包 (`detailsOnly=1`)、多條件查詢、單筆詳情與匯出資料源。
  3. `favorites`：透過 `requireStudent` 限制僅學生可管理個人收藏。
  4. `timetables`：透過 `requireStudent` 限制僅學生可管理個人課表、僅允許最新學期規劃、呼叫 `rpc_add_timetable_course` 交易式衝堂檢查、`PATCH /timetables/:id/courses/:courseId` 更新 `color_key`/`note` 及 `POST /timetables/import` 匯入分享課表。
  5. `completed-courses`：學生唯讀正式修課紀錄（由管理員於後台維護）。
  6. `graduation-progress`：個人資料唯讀／有限更新與後端畢業學分估算。
  7. `admin`：逐端點強制 `requireAdmin`（即時 Session 驗證），支援 `GET /admin/courses/compact`、`GET /admin/courses/:id`、多條件 `/admin/students` 與 `/admin/users` 查詢、配發學生帳號與維護正式修課紀錄，所有跨表寫入呼叫交易式 RPC 並同步寫入 `audit_logs`。

### Data Layer (`database/` & `backend/supabase/migrations/`)
- 共 16 張資料表全面啟用並強制 `ROW LEVEL SECURITY (FORCE ROW LEVEL SECURITY)`，包含 `auth_captchas` 與擴充後之 `timetable_courses`（`color_key`、`note`）。
- 重要交易（加課衝堂、色塊筆記更新、管理員新增／編輯／作廢正式修課紀錄、課程與時段同步更新、批次匯入提交）皆封裝為 `SECURITY DEFINER` RPC，並限制僅 `service_role` 可呼叫；另提供 `rpc_get_catalog_options`、`rpc_get_semester_courses`、`rpc_get_semester_course_details` 與 `rpc_get_admin_courses_compact` 降低跨網連線往返延遲。
- `profiles.role` 與特權欄位由 `tr_profiles_protect_fields` 觸發器保護，任何學生或網頁 API 皆無法提權。

## 2. 畢業學分估算演算法說明 (`_shared/graduation-calc.ts`)
1. 僅採計 `voided_at IS NULL` 且 `status = 'passed'` 之 `completed_courses` 正式紀錄；`failed` 與已作廢紀錄皆不計入。
2. 透過 `subject_id`（必要時由管理員透過 `course_subject_aliases` 映射等價課程）將同一科目之跨學期修習分組，依該系所門檻之 `retake_policy`（預設 `highest_credits_latest`）僅採計 1 筆通過紀錄，杜絕重修重複灌水。
3. 必修（`required`）與選修（`elective`）分開統計；通識／校訂／系訂／專業細項僅作為輔助統計，不重複加總至總學分。
4. 尚缺少學分固定為 `max(0, 門檻 - 已取得)`，確保不出現負數；無系所或入學年度對應門檻時回傳 `hasRequirement: false`，絕不以固定值 128 代替。
