import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { renderCaptchaSvgDataUrl } from '../../backend/supabase/functions/auth-login/index.ts';
import { createTimetableIcs } from '../../frontend/js/core/ics-export.mjs';
import { applyStaticI18n, courseTypeLabel, getLang, setLang, t } from '../../frontend/js/core/i18n.mjs';
import { evaluateSemesterCreditLimit, resolveCourseBlockStyle } from '../../frontend/js/core/schedule-logic.mjs';
import { parseTimetableShare, serializeTimetableShare } from '../../frontend/js/core/timetable-share.mjs';
import { createCatalogXls } from '../../frontend/js/core/xls-export.mjs';

const require = createRequire(import.meta.url);
const spreadsheet = require('../../frontend/assets/vendor/spreadsheet-file-reader.min.js');

test('evaluateSemesterCreditLimit 正確判定低於 9 學分、正常範圍、超過 25 學分與排除關課', () => {
    assert.equal(evaluateSemesterCreditLimit([]).status, 'ok');
    assert.equal(evaluateSemesterCreditLimit([{ credits: 3, is_closed: false }]).status, 'under');
    assert.equal(evaluateSemesterCreditLimit([{ credits: 8, is_closed: false }]).status, 'under');
    assert.equal(evaluateSemesterCreditLimit([{ credits: 9, is_closed: false }]).status, 'ok');
    assert.equal(evaluateSemesterCreditLimit([{ credits: 25, is_closed: false }]).status, 'ok');
    assert.equal(evaluateSemesterCreditLimit([{ credits: 26, is_closed: false }]).status, 'over');
    assert.equal(evaluateSemesterCreditLimit([
        { credits: 22, is_closed: false },
        { credits: 4, is_closed: true },
    ]).status, 'ok');
});

test('resolveCourseBlockStyle 預設沿用原課別色票，自訂色塊套用指定色系且衝堂優先警示', () => {
    assert.equal(resolveCourseBlockStyle({ course_type_code: '3', color_key: 'default' }).bg, '#edf4fb');
    assert.equal(resolveCourseBlockStyle({ course_type_code: '1', color_key: 'default' }).bg, '#f4f0f9');
    assert.equal(resolveCourseBlockStyle({ course_type_code: '7', color_key: 'default' }).bg, '#fff7e9');
    assert.equal(resolveCourseBlockStyle({ course_type_code: '3', color_key: 'teal' }).bg, '#ccfbf1');
    assert.equal(resolveCourseBlockStyle({ course_type_code: '3', color_key: 'teal' }, true).bg, '#fff0ec');
});

test('serializeTimetableShare 與 parseTimetableShare 完整保留色塊與筆記並防禦異常輸入', () => {
    const json = serializeTimetableShare({
        name: '115-2 主修課表',
        semester: '1152',
        courses: [
            { full_code: '221401200011A0', course_code: '1200', course_name: '資料庫系統', color_key: 'sky', note: '記得帶筆電' },
            { full_code: '221401201011A0', course_code: '1201', course_name: '作業系統', color_key: 'default', note: '' },
        ],
    });
    const parsed = parseTimetableShare(json);
    assert.equal(parsed.name, '115-2 主修課表');
    assert.equal(parsed.semester, '1152');
    assert.equal(parsed.items.length, 2);
    assert.equal(parsed.items[0].color_key, 'sky');
    assert.equal(parsed.items[0].note, '記得帶筆電');

    assert.throws(() => parseTimetableShare('not-json'), /格式不正確/u);
    assert.throws(() => parseTimetableShare(JSON.stringify({ format: 'wrong', semester: '1152', courses: [] })), /不支援/u);
    assert.throws(() => parseTimetableShare(JSON.stringify({ semester: 'bad', courses: [{ full_code: 'A' }] })), /學期/u);
});

test('ICS 與 XLS 匯出支援課表個人筆記（XLS 保留 32 欄並新增課表筆記分頁）', () => {
    const icsText = new TextDecoder().decode(createTimetableIcs({
        name: '測試課表',
        semester: '1152',
        courses: [{
            course_code: '1200',
            course_name: '資料庫系統',
            course_type: '專業必修(系所)',
            note: '分組報告截止 5/1',
            meetings: [{ weekday: 2, periods: [3, 4], weeks: [1, 2], weeks_text: '第1~2週', classroom: 'F601' }],
        }],
    }));
    assert.match(icsText, /分組報告截止 5\/1/u);

    const xlsBytes = createCatalogXls({
        courses: [{
            semester: '1152',
            full_code: '221401200011A0',
            course_code: '1200',
            course_name: '資料庫系統',
            department_code: '22140',
            department_name: '資管系',
            credits: 3,
            hours: 3,
            course_type_code: '3',
            course_type: '專業必修(系所)',
            meetings: [{ weekday: 2, periods: [3, 4], periods_text: '3,4', weeks_text: '全18週', classroom: 'F601' }],
        }],
        spreadsheet,
        planNotes: [{ course_code: '1200', course_name: '資料庫系統', color_key: 'teal', note: '=要點名' }],
    });
    const wb = spreadsheet.read(xlsBytes, { type: 'array' });
    assert.deepEqual(wb.SheetNames, ['課程查詢', '課表筆記']);
    const noteRows = spreadsheet.utils.sheet_to_json(wb.Sheets['課表筆記'], { header: 1 });
    assert.equal(noteRows[1][2], 'teal');
    assert.equal(noteRows[1][3], "'=要點名");
});

test('renderCaptchaSvgDataUrl 產生安全 SVG Data URI 且 i18n 切換正常', () => {
    const uri = renderCaptchaSvgDataUrl('A7K9');
    assert.match(uri, /^data:image\/svg\+xml;base64,/u);
    const svg = Buffer.from(uri.split(',')[1], 'base64').toString('utf8');
    assert.match(svg, /<svg/u);
    assert.doesNotMatch(svg, /<script/iu);

    const prev = getLang();
    setLang('en');
    assert.equal(getLang(), 'en');
    assert.equal(t('login.submit'), 'Sign In');
    assert.equal(courseTypeLabel({ course_type_code: '3', course_type: '專業必修(系所)' }), 'Major Req');

    // 驗證 <template> 內含 data-i18n 元素亦能正確套用多語系翻譯
    const fakeTplNode = { textContent: '時段', dataset: { i18n: 'admin.slotLegend' } };
    const fakeTpl = {
        content: {
            querySelectorAll: sel => (sel === '[data-i18n]' ? [fakeTplNode] : []),
        },
    };
    const fakeRoot = {
        querySelectorAll: sel => (sel === 'template' ? [fakeTpl] : []),
    };
    applyStaticI18n(fakeRoot);
    assert.equal(fakeTplNode.textContent, 'Slot');

    setLang('zh-Hant');
    assert.equal(t('login.submit'), '登入');
    setLang(prev);
});
