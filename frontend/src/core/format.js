import { isEn } from '../i18n/index.js';

const NUMBER_FORMAT = new Intl.NumberFormat('zh-TW', { maximumFractionDigits: 2 });

export const DAYS = ['', '一', '二', '三', '四', '五', '六', '日'];
export const DAYS_EN = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export const formatNumber = value => NUMBER_FORMAT.format(Number(value ?? 0));

export function dayLabel(weekday) {
    const day = Number(weekday ?? 0);
    if (isEn()) return DAYS_EN[day] ?? '';
    return DAYS[day] ? `週${DAYS[day]}` : '';
}

export function periodLabel(period) {
    const value = Number(period ?? 0);
    return isEn() ? `P${value}` : `第${value}節`;
}

/** 學期代碼（例如 1152）轉為顯示文字。 */
export function termLabel(value) {
    const term = String(value ?? '');
    if (term.length < 4) return term;
    const year = term.slice(0, 3);
    const isFirst = term.endsWith('1');
    if (isEn()) return `${year}-${isFirst ? '1' : '2'}`;
    return `${year}年${isFirst ? '上' : '下'}學期`;
}

export function meetingText({ weekday, day, periods, weeks_text, weeksText, classroom, room }) {
    const weekdayValue = weekday ?? day;
    const weeks = weeks_text ?? weeksText ?? '';
    const place = classroom ?? room ?? '';
    if (isEn()) {
        const enWeeks = weeks === '全18週' ? '18w' : (weeks === '未公告週次' ? '' : weeks);
        return `${dayLabel(weekdayValue)} P${(periods ?? []).join(',')}${enWeeks ? ` (${enWeeks})` : ''}${place ? ` · ${place}` : ''}`;
    }
    return `週${DAYS[weekdayValue] ?? ''} 第${(periods ?? []).join('、')}節${weeks ? `（${weeks}）` : ''}${place ? ` · ${place}` : ''}`;
}
