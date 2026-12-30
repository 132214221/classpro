import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { access, lstat, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, extname, join, resolve, sep } from 'node:path';
import test, { after } from 'node:test';
import { fileURLToPath } from 'node:url';
import { buildPagesArtifact } from '../../scripts/build-pages.mjs';

const CHROME_CANDIDATES = [
    '/root/.cache/ms-playwright/chromium_headless_shell-1259/chrome-headless-shell-linux64/chrome-headless-shell',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
];

async function findChrome() {
    for (const p of CHROME_CANDIDATES) {
        try {
            await access(p);
            return p;
        } catch {
            // continue
        }
    }
    return null;
}

class CdpClient {
    constructor(ws) {
        this.ws = ws;
        this.seq = 0;
        this.pending = new Map();
        this.events = [];
        ws.addEventListener('message', ev => {
            const msg = JSON.parse(String(ev.data));
            if (msg.id) {
                const entry = this.pending.get(msg.id);
                if (entry) {
                    this.pending.delete(msg.id);
                    if (msg.error) entry.reject(new Error(msg.error.message));
                    else entry.resolve(msg.result);
                }
            } else if (msg.method) {
                this.events.push(msg);
            }
        });
    }
    send(method, params = {}) {
        const id = ++this.seq;
        return new Promise((resolvePromise, reject) => {
            this.pending.set(id, { resolve: resolvePromise, reject });
            this.ws.send(JSON.stringify({ id, method, params }));
        });
    }
    async eval(expression) {
        const res = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
        if (res.exceptionDetails) {
            const desc = res.exceptionDetails.exception?.description || res.exceptionDetails.text;
            throw new Error(`Browser eval exception: ${desc}`);
        }
        return res.result?.value;
    }
}

/** 兩個測試共用一次建置；config.js 由測試伺服器依模擬 API 的埠號提供。 */
let sitePromise;
function buildSite() {
    sitePromise ??= (async () => {
        const outDir = await mkdtemp(join(tmpdir(), 'classpro-smoke-'));
        const local = 'http://127.0.0.1:9';
        await buildPagesArtifact({
            outDir,
            config: { supabaseUrl: local, supabasePublishableKey: 'TEST_PUBLIC_KEY', apiBaseUrl: local, environment: 'test' },
        });
        return outDir;
    })();
    return sitePromise;
}

after(async () => {
    if (sitePromise) await rm(await sitePromise, { recursive: true, force: true });
});

/** 模擬使用者輸入：設定欄位值並送出 v-model 監聽的事件。 */
const FILL = `const fill = (target, value) => {
    const element = typeof target === 'string' ? document.querySelector(target) : target;
    element.value = value;
    element.dispatchEvent(new Event(element.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
};`;

async function startStaticWithConfig(apiPort) {
    const base = resolve(await buildSite());
    const types = {
        '.html': 'text/html; charset=utf-8',
        '.js': 'application/javascript; charset=utf-8',
        '.mjs': 'application/javascript; charset=utf-8',
        '.css': 'text/css; charset=utf-8',
        '.svg': 'image/svg+xml',
    };
    const server = createServer(async (req, res) => {
        const raw = (req.url || '/').split('?')[0];
        const rel = raw === '/' ? 'index.html' : raw.replace(/^\/+/u, '');
        if (rel === 'js/config.js') {
            res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
            res.end(`globalThis.CLASSPRO_CONFIG = Object.freeze(${JSON.stringify({
                supabaseUrl: `http://127.0.0.1:${apiPort}`,
                supabasePublishableKey: 'TEST_PUBLIC_KEY',
                apiBaseUrl: `http://127.0.0.1:${apiPort}`,
                environment: 'test',
            })});`);
            return;
        }
        const full = resolve(base, rel);
        const prefix = base.endsWith(sep) ? base : base + sep;
        if (!full.startsWith(prefix)) { res.writeHead(403); res.end(); return; }
        try {
            const st = await lstat(full);
            if (st.isDirectory()) { res.writeHead(404); res.end(); return; }
            res.writeHead(200, { 'Content-Type': types[extname(full)] || 'application/octet-stream' });
            res.end(await readFile(full));
        } catch {
            res.writeHead(404);
            res.end();
        }
    });
    return new Promise(r => server.listen(0, '127.0.0.1', () => r(server)));
}

test('真實無頭瀏覽器驗證：進站即登入、無訪客無註冊無淡字提示、CSP 正常', { timeout: 90_000 }, async t => {
    const chromePath = await findChrome();
    if (!chromePath) {
        t.skip('無本地 Chromium 執行檔，略過無頭瀏覽器測試');
        return;
    }

    const webServer = await startStaticWithConfig(9);
    t.after(() => webServer.close());

    const chrome = spawn(chromePath, [
        '--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', 'about:blank',
    ], { stdio: ['ignore', 'ignore', 'pipe'] });
    t.after(() => chrome.kill('SIGKILL'));

    const wsUrl = await new Promise((resolveUrl, reject) => {
        let buf = '';
        const timer = setTimeout(() => reject(new Error('Chrome DevTools timeout')), 45_000);
        chrome.stderr.on('data', chunk => {
            buf += String(chunk);
            const m = /DevTools listening on (ws:\/\/[^\s]+)/u.exec(buf);
            if (m) {
                clearTimeout(timer);
                resolveUrl(m[1]);
            }
        });
    });

    const listRes = await fetch(wsUrl.replace(/^ws:/u, 'http:').replace(/\/devtools\/browser\/.+$/u, '/json/list'));
    const targets = await listRes.json();
    const ws = new WebSocket(targets[0].webSocketDebuggerUrl);
    await new Promise(r => ws.addEventListener('open', r, { once: true }));
    t.after(() => ws.close());

    const cdp = new CdpClient(ws);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');

    const webBase = `http://127.0.0.1:${webServer.address().port}`;
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    await cdp.send('Page.navigate', { url: `${webBase}/index.html` });
    await new Promise(r => setTimeout(r, 300));

    // 一進站直接看到登入畫面，且無訪客、無註冊、無 placeholder 提示
    assert.equal(await cdp.eval('document.getElementById("login-page").hidden'), false);
    assert.equal(await cdp.eval('document.getElementById("search-page").hidden'), true);
    assert.equal(await cdp.eval('document.querySelector("#inline-login-form [name=identifier]").getAttribute("placeholder")'), null);
    assert.equal(await cdp.eval('document.body.textContent.includes("註冊")'), false);
    assert.equal(await cdp.eval('document.body.textContent.includes("訪客")'), false);
    assert.equal(await cdp.eval('document.body.textContent.includes("申報")'), false);

    // 即使強行切到 #student hash，未登入狀態下仍鎖定停在登入頁
    await cdp.send('Page.navigate', { url: `${webBase}/index.html#student` });
    await new Promise(r => setTimeout(r, 250));
    assert.equal(await cdp.eval('document.getElementById("login-page").hidden'), false);
    assert.equal(await cdp.eval('document.getElementById("search-page").hidden'), true);

    // 手機視口檢查內嵌登入表單，且確認獨立舊登入頁 login.html 與註冊頁 register.html 皆已移除 (404)
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await new Promise(r => setTimeout(r, 150));
    assert.match(await cdp.eval('document.querySelector("#login-page h1")?.textContent || ""'), /系統登入/u);
    assert.equal(await cdp.eval('document.querySelector("#inline-login-form [name=identifier]").getAttribute("placeholder")'), null);

    const [loginCheck, regCheck] = await Promise.all([
        fetch(`${webBase}/login.html`),
        fetch(`${webBase}/register.html`),
    ]);
    assert.equal(loginCheck.status, 404);
    assert.equal(regCheck.status, 404);

    const exceptions = cdp.events.filter(e => e.method === 'Runtime.exceptionThrown');
    assert.equal(exceptions.length, 0, `Unexpected browser exceptions: ${JSON.stringify(exceptions)}`);
});

test('真實無頭瀏覽器驗證：課程查詢與分頁無閃現垂直捲軸且表寬穩定', { timeout: 90_000 }, async t => {
    const chromePath = await findChrome();
    if (!chromePath) {
        t.skip('無本地 Chromium 執行檔，略過無頭瀏覽器測試');
        return;
    }

    const mockCourses = Array.from({ length: 24 }, (_, i) => ({
        id: `11111111-1111-4111-8111-${String(i + 1).padStart(12, '0')}`,
        course_key: `1152:22140012${String(i).padStart(2, '0')}`,
        semester: '1152',
        full_code: `22140012${String(i).padStart(2, '0')}`,
        course_code: `2214001${i}`,
        section: '01',
        course_name: `排版穩定性測試課程 ${i + 1}`,
        english_name: `Stability Course ${i + 1}`,
        credits: 3,
        hours: 3,
        course_type: i % 2 === 0 ? '專業必修' : '專業選修',
        course_type_code: i % 2 === 0 ? '3' : '7',
        department_code: '22140',
        department_name: '資訊管理系(日間部四技)',
        class_group: '2 年級 B0 組',
        grade: '2',
        is_closed: false,
        is_archived: false,
        source_serial: String(i + 1).padStart(4, '0'),
        main_teacher: i === 0 ? '王主授老師' : `教師${i + 1}`,
        teachers: i === 0 ? '王主授老師、李協同老師' : `教師${i + 1}`,
        enrollment_total: 42,
        enrollment_male: 20,
        enrollment_female: 22,
        remarks: i === 0 ? '需自備筆電與修過基礎程式' : '',
        chinese_summary: i === 0 ? '完整中文課程摘要內容' : '',
        english_summary: i === 0 ? 'Full English summary content' : '',
        old_main_teacher_code: 'T001',
        old_subject_code: 'OLD001',
        old_schedule_code: 'SCH01',
        old_schedule_name: '資管二B',
        old_teacher_codes: 'T001,T002',
        meetings: [{ weekday: (i % 5) + 1, periods: [(i % 8) + 1], periods_text: String((i % 8) + 1), classroom: `F${300 + i}`, weeks: 'all', weeks_text: '全18週' }],
    }));

    const mockPastCourses = [{
        id: '22222222-2222-4222-8222-000000000001',
        course_key: '1151:221400099012B0',
        semester: '1151',
        full_code: '221400099012B0',
        course_code: '0099',
        section: '01',
        course_name: '歷史學期課程範例',
        english_name: 'Past Semester Course',
        credits: 2,
        hours: 2,
        course_type: '專業選修',
        course_type_code: '7',
        department_code: '22140',
        department_name: '資訊管理系(日間部四技)',
        class_group: '2 年級 B0 組',
        grade: '2',
        is_closed: false,
        is_archived: false,
        main_teacher: '趙歷史老師',
        teachers: '趙歷史老師',
        enrollment_total: 30,
        remarks: '歷史備註',
        meetings: [{ weekday: 3, periods: [3, 4], periods_text: '3,4', classroom: 'B101', weeks: 'all', weeks_text: '全18週' }],
    }];

    const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(JSON.stringify({
        sub: '00000000-0000-4000-8000-000000000001',
        aud: 'authenticated',
        role: 'authenticated',
        exp: Math.floor(Date.now() / 1000) + 3600,
    })).toString('base64url');
    const fakeJwt = `${header}.${payload}.sig`;
    let detailByIdHits = 0;
    let activeMockRole = 'student';
    let adminStudentEndpointHits = 0;
    let adminCompactHits = 0;
    let adminUsersHits = 0;
    let coursesBundleHits = 0;

    const apiServer = createServer((req, res) => {
        const origin = req.headers.origin || '*';
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Access-Control-Allow-Headers', 'authorization, x-client-info, apikey, content-type, x-supabase-api-version');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
        if (req.method === 'OPTIONS') {
            res.writeHead(204);
            res.end();
            return;
        }
        const url = new URL(req.url || '/', 'http://127.0.0.1');
        res.setHeader('Content-Type', 'application/json');
        if (url.pathname === '/auth-login/captcha') {
            res.end(JSON.stringify({
                data: {
                    captchaId: '77777777-7777-4777-8777-777777777777',
                    imageDataUrl: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
                    expiresIn: 300,
                },
            }));
            return;
        }
        if (url.pathname === '/auth-login') {
            let body = '';
            req.on('data', chunk => { body += String(chunk); });
            req.on('end', () => {
                let parsedBody = {};
                try { parsedBody = JSON.parse(body || '{}'); } catch { parsedBody = {}; }
                if (!parsedBody.captchaId || !parsedBody.captchaCode) {
                    res.statusCode = 422;
                    res.end(JSON.stringify({ error: { code: 'INVALID_CAPTCHA', message: '驗證碼錯誤' } }));
                    return;
                }
                activeMockRole = String(parsedBody.identifier || '').startsWith('adm') ? 'admin' : 'student';
                const user = activeMockRole === 'admin'
                    ? { id: '00000000-0000-4000-8000-000000000001', account_id: 'adm_classpro', full_name: '測試管理員', role: 'admin', department_id: null, admission_year: null }
                    : { id: '00000000-0000-4000-8000-000000000001', account_id: '100000002', full_name: '測試學生', role: 'student', department_id: '22140', admission_year: 113 };
                res.end(JSON.stringify({
                    data: {
                        session: { access_token: fakeJwt, refresh_token: 'mock-refresh', expires_in: 3600, token_type: 'bearer' },
                        user,
                    },
                }));
            });
            return;
        }
        if (url.pathname === '/auth/v1/logout') {
            res.end('{}');
            return;
        }
        if (url.pathname === '/auth/v1/user') {
            res.end(JSON.stringify({ id: '00000000-0000-4000-8000-000000000001', aud: 'authenticated', role: 'authenticated' }));
            return;
        }
        if (url.pathname === '/graduation-progress/me') {
            const profile = activeMockRole === 'admin'
                ? { id: '00000000-0000-4000-8000-000000000001', account_id: 'adm_classpro', full_name: '測試管理員', role: 'admin', department_id: null, admission_year: null }
                : { id: '00000000-0000-4000-8000-000000000001', account_id: '100000002', full_name: '測試學生', role: 'student', department_id: '22140', admission_year: 113 };
            res.end(JSON.stringify({
                data: { profile },
            }));
            return;
        }
        if (url.pathname === '/admin/courses/compact') {
            adminCompactHits += 1;
            res.end(JSON.stringify({
                data: mockCourses.map(c => ({
                    ...c,
                    departments: { department_code: c.department_code, department_name: c.department_name },
                })),
                meta: { catalogRevision: 1, total: mockCourses.length },
            }));
            return;
        }
        if (url.pathname.startsWith('/admin/users')) {
            adminUsersHits += 1;
            const mockUsers = [
                {
                    id: '00000000-0000-4000-8000-000000000001',
                    account_id: '100000002',
                    email: '100000002@student.classpro.local',
                    full_name: '測試學生',
                    role: 'student',
                    department_id: 'dept-22140',
                    admission_year: 113,
                    is_active: true,
                    departments: { department_code: '22140', department_name: '資訊管理系(日間部四技)' },
                },
                {
                    id: '00000000-0000-4000-8000-000000000002',
                    account_id: 'adm_classpro',
                    email: 'adm_classpro@admin.classpro.local',
                    full_name: '測試管理員',
                    role: 'admin',
                    department_id: null,
                    admission_year: null,
                    is_active: true,
                    departments: null,
                },
            ];
            res.end(JSON.stringify({ data: mockUsers, meta: { total: mockUsers.length } }));
            return;
        }
        if (url.pathname === '/admin/graduation-requirements') {
            res.end(JSON.stringify({
                data: [{
                    id: 'req-113',
                    department_id: 'dept-22140',
                    admission_year: 113,
                    required_total: 128,
                    required_mandatory: 78,
                    required_elective: 50,
                    rule_note: '日間部標準',
                    version: 1,
                    departments: { department_code: '22140', department_name: '資訊管理系(日間部四技)' },
                }],
            }));
            return;
        }
        if (url.pathname === '/admin/audit-logs') {
            res.end(JSON.stringify({
                data: [{
                    id: 'audit-1',
                    created_at: '2026-12-24T08:00:00Z',
                    action: 'student.create',
                    target_table: 'profiles',
                    target_id: '100000002',
                    outcome: 'success',
                }],
                meta: { total: 1 },
            }));
            return;
        }
        if (url.pathname.startsWith('/admin/')) {
            res.end(JSON.stringify({ data: [], meta: { total: 0 } }));
            return;
        }
        if (url.pathname === '/courses/options') {
            const payload = {
                semesters: ['1152', '1151'],
                departments: [{ id: 'dept-22140', department_code: '22140', department_name: '資訊管理系(日間部四技)' }],
                types: [{ code: '3', name: '專業必修' }, { code: '7', name: '專業選修' }],
                grades: ['1', '2', '3', '4'],
                weekdays: [1, 2, 3, 4, 5],
                periods: [1, 2, 3, 4, 5, 6, 7, 8],
                catalogRevision: 1,
            };
            if (url.searchParams.get('includeLatestBundle') === '1') {
                payload.latestBundle = {
                    semester: '1152',
                    compact: true,
                    courses: mockCourses.map(({ chinese_summary, english_summary, old_main_teacher_code, old_subject_code, old_schedule_code, old_schedule_name, old_teacher_codes, ...rest }) => rest),
                };
            }
            res.end(JSON.stringify({ data: payload }));
            return;
        }
        if (url.pathname === '/courses/bundle') {
            coursesBundleHits += 1;
            const sem = url.searchParams.get('semester') || '1152';
            const list = sem === '1151' ? mockPastCourses : mockCourses;
            if (url.searchParams.get('detailsOnly') === '1') {
                const details = list.map(c => ({
                    id: c.id,
                    source_serial: c.source_serial || '',
                    chinese_summary: c.chinese_summary || '',
                    english_summary: c.english_summary || '',
                    old_main_teacher_code: c.old_main_teacher_code || '',
                    old_subject_code: c.old_subject_code || '',
                    old_schedule_code: c.old_schedule_code || '',
                    old_schedule_name: c.old_schedule_name || '',
                    old_teacher_codes: c.old_teacher_codes || '',
                }));
                res.end(JSON.stringify({ data: details, meta: { semester: sem, catalogRevision: 1, detailsOnly: true } }));
                return;
            }
            res.end(JSON.stringify({ data: list, meta: { semester: sem, catalogRevision: 1, compact: true } }));
            return;
        }
        if (url.pathname.startsWith('/courses/')) {
            detailByIdHits += 1;
            const targetId = decodeURIComponent(url.pathname.slice('/courses/'.length));
            const found = [...mockCourses, ...mockPastCourses].find(c => c.id === targetId);
            res.end(JSON.stringify({ data: found ?? null }));
            return;
        }
        if (url.pathname === '/favorites') {
            if (activeMockRole === 'admin') adminStudentEndpointHits += 1;
            res.end(JSON.stringify({
                data: [{
                    id: 'fav-1',
                    course_id: mockCourses[0].id,
                    created_at: '2026-12-22T00:00:00Z',
                    unavailable: false,
                    course: mockCourses[0],
                }],
            }));
            return;
        }
        if (url.pathname === '/timetables') {
            if (activeMockRole === 'admin') adminStudentEndpointHits += 1;
            const firstDetail = {
                id: 't1',
                name: '預設課表',
                semester: '1152',
                version: 1,
                courses: [{ ...mockCourses[0], color_key: 'default', note: '' }],
                unavailable_course_ids: [],
                total_credits: 3,
                conflicts: [],
            };
            const list = [{ id: 't1', name: '預設課表', semester: '1152', version: 1, course_ids: [mockCourses[0].id] }];
            res.end(JSON.stringify({
                data: list,
                ...(url.searchParams.get('includeFirstDetail') === '1' ? { meta: { firstDetail } } : {}),
            }));
            return;
        }
        if (/^\/timetables\/[^/]+\/courses\/[^/]+$/u.test(url.pathname) && req.method === 'PATCH') {
            let body = '';
            req.on('data', chunk => { body += String(chunk); });
            req.on('end', () => {
                const parsed = JSON.parse(body || '{}');
                res.end(JSON.stringify({ data: { timetable_id: 't1', course_id: mockCourses[0].id, ...parsed } }));
            });
            return;
        }
        if (url.pathname === '/timetables/import' && req.method === 'POST') {
            res.statusCode = 201;
            res.end(JSON.stringify({
                data: {
                    timetable: { id: 't2', name: '匯入課表', semester: '1152', version: 1, courses: [{ ...mockCourses[0], color_key: 'teal', note: '筆記' }], conflicts: [] },
                    importedCount: 1,
                    skipped: [],
                },
            }));
            return;
        }
        if (url.pathname.startsWith('/timetables/')) {
            res.end(JSON.stringify({ data: { id: 't1', name: '預設課表', semester: '1152', version: 1, courses: [{ ...mockCourses[0], color_key: 'default', note: '' }], conflicts: [] } }));
            return;
        }
        if (url.pathname === '/graduation-progress') {
            res.end(JSON.stringify({
                data: {
                    profile: {
                        id: '00000000-0000-4000-8000-000000000001',
                        full_name: '測試學生',
                        department_code: '22140',
                        department_name: '資訊管理系(日間部四技)',
                        admission_year: 113,
                    },
                    hasRequirement: true,
                    missingProfileContext: [],
                    summary: {
                        earned_total: 84,
                        required_total: 128,
                        remaining_total: 44,
                        progress_percent: 65.6,
                        earned_mandatory: 61,
                        required_mandatory: 78,
                        remaining_mandatory: 17,
                        mandatory_percent: 78.2,
                        earned_elective: 23,
                        required_elective: 50,
                        remaining_elective: 27,
                        elective_percent: 46,
                    },
                    records: [{
                        semester: '1141',
                        course_code: '9999',
                        course_name: '已修通過課程',
                        course_type: 'required',
                        course_category: 'major_required',
                        numeric_credits: 3,
                        grade: '90',
                        status: 'passed',
                        counting_status: 'counted',
                    }],
                },
            }));
            return;
        }
        res.statusCode = 404;
        res.end(JSON.stringify({ error: { message: 'Not found' } }));
    });
    await new Promise(r => apiServer.listen(0, '127.0.0.1', r));
    t.after(() => apiServer.close());

    const webServer = await startStaticWithConfig(apiServer.address().port);
    t.after(() => webServer.close());

    const chrome = spawn(chromePath, [
        '--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', 'about:blank',
    ], { stdio: ['ignore', 'ignore', 'pipe'] });
    t.after(() => chrome.kill('SIGKILL'));

    const wsUrl = await new Promise((resolveUrl, reject) => {
        let buf = '';
        const timer = setTimeout(() => reject(new Error('Chrome DevTools timeout')), 45_000);
        chrome.stderr.on('data', chunk => {
            buf += String(chunk);
            const m = /DevTools listening on (ws:\/\/[^\s]+)/u.exec(buf);
            if (m) {
                clearTimeout(timer);
                resolveUrl(m[1]);
            }
        });
    });

    const listRes = await fetch(wsUrl.replace(/^ws:/u, 'http:').replace(/\/devtools\/browser\/.+$/u, '/json/list'));
    const targets = await listRes.json();
    const ws = new WebSocket(targets[0].webSocketDebuggerUrl);
    await new Promise(r => ws.addEventListener('open', r, { once: true }));
    t.after(() => ws.close());

    const cdp = new CdpClient(ws);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');

    const webBase = `http://127.0.0.1:${webServer.address().port}`;
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    await cdp.send('Page.navigate', { url: `${webBase}/index.html` });

    for (let i = 0; i < 40; i++) {
        await new Promise(r => setTimeout(r, 50));
        if (await cdp.eval('Boolean(document.querySelector("#inline-login-form input[name=csrf_token]")?.value && document.querySelector("#inline-login-form input[name=captchaId]")?.value)')) break;
    }

    await cdp.eval(`(() => {
        ${FILL}
        fill('#inline-login-form [name="identifier"]', '100000002');
        fill('#inline-login-form [name="password"]', '100000002');
        fill('#inline-login-form [name="captchaCode"]', 'A7K9');
        document.querySelector('#inline-login-form button[type="submit"]').click();
    })()`);

    for (let i = 0; i < 40; i++) {
        await new Promise(r => setTimeout(r, 100));
        const ready = await cdp.eval('Boolean(document.querySelector("#search-page:not([hidden])") && document.querySelector(".course-table"))').catch(() => false);
        if (ready) break;
    }

    const measureSearch = async (width, height, keyword) => {
        await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 700 });
        await new Promise(r => setTimeout(r, 100));
        return cdp.eval(`(async () => {
            const samples = [];
            const start = performance.now();
            ${FILL}
            fill('#search-form [name="q"]', ${JSON.stringify(keyword)});
            document.getElementById('search-form').requestSubmit();
            await new Promise(resolve => {
                function tick() {
                    const table = document.querySelector('.course-table');
                    const wrap = document.querySelector('.result-table-wrap');
                    const cards = document.querySelectorAll('.result-cards .course-card');
                    const ws = wrap ? getComputedStyle(wrap) : null;
                    samples.push({
                        overflowY: ws ? ws.overflowY : null,
                        wrapVertDiff: wrap ? (wrap.scrollHeight - wrap.clientHeight) : 0,
                        wrapClientW: wrap ? wrap.clientWidth : 0,
                        tableW: table ? Math.round(table.getBoundingClientRect().width * 100) / 100 : 0,
                        cardW: cards[0] ? Math.round(cards[0].getBoundingClientRect().width * 100) / 100 : 0,
                        docClientW: document.documentElement.clientWidth,
                    });
                    if (performance.now() - start >= 550) { resolve(); return; }
                    requestAnimationFrame(tick);
                }
                requestAnimationFrame(tick);
            });
            const tw = samples.map(s => s.tableW).filter(Boolean);
            const cw = samples.map(s => s.wrapClientW).filter(Boolean);
            const kw = samples.map(s => s.cardW).filter(Boolean);
            const dw = samples.map(s => s.docClientW);
            return {
                overflowYs: [...new Set(samples.map(s => s.overflowY).filter(Boolean))],
                maxWrapVertDiff: Math.max(...samples.map(s => s.wrapVertDiff)),
                tableDelta: tw.length ? Math.max(...tw) - Math.min(...tw) : 0,
                wrapDelta: cw.length ? Math.max(...cw) - Math.min(...cw) : 0,
                cardDelta: kw.length ? Math.max(...kw) - Math.min(...kw) : 0,
                docClientWDelta: Math.max(...dw) - Math.min(...dw),
            };
        })()`);
    };

    const desktopAll = await measureSearch(1280, 800, '');
    assert.deepEqual(desktopAll.overflowYs, ['hidden']);
    assert.equal(desktopAll.maxWrapVertDiff, 0);
    assert.equal(desktopAll.tableDelta, 0);
    assert.equal(desktopAll.wrapDelta, 0);
    assert.equal(desktopAll.docClientWDelta, 0);

    const narrowTable = await measureSearch(1050, 800, '');
    assert.deepEqual(narrowTable.overflowYs, ['hidden']);
    assert.equal(narrowTable.maxWrapVertDiff, 0);
    assert.equal(narrowTable.tableDelta, 0);

    const mobileCards = await measureSearch(390, 844, '');
    assert.equal(mobileCards.cardDelta, 0);
    assert.equal(mobileCards.docClientWDelta, 0);

    // 切回桌機寬度，驗證教師篩選、完整課程明細（含備註/摘要/舊碼）、無重複 #filter-category
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    await new Promise(r => setTimeout(r, 100));
    assert.equal(await cdp.eval('document.getElementById("filter-category")'), null);

    await cdp.eval('document.getElementById("advanced-toggle").click()');
    await cdp.eval(`(() => {
        ${FILL}
        fill('#search-form [name="teacher"]', '李協同');
        document.getElementById('search-form').requestSubmit();
    })()`);
    await new Promise(r => setTimeout(r, 120));
    assert.equal(await cdp.eval('document.querySelectorAll(".course-table tbody tr").length'), 1);
    assert.equal(await cdp.eval('document.querySelector(".inline-badge.remark")'), null);
    assert.equal(await cdp.eval('[...document.querySelectorAll(".inline-badge")].some(node => node.textContent.trim() === "備註")'), false);

    await cdp.eval('document.querySelector(".course-table [data-course-detail]").click()');
    const detailText = await cdp.eval('document.getElementById("detail-content")?.textContent || ""');
    assert.equal(detailByIdHits, 0);
    assert.match(detailText, /王主授老師/u);
    assert.match(detailText, /42 人/u);
    assert.match(detailText, /需自備筆電與修過基礎程式/u);
    assert.match(detailText, /完整中文課程摘要內容/u);
    assert.match(detailText, /Full English summary content/u);
    assert.match(detailText, /OLD001/u);
    await cdp.eval('document.querySelector("#detail-dialog [data-close-dialog]").click()');

    // 收藏課程頁面顯示授課教師，且可直接點進課程詳情檢視完整內容
    await cdp.eval('location.hash = "#favorites"');
    await new Promise(r => setTimeout(r, 120));
    const favCardText = await cdp.eval('document.getElementById("favorites-list")?.textContent || ""');
    assert.match(favCardText, /王主授老師、李協同老師/u);
    await cdp.eval('document.querySelector("#favorites-list [data-course-detail]").click()');
    assert.equal(await cdp.eval('Boolean(document.getElementById("detail-dialog")?.open)'), true);
    assert.match(await cdp.eval('document.getElementById("detail-content")?.textContent || ""'), /完整中文課程摘要內容/u);
    await cdp.eval('document.querySelector("#detail-dialog [data-close-dialog]").click()');
    await cdp.eval('location.hash = "#student"');
    await new Promise(r => setTimeout(r, 100));

    // 過去學期 1151 不開放加入預排課表；最新學期 1152 可加入預排
    assert.equal(await cdp.eval('Boolean(document.getElementById("result-plan-select"))'), true);
    assert.equal(await cdp.eval('document.querySelectorAll(".course-table [data-course-add]").length > 0'), true);
    await cdp.eval('document.getElementById("clear-all-search").click()');
    await cdp.eval(`(() => {
        ${FILL}
        fill('#query-semester', '1151');
        document.getElementById('search-form').requestSubmit();
    })()`);
    await new Promise(r => setTimeout(r, 150));
    assert.equal(await cdp.eval('document.getElementById("result-plan-select")'), null);
    assert.equal(await cdp.eval('document.querySelectorAll(".course-table [data-course-add]").length'), 0);
    assert.equal(await cdp.eval('document.querySelectorAll(".course-table [data-course-favorite]").length > 0'), true);

    // 預排課表新增視窗僅顯示最新學期 1152，低於 9 學分不顯示警告，點擊課表事件可開啟詳情與自訂色塊/筆記
    await cdp.eval('location.hash = "#schedule"');
    await new Promise(r => setTimeout(r, 120));
    assert.equal(await cdp.eval('document.getElementById("conflict-region")?.textContent?.includes("9 學分")'), false);
    await cdp.eval('document.querySelector("#week-grid [data-course-detail]").click()');
    for (let i = 0; i < 20; i++) {
        await new Promise(r => setTimeout(r, 50));
        if (await cdp.eval('Boolean(document.getElementById("detail-dialog")?.open)')) break;
    }
    assert.equal(await cdp.eval('Boolean(document.getElementById("detail-dialog")?.open)'), true);
    assert.equal(await cdp.eval('document.getElementById("detail-plan-custom")?.hidden'), false);
    await cdp.eval(`(() => {
        document.querySelector('#detail-plan-swatches [data-color-key="teal"]').click();
        ${FILL}
        fill('#detail-plan-note', '自訂測試筆記');
        document.getElementById('detail-plan-save').click();
    })()`);
    await new Promise(r => setTimeout(r, 120));
    assert.equal(await cdp.eval('Boolean(document.querySelector("#week-grid .event.color-teal .event-note-badge"))'), true);
    await cdp.eval('document.querySelector("#detail-dialog [data-close-dialog]").click()');

    // 分享匯出視窗與課表圖片匯出
    await cdp.eval('document.getElementById("export-plan-share").click()');
    await new Promise(r => setTimeout(r, 80));
    const shareVal = await cdp.eval('document.getElementById("share-plan-json")?.value || ""');
    assert.match(shareVal, /"color_key":\s*"teal"/u);
    assert.match(shareVal, /"note":\s*"自訂測試筆記"/u);
    await cdp.eval('document.querySelector("#share-plan-dialog [data-close-dialog]").click()');
    await cdp.eval('document.getElementById("export-plan-image").click()');
    await new Promise(r => setTimeout(r, 150));

    await cdp.eval('document.querySelector("#schedule-page [data-create-plan]").click()');
    const planSemValues = await cdp.eval('[...document.querySelectorAll("#plan-semester option")].map(o => o.value)');
    assert.deepEqual(planSemValues, ['1152']);
    await cdp.eval('document.querySelector("#plan-dialog [data-close-dialog]").click()');

    // 畢業學分進度長條圖：初始掛載僅動畫一次，切換模擬與重返頁籤不重播 barGrowX 且保持同一個 SVG 節點
    await cdp.eval('location.hash = "#credits"');
    for (let i = 0; i < 20; i++) {
        await new Promise(r => setTimeout(r, 50));
        if (await cdp.eval('Boolean(document.querySelector(".credit-chart-svg"))')) break;
    }
    await new Promise(r => setTimeout(r, 450));
    const creditStateBefore = await cdp.eval(`(() => {
        const svg = document.querySelector('.credit-chart-svg');
        window.__testChartSvg = svg;
        window.__testAnimCount = 0;
        svg.addEventListener('animationstart', () => { window.__testAnimCount += 1; });
        return {
            hasAnimateEnter: svg.classList.contains('animate-enter'),
            mandW: Number(svg.querySelector('.bar-mandatory')?.getAttribute('width') || 0),
        };
    })()`);
    assert.equal(creditStateBefore.hasAnimateEnter, true);

    await cdp.eval('document.getElementById("credits-simulate-plan").click()');
    await new Promise(r => setTimeout(r, 150));
    const creditSimAlertText = await cdp.eval('document.getElementById("credit-sim-alerts")?.textContent || ""');
    assert.match(creditSimAlertText, /9 學分/u);

    const creditAfterSim = await cdp.eval(`(() => {
        const svg = document.querySelector('.credit-chart-svg');
        return {
            sameNode: svg === window.__testChartSvg,
            hasAnimateEnter: svg.classList.contains('animate-enter'),
            animCount: window.__testAnimCount,
            mandW: Number(svg.querySelector('.bar-mandatory')?.getAttribute('width') || 0),
        };
    })()`);
    assert.equal(creditAfterSim.sameNode, true);
    assert.equal(creditAfterSim.hasAnimateEnter, false);
    assert.equal(creditAfterSim.animCount, 0);
    assert.equal(creditAfterSim.mandW > creditStateBefore.mandW, true);

    await cdp.eval('location.hash = "#schedule"');
    await new Promise(r => setTimeout(r, 80));
    await cdp.eval('location.hash = "#credits"');
    await new Promise(r => setTimeout(r, 120));
    const creditAfterReturn = await cdp.eval(`({
        sameNode: document.querySelector('.credit-chart-svg') === window.__testChartSvg,
        animCount: window.__testAnimCount,
    })`);
    assert.equal(creditAfterReturn.sameNode, true);
    assert.equal(creditAfterReturn.animCount, 0);

    // 多語言切換 (zh-Hant -> en -> zh-Hant) 與英文版面零水平溢位檢查
    await cdp.eval('document.getElementById("lang-toggle").click()');
    await new Promise(r => setTimeout(r, 80));
    assert.equal(await cdp.eval('document.documentElement.lang'), 'en');
    assert.match(await cdp.eval('document.getElementById("credits-title")?.textContent || ""'), /Credits & Transcript/u);
    assert.match(await cdp.eval('document.getElementById("credit-sim-alerts")?.textContent || ""'), /Under 9 cr minimum/u);
    assert.equal(await cdp.eval('document.documentElement.scrollWidth <= document.documentElement.clientWidth'), true);

    await cdp.eval('location.hash = "#student"');
    await new Promise(r => setTimeout(r, 80));
    const bundleHitsBeforeKeystroke = coursesBundleHits;
    await cdp.eval(`(() => {
        ${FILL}
        fill('#course-query', 'Stability Course 1');
    })()`);
    assert.equal(coursesBundleHits, bundleHitsBeforeKeystroke);
    assert.equal(await cdp.eval('document.getElementById("initial-state").hidden'), true);
    assert.equal(await cdp.eval('document.documentElement.scrollWidth <= document.documentElement.clientWidth'), true);
    await cdp.eval('document.getElementById("clear-all-search").click()');

    await cdp.eval('document.getElementById("lang-toggle").click()');
    await new Promise(r => setTimeout(r, 80));
    assert.equal(await cdp.eval('document.documentElement.lang'), 'zh-Hant');

    // 登出改以管理員帳號登入：不可進入收藏／預排課表，課程查詢與詳情視窗皆無收藏／預排／無衝堂控制
    await cdp.eval('document.getElementById("logout-button").click()');
    for (let i = 0; i < 20; i++) {
        await new Promise(r => setTimeout(r, 50));
        if (await cdp.eval('!document.getElementById("login-page").hidden && Boolean(document.querySelector("#inline-login-form [name=captchaId]")?.value)')) break;
    }
    await cdp.eval(`(() => {
        ${FILL}
        fill('#inline-login-form [name="identifier"]', 'adm_classpro');
        fill('#inline-login-form [name="password"]', 'AdminPass123');
        fill('#inline-login-form [name="captchaCode"]', 'A7K9');
        document.getElementById('inline-login-form').requestSubmit();
    })()`);
    for (let i = 0; i < 30; i++) {
        await new Promise(r => setTimeout(r, 50));
        if (await cdp.eval('!document.getElementById("admin-page").hidden && document.querySelectorAll("#catalog-rows tr").length > 0')) break;
    }
    assert.equal(await cdp.eval('document.getElementById("student-nav").hidden'), true);
    assert.equal(await cdp.eval('document.getElementById("admin-nav").hidden'), false);
    assert.equal(await cdp.eval('Boolean(document.getElementById("admin-student-search-dept"))'), true);
    assert.equal(await cdp.eval('Boolean(document.getElementById("admin-student-search-year"))'), true);
    assert.equal(await cdp.eval('Boolean(document.getElementById("admin-student-search-active"))'), true);
    assert.equal(adminCompactHits, 1);

    // 管理員課程搜尋即時本地過濾：無「載入中…」閃爍且不重打後端
    await cdp.eval(`(() => {
        const q = document.querySelector('#catalog-filters [name="q"]');
        q.value = 'Stability Course 24';
        q.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    assert.equal(adminCompactHits, 1);
    assert.equal(await cdp.eval('document.querySelectorAll("#catalog-rows tr").length'), 1);
    await cdp.eval(`(() => {
        const q = document.querySelector('#catalog-filters [name="q"]');
        q.value = '';
        q.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);

    // 管理員介面切換英文：所有分頁、表格、按鈕、標籤與模板時段正確切換且版面不溢位
    await cdp.eval('document.getElementById("lang-toggle").click()');
    await new Promise(r => setTimeout(r, 80));
    assert.equal(await cdp.eval('document.documentElement.lang'), 'en');
    assert.equal(await cdp.eval('document.documentElement.scrollWidth <= document.documentElement.clientWidth'), true);
    const adminCoursesEn = await cdp.eval(`({
        firstTitle: document.querySelector('#catalog-rows tr td strong')?.textContent || '',
        pager: document.getElementById('catalog-count')?.textContent || '',
        firstRowHtml: document.querySelector('#catalog-rows tr')?.textContent || '',
    })`);
    assert.match(adminCoursesEn.firstTitle, /^Stability Course/u);
    assert.doesNotMatch(adminCoursesEn.pager, /[\u4e00-\u9fff]/u);
    assert.match(adminCoursesEn.firstRowHtml, /Active/u);
    assert.match(adminCoursesEn.firstRowHtml, /Edit/u);
    assert.match(adminCoursesEn.firstRowHtml, /Archive/u);

    // 管理員「新增課程 -> 新增時段」之 <template> 節點亦正確切換為英文
    await cdp.eval('document.getElementById("catalog-new").click()');
    await cdp.eval('document.getElementById("catalog-add-slot").click()');
    const slotEnText = await cdp.eval('document.getElementById("catalog-editor-slots")?.textContent || ""');
    assert.doesNotMatch(slotEnText, /[\u4e00-\u9fff]/u);
    assert.match(slotEnText, /Mon/u);
    await cdp.eval('document.querySelector("#catalog-editor [data-close-dialog]").click()');

    // 管理員學生與修課紀錄分頁（英文切換＋即時本地搜尋）
    const usersHitsBeforeStu = adminUsersHits;
    await cdp.eval('document.querySelector("[data-admin-tab=students]").click()');
    await new Promise(r => setTimeout(r, 80));
    await cdp.eval(`(() => {
        const q = document.getElementById('admin-student-search-q');
        q.value = '100000002';
        q.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    assert.equal(adminUsersHits, usersHitsBeforeStu);
    const adminStuEn = await cdp.eval('document.getElementById("admin-student-rows")?.textContent || ""');
    assert.match(adminStuEn, /Active/u);
    assert.match(adminStuEn, /Manage/u);
    assert.doesNotMatch(await cdp.eval('document.getElementById("admin-student-count")?.textContent || ""'), /[\u4e00-\u9fff]/u);

    // 管理員畢業門檻分頁英文切換
    await cdp.eval('document.querySelector("[data-admin-tab=requirements]").click()');
    await new Promise(r => setTimeout(r, 80));
    const adminReqEn = await cdp.eval('document.getElementById("admin-req-rows")?.textContent || ""');
    assert.match(adminReqEn, /Edit/u);
    assert.doesNotMatch(adminReqEn, /學年度/u);

    // 管理員帳號與稽核分頁英文切換
    await cdp.eval('document.querySelector("[data-admin-tab=users]").click()');
    await new Promise(r => setTimeout(r, 80));
    const adminUserRolesEn = await cdp.eval('[...document.querySelectorAll("#admin-all-users-rows td:nth-child(3)")].map(td => td.textContent.trim())');
    const adminUserStatusesEn = await cdp.eval('[...document.querySelectorAll("#admin-all-users-rows td:nth-child(4)")].map(td => td.textContent.trim())');
    const adminAuditOutcomesEn = await cdp.eval('[...document.querySelectorAll("#admin-audit-rows td:nth-child(4)")].map(td => td.textContent.trim())');
    assert.deepEqual(adminUserRolesEn, ['Student', 'Admin']);
    assert.deepEqual(adminUserStatusesEn, ['Active', 'Active']);
    assert.deepEqual(adminAuditOutcomesEn, ['Success']);

    await cdp.eval('document.getElementById("lang-toggle").click()');
    await new Promise(r => setTimeout(r, 80));
    assert.equal(await cdp.eval('document.documentElement.lang'), 'zh-Hant');

    await cdp.eval('location.hash = "#favorites"');
    await new Promise(r => setTimeout(r, 80));
    assert.equal(await cdp.eval('!document.getElementById("admin-page").hidden && document.getElementById("favorites-page").hidden'), true);

    await cdp.eval('location.hash = "#schedule"');
    await new Promise(r => setTimeout(r, 80));
    assert.equal(await cdp.eval('!document.getElementById("admin-page").hidden && document.getElementById("schedule-page").hidden'), true);
    assert.equal(adminStudentEndpointHits, 0);

    await cdp.eval('location.hash = "#student"');
    for (let i = 0; i < 20; i++) {
        await new Promise(r => setTimeout(r, 50));
        if (await cdp.eval('document.querySelectorAll(".course-table tbody tr").length > 0')) break;
    }
    const adminSearchState = await cdp.eval(`(() => ({
        noConflictHidden: Boolean(document.getElementById('filter-no-conflict')?.closest('.inline-check')?.hidden),
        hasPlanSelect: Boolean(document.getElementById('result-plan-select')),
        favBtnCount: document.querySelectorAll('[data-course-favorite]').length,
        addBtnCount: document.querySelectorAll('[data-course-add]').length,
        headers: [...document.querySelectorAll('.course-table thead th')].map(th => th.textContent.trim()),
    }))()`);
    assert.equal(adminSearchState.noConflictHidden, true);
    assert.equal(adminSearchState.hasPlanSelect, false);
    assert.equal(adminSearchState.favBtnCount, 0);
    assert.equal(adminSearchState.addBtnCount, 0);
    assert.equal(adminSearchState.headers.includes('操作'), false);

    await cdp.eval('document.querySelector(".course-table [data-course-detail]").click()');
    const adminDetailState = await cdp.eval(`(() => ({
        open: Boolean(document.getElementById('detail-dialog')?.open),
        actionsHidden: Boolean(document.getElementById('detail-actions')?.hidden),
        actionsCount: document.getElementById('detail-actions')?.children.length ?? -1,
    }))()`);
    assert.equal(adminDetailState.open, true);
    assert.equal(adminDetailState.actionsHidden, true);
    assert.equal(adminDetailState.actionsCount, 0);

    const exceptions = cdp.events.filter(e => e.method === 'Runtime.exceptionThrown');
    assert.equal(exceptions.length, 0, `Unexpected browser exceptions: ${JSON.stringify(exceptions)}`);
});
