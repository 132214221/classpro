# 資安防護架構與弱點掃描修復紀錄

## 一、核心安全控制措施
1. **登入驗證碼防自動化爆破與重放**：`auth-login` 透過 `GET /auth-login/captcha` 核發一次性圖形驗證碼（伺服器端畫成 PNG 點陣圖，回應中不含答案文字，並以 SHA-256 雜湊、過期時間與 `used_at` 寫入 `public.auth_captchas`）；`auth_captchas` 啟用 `FORCE ROW LEVEL SECURITY` 僅允許 `service_role` 存取，防止暴力破解與重複使用同組驗證碼。
2. **身分驗證與角色權限隔離**：Supabase Auth JWT 驗證（Edge Function 採 ES256/RS256 JWKS 驗簽＋管理員端點即時 Session 驗證）+ `requireAuth`/`requireAdmin` + PostgreSQL RLS + `tr_profiles_protect_fields` 觸發器阻止學生或網頁端竄改 `profiles.role`。
3. **資料隔離與防越權**：`favorites`、`timetables` 與預排／收藏頁籤／Edge API／RLS 僅限啟用中的學生帳號存取本人資料，管理員帳號無收藏課程與預排課表功能且不可巡覽他人資料；`completed_courses` 對學生唯讀（僅管理員透過受控交易 RPC 維護，並已全面關閉自助註冊與學生申報端點）；`timetables` 與 `courses` 間以複合外鍵強制同學期約束；課表色塊 `color_key` 受資料表 CHECK 約束與後端白名單保護，筆記 `note` 限制 200 字內並採純文字 `textContent`／Canvas `fillText` 呈現。
4. **XSS、CSP 與本地快取安全**：不使用 `v-html`／`innerHTML`／`outerHTML`／`eval`／`new Function`，畫面文字一律由 Vue 樣板插值輸出（自動跳脫）；配置嚴格 CSP (`script-src 'self'`, `style-src 'self'`, `object-src 'none'`) 並禁止設定 inline `style` 屬性（圖表、色塊與微動效皆採外連 CSS 類別）；`IndexedDB` 僅快取公開課程目錄（不含學生個資或憑證），管理員學生名單僅暫存於登入期間之記憶體並在登出時清除。
5. **SQL Injection、iCalendar、JSON 分享與試算表公式注入防禦**：資料庫端全面採參數化查詢與 `escapeLikePattern`；匯入拒絕公式與 Error 儲存格；`.classpro.json` 課表分享匯入嚴格驗證 `format`、學期格式、筆數上限（30 筆）與色塊白名單；匯出對 `=`, `+`, `-`, `@` 開頭內容加上單引號安全前綴；`.ics` 匯出移除換行字元並跳脫分隔符。
6. **Secrets 與檔案隔離**：`.gitignore` 排除 `.env`、`.temp/` 與校方原始 `課程查詢.xlsx`；`scripts/verify-pages-artifact.mjs` 強制驗證 `dist/` 無 `.xlsx` 或後端金鑰。

## 二、自動化弱點掃描修復歷程（OWASP ZAP 實測發現與修正）
> 以下為改寫成 Vue 之前（v2）的修復紀錄，檔名與函式名指當時的程式。現行版本的 CSRF Token 位於 `frontend/src/utils/csrf.js`。
執行真實 `OWASP ZAP zap-baseline.py` 掃描時，曾偵測出以下問題並已完成根本修復與重測驗證：

1. **發現 1：`[10024] Information Disclosure - Sensitive Information in URL`（Low/Warning）**
   - **位置**：含密碼欄位之表單（`#inline-login-form`、`#password-form`、`#admin-create-student-form`）
   - **修正方式**：於 `index.html` 所有含密碼欄位的表單顯式加上 `method="post"` 並實作防重送驗證，移除冗餘靜態頁。重掃後 `[10024]` 完全消除。

2. **發現 2：`[10202] Absence of Anti-CSRF Tokens`（Medium）**
   - **位置**：`frontend/index.html`
   - **修正方式**：一般由 JS 攔截以 Bearer Token 呼叫 Edge API 的表單移除多餘 `method` 屬性；含密碼的 `method="post"` 表單（登入、改密碼、配發學生帳號）加入 `<input type="hidden" name="csrf_token">`，並於 `dom.mjs`（`issueFormCsrfToken` / `verifyFormCsrfToken`）、`app.mjs` 與 `admin-academic-view.mjs` 以 `crypto.randomUUID()` 與 `sessionStorage` 驗證。
   - **重測結果**：重新建置並重跑 `OWASP ZAP` 後，**`[10024]` 與 `[10202]` 皆 PASS，Low / Medium / High / Critical 等級弱點數皆為 0**。

3. **發現 3：`[90004]` Cross-Origin Isolation 標頭缺失（Low）與 404 Content-Type 缺失 `[10019]`**
   - **位置**：`scripts/dev-server.mjs`
   - **修正方式**：補齊 `Cross-Origin-Opener-Policy: same-origin`、`Cross-Origin-Embedder-Policy: require-corp`、`Cross-Origin-Resource-Policy: same-origin` 與 404/403 回應之 `Content-Type: text/plain; charset=utf-8`。重掃後 `[90004]` 與 `[10019]` 完全消除。

4. **CodeQL 說明**：本專案已於 `.github/workflows/security-scan.yml` 完整配置 `github/codeql-action`（JavaScript/TypeScript `security-extended`），可於推送至 GitHub 後自動執行分析。
