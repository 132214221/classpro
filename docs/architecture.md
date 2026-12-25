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
- **Core (`frontend/js/core/`)**：
  - `i18n.mjs`：繁體中文／English 雙語字典、`courseTitleForLang`、`courseTypeLabel`、`<template>` 遞迴翻譯 `applyStaticI18n` 與語言變更訂閱機制。
  - `course-schema.mjs` & `catalog-validator.mjs`：課程 32 欄結構定義與節次／週次／匯入驗證。
  - `dom.mjs`：純安全 DOM API（禁用 `innerHTML`）、SheetJS 按需延遲載入、跨站表單 CSRF Nonce 管理。
  - `schedule-logic.mjs`、`timetable-image.mjs`、`timetable-share.mjs`：週課表矩陣、衝堂偵測、9/25 學分上下限檢查 `evaluateSemesterCreditLimit`、Canvas 高解析 PNG 課表出圖（支援色塊與底部「課程筆記」區塊）、`.classpro.json` 分享代碼序列化與安全解析。
  - `xls-export.mjs` & `ics-export.mjs`：32 欄 Excel 匯出（含 `=+-@` 公式前綴防禦及「課表筆記」分頁）與行事曆匯出（附註筆記）。
  - `app-shell.mjs`：路由守衛（未登入強制顯示登入頁）、Header 身分列與統一錯誤處理。
- **Services (`frontend/js/services/`)**：
  - `auth-service.mjs` & `api-client.mjs`：一次性圖形驗證碼取得、帳密驗證登入、變更密碼與統一 HTTP 例外封裝 `ApiError`。
  - `catalog-cache-db.mjs` & `catalog-service.mjs`：IndexedDB 本地持久化快取、最新學期精簡包 (`includeLatestBundle=1`)、4 併發背景預載其餘學期與請求去重。
  - `student-service.mjs` & `admin-service.mjs`：收藏、課表（含色塊／筆記 `PATCH` 與分享 `POST /timetables/import`）、畢業進度、管理員精簡目錄 (`/admin/courses/compact`)、單筆明細與試算表／CSV 解析。
- **Student Views (`frontend/js/student/`)**：
  - `course-search-view.mjs`：本地零網路延遲即時搜尋（11 條件＋排序＋分頁＋晶片移除＋無衝堂篩選＋詳情視窗與即時語言重繪）。
  - `schedule-view.mjs`：多方案預排課表、自訂 8 種色塊與筆記編輯、超修 (`>25`) 標籤、PNG／JSON 分享匯入匯出、XLS／ICS／列印。
  - `credits-view.mjs` & `favorites-view.mjs`：正式歷年修課與畢業學分估算（勾選預排模擬時同步顯示 `<9` 與 `>25` 學分提醒，SVG 進度條僅初始動畫一次）。
- **Admin Views (`frontend/js/admin/`)**：
  - `admin-shell-view.mjs`：管理後台分頁控制與背景預載學生／門檻／稽核資料。
  - `admin-courses-view.mjs`：全目錄精簡索引本地即時搜尋／分頁、編輯時載入完整明細、32 欄試算表匯入預覽與原子提交。
  - `admin-academic-view.mjs`：學生帳號配發、多條件學生即時搜尋（關鍵字＋系所＋入學年＋狀態）、修課紀錄與 CSV 匯入、畢業門檻管理、使用者清單與稽核檢視。
- **Styling (`frontend/css/`)**：外連樣式表 + `animations.css`（純 CSS 微動效、零 inline style、`html[lang="en"]` 版面寬度與字級調校、`prefers-reduced-motion` 無障礙支援）。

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
