import { DAYS_PER_WEEK, PERIODS_PER_DAY } from './course-schema.mjs';
import { dayLabel, formatNumber, periodLabel, termLabel } from './format.js';
import { isEn, t } from '../i18n/index.js';
import { resolveCourseBlockStyle, summarizePlanCourses, weekTimetable } from './schedule-logic.mjs';

const FONT_FAMILY = 'Arial, "Microsoft JhengHei", "PingFang TC", sans-serif';
const LOGICAL_WIDTH = 1320;
const PADDING = 28;
const HEADER_HEIGHT = 68;
const COL_HEAD_HEIGHT = 38;
const PERIOD_COL_WIDTH = 82;
const MIN_PERIOD_ROWS = 10;

function wrapLines(ctx, text, maxWidth, maxLines = 10) {
    const clean = String(text ?? '').trim();
    if (!clean) return [];
    const lines = [];
    let line = '';
    for (const ch of clean) {
        const test = line + ch;
        if (ctx.measureText(test).width > maxWidth && line) {
            lines.push(line);
            line = ch;
            if (lines.length >= maxLines) {
                lines[lines.length - 1] = `${lines[lines.length - 1].slice(0, -1)}…`;
                return lines;
            }
        } else {
            line = test;
        }
    }
    if (line) lines.push(line);
    return lines;
}

function conflictSetFor(detail) {
    const set = new Set();
    for (const c of detail.conflicts ?? []) {
        for (const p of c.periods ?? []) {
            set.add(`${c.firstId}:${c.weekday}:${p}`);
            set.add(`${c.secondId}:${c.weekday}:${p}`);
        }
    }
    return set;
}

function maxPeriodUsed(courses) {
    let maxP = MIN_PERIOD_ROWS;
    for (const c of courses ?? []) {
        for (const m of c.meetings ?? []) {
            for (const p of m.periods ?? []) {
                if (p > maxP && p <= PERIODS_PER_DAY) maxP = p;
            }
        }
    }
    return maxP;
}

export function renderTimetableCanvas(detail, { week = 'all', canvas = null } = {}) {
    const courses = detail?.courses ?? [];
    const targetCanvas = canvas ?? document.createElement('canvas');
    const measureCtx = targetCanvas.getContext('2d');
    if (!measureCtx) throw new Error('無法建立課表畫布。');

    const periodCount = maxPeriodUsed(courses);
    const grid = weekTimetable(courses, week).slice(0, periodCount);
    const gridWidth = LOGICAL_WIDTH - PADDING * 2;
    const dayColWidth = (gridWidth - PERIOD_COL_WIDTH) / DAYS_PER_WEEK;

    const noteIndexByCourseId = new Map();
    const notedCourses = [];
    for (const c of courses) {
        const cleanNote = String(c.note ?? '').trim();
        if (cleanNote && !noteIndexByCourseId.has(c.id)) {
            const idx = notedCourses.length + 1;
            noteIndexByCourseId.set(c.id, idx);
            notedCourses.push({ idx, course: c, note: cleanNote });
        }
    }

    const rowHeights = grid.map(row => {
        const maxEvents = Math.max(1, ...row.days.map(d => d.length));
        return Math.max(66, maxEvents * 64 + 10);
    });
    const gridBodyHeight = rowHeights.reduce((a, b) => a + b, 0);

    measureCtx.font = `15px ${FONT_FAMILY}`;
    const noteTextMaxWidth = gridWidth - 320;
    const noteRowHeights = notedCourses.map(entry => {
        const wrapped = wrapLines(measureCtx, entry.note, noteTextMaxWidth, 4);
        return { ...entry, wrapped, height: Math.max(30, wrapped.length * 22 + 12) };
    });
    const notesBoxHeight = noteRowHeights.length
        ? 46 + noteRowHeights.reduce((a, b) => a + b.height, 0) + 14
        : 0;

    const logicalHeight = PADDING * 2 + HEADER_HEIGHT + COL_HEAD_HEIGHT + gridBodyHeight + (notesBoxHeight ? notesBoxHeight + 18 : 0);
    const dpr = 2;
    targetCanvas.width = LOGICAL_WIDTH * dpr;
    targetCanvas.height = logicalHeight * dpr;

    const ctx = targetCanvas.getContext('2d');
    ctx.scale(dpr, dpr);

    // Background
    ctx.fillStyle = '#fcfdfd';
    ctx.fillRect(0, 0, LOGICAL_WIDTH, logicalHeight);

    // Header band
    const headerX = PADDING;
    const headerY = PADDING;
    ctx.fillStyle = '#efefef';
    ctx.strokeStyle = '#c8cdd1';
    ctx.lineWidth = 1;
    ctx.fillRect(headerX, headerY, gridWidth, HEADER_HEIGHT - 12);
    ctx.strokeRect(headerX, headerY, gridWidth, HEADER_HEIGHT - 12);

    ctx.fillStyle = '#075985';
    ctx.font = `700 22px ${FONT_FAMILY}`;
    const titleText = `${detail.name} · ${termLabel(detail.semester)}${week === 'all' ? '' : ` · ${t('schedule.weekNum', { n: week })}`}`;
    ctx.fillText(titleText, headerX + 16, headerY + 35);

    const summary = summarizePlanCourses(courses);
    const creditsText = isEn()
        ? `${courses.length} courses · ${formatNumber(detail.total_credits ?? summary.credits)} cr`
        : `${courses.length} 門 · ${formatNumber(detail.total_credits ?? summary.credits)} 學分`;
    ctx.font = `600 17px ${FONT_FAMILY}`;
    ctx.fillStyle = '#424a50';
    const statWidth = ctx.measureText(creditsText).width;
    ctx.fillText(creditsText, headerX + gridWidth - statWidth - 16, headerY + 34);

    // Table container
    const tableTop = headerY + HEADER_HEIGHT;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(headerX, tableTop, gridWidth, COL_HEAD_HEIGHT + gridBodyHeight);

    // Column headers
    ctx.fillStyle = '#efefef';
    ctx.fillRect(headerX, tableTop, gridWidth, COL_HEAD_HEIGHT);
    ctx.strokeStyle = '#c8cdd1';
    ctx.strokeRect(headerX, tableTop, gridWidth, COL_HEAD_HEIGHT + gridBodyHeight);

    ctx.fillStyle = '#5e6972';
    ctx.font = `700 15px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.fillText(t('schedule.periodCol'), headerX + PERIOD_COL_WIDTH / 2, tableTop + 24);
    for (let d = 1; d <= DAYS_PER_WEEK; d++) {
        const cx = headerX + PERIOD_COL_WIDTH + (d - 1) * dayColWidth;
        ctx.beginPath();
        ctx.moveTo(cx, tableTop);
        ctx.lineTo(cx, tableTop + COL_HEAD_HEIGHT + gridBodyHeight);
        ctx.stroke();
        ctx.fillText(dayLabel(d), cx + dayColWidth / 2, tableTop + 24);
    }

    const conflicts = conflictSetFor(detail);
    let y = tableTop + COL_HEAD_HEIGHT;
    for (let r = 0; r < grid.length; r++) {
        const { period, days } = grid[r];
        const rowH = rowHeights[r];

        ctx.strokeStyle = '#c8cdd1';
        ctx.beginPath();
        ctx.moveTo(headerX, y);
        ctx.lineTo(headerX + gridWidth, y);
        ctx.stroke();

        // Period cell
        ctx.fillStyle = '#f5f7f8';
        ctx.fillRect(headerX + 0.5, y + 0.5, PERIOD_COL_WIDTH - 1, rowH - 1);
        ctx.fillStyle = '#5e6972';
        ctx.font = `600 14px ${FONT_FAMILY}`;
        ctx.textAlign = 'center';
        ctx.fillText(periodLabel(period), headerX + PERIOD_COL_WIDTH / 2, y + rowH / 2 + 5);

        ctx.textAlign = 'left';
        for (let dIdx = 0; dIdx < days.length; dIdx++) {
            const events = days[dIdx];
            const cellX = headerX + PERIOD_COL_WIDTH + dIdx * dayColWidth;
            let ey = y + 5;
            for (const { course, meeting } of events) {
                const overlap = conflicts.has(`${course.id}:${meeting.weekday}:${period}`);
                const palette = resolveCourseBlockStyle(course, overlap);
                const boxW = dayColWidth - 10;
                const boxH = Math.min(58, (rowH - 10) / events.length);

                ctx.fillStyle = palette.bg;
                ctx.strokeStyle = palette.border;
                ctx.fillRect(cellX + 5, ey, boxW, boxH);
                ctx.strokeRect(cellX + 5, ey, boxW, boxH);

                const noteNum = noteIndexByCourseId.get(course.id);
                const badgeReserve = noteNum ? 28 : 8;
                ctx.fillStyle = palette.text;
                ctx.font = `700 13px ${FONT_FAMILY}`;
                const titleStr = isEn() && course.english_name ? course.english_name : course.course_name;
                const titleLines = wrapLines(ctx, titleStr, boxW - 12 - badgeReserve, 2);
                titleLines.forEach((line, idx) => {
                    ctx.fillText(line, cellX + 10, ey + 16 + idx * 15);
                });

                ctx.font = `400 12px ${FONT_FAMILY}`;
                const subText = `${course.course_code} · ${meeting.classroom || t('schedule.roomUnset')}`;
                const subLines = wrapLines(ctx, subText, boxW - 16, 1);
                ctx.fillText(subLines[0] ?? '', cellX + 10, ey + boxH - 8);

                if (noteNum) {
                    const tag = `[${noteNum}]`;
                    ctx.font = `700 11px ${FONT_FAMILY}`;
                    const tw = ctx.measureText(tag).width;
                    ctx.fillStyle = palette.dot;
                    ctx.fillRect(cellX + boxW - tw - 6, ey + 4, tw + 8, 16);
                    ctx.fillStyle = '#ffffff';
                    ctx.fillText(tag, cellX + boxW - tw - 2, ey + 15);
                }

                ey += boxH + 4;
            }
        }
        y += rowH;
    }

    // Bottom Notes Section
    if (noteRowHeights.length) {
        const notesTop = y + 18;
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#c8cdd1';
        ctx.fillRect(headerX, notesTop, gridWidth, notesBoxHeight);
        ctx.strokeRect(headerX, notesTop, gridWidth, notesBoxHeight);

        ctx.fillStyle = '#efefef';
        ctx.fillRect(headerX, notesTop, gridWidth, 38);
        ctx.strokeRect(headerX, notesTop, gridWidth, 38);

        ctx.fillStyle = '#075985';
        ctx.font = `700 16px ${FONT_FAMILY}`;
        ctx.textAlign = 'left';
        ctx.fillText(t('schedule.notesSectionTitle'), headerX + 14, notesTop + 25);

        let ny = notesTop + 48;
        for (const entry of noteRowHeights) {
            const palette = resolveCourseBlockStyle(entry.course, false);
            ctx.fillStyle = palette.dot;
            ctx.fillRect(headerX + 14, ny + 2, 14, 14);

            ctx.fillStyle = '#075985';
            ctx.font = `700 15px ${FONT_FAMILY}`;
            const courseLabel = `[${entry.idx}] ${isEn() && entry.course.english_name ? entry.course.english_name : entry.course.course_name} (${entry.course.course_code})`;
            const labelLines = wrapLines(ctx, courseLabel, 260, 1);
            ctx.fillText(labelLines[0] ?? '', headerX + 36, ny + 14);

            ctx.fillStyle = '#424a50';
            ctx.font = `400 15px ${FONT_FAMILY}`;
            entry.wrapped.forEach((line, i) => {
                ctx.fillText(line, headerX + 306, ny + 14 + i * 21);
            });
            ny += entry.height;
        }
    }

    return targetCanvas;
}

export async function exportTimetablePng(detail, options = {}) {
    const canvas = renderTimetableCanvas(detail, options);
    const blob = await new Promise((resolve, reject) => {
        canvas.toBlob(b => (b ? resolve(b) : reject(new Error('圖片產生失敗。'))), 'image/png');
    });
    return blob;
}
