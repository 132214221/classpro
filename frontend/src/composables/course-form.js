import { parseOptionalInt, toMeetingPayload } from '../core/admin-rules.js';
import { t } from '../i18n/index.js';

const DEFAULT_SEMESTER = '1151';

/** 表單欄位名稱 → API 欄位名稱（單純去除前後空白的文字欄位）。 */
const TEXT_FIELDS = {
    section: 'section',
    name: 'course_name',
    englishName: 'english_name',
    typeCode: 'course_type_code',
    type: 'course_type',
    grade: 'grade',
    classGroup: 'class_group',
    sourceSerial: 'source_serial',
    mainTeacher: 'main_teacher',
    teachers: 'teachers',
    remarks: 'remarks',
    chineseSummary: 'chinese_summary',
    englishSummary: 'english_summary',
    oldMainTeacherCode: 'old_main_teacher_code',
    oldSubjectCode: 'old_subject_code',
    oldScheduleCode: 'old_schedule_code',
    oldScheduleName: 'old_schedule_name',
    oldTeacherCodes: 'old_teacher_codes',
};

let slotId = 0;

export function createSlot(meeting = null) {
    slotId += 1;
    return {
        id: slotId,
        day: meeting ? String(meeting.weekday ?? '') : '',
        periods: (meeting?.periods ?? []).join(','),
        weeks: meeting?.weeks ? meeting.weeks.join(',') : '',
        room: meeting?.classroom ?? '',
    };
}

export function courseToForm(course, defaultSemester) {
    const text = Object.fromEntries(Object.entries(TEXT_FIELDS).map(([field, key]) => [field, course?.[key] ?? '']));
    return {
        ...text,
        semester: course?.semester ?? defaultSemester ?? DEFAULT_SEMESTER,
        fullCode: course?.full_code ?? '',
        code: course?.course_code ?? '',
        departmentCode: course?.departments?.department_code ?? '',
        credits: course?.credits ?? 2,
        hours: course?.hours ?? 2,
        enrollmentTotal: course?.enrollment_total ?? 0,
        enrollmentMale: course?.enrollment_male ?? 0,
        enrollmentFemale: course?.enrollment_female ?? 0,
        closed: Boolean(course?.is_closed),
        slots: (course?.course_meetings ?? []).map(createSlot),
    };
}

export function formToPayload(form, departments) {
    const departmentCode = form.departmentCode.trim().toUpperCase();
    const departmentId = departments.find(department => department.department_code === departmentCode)?.id;
    if (!departmentId) throw new Error(t('admin.errDeptNotFound'));
    const text = Object.fromEntries(Object.entries(TEXT_FIELDS).map(([field, key]) => [key, String(form[field]).trim()]));
    return {
        ...text,
        course_code: form.code.trim().toUpperCase(),
        department_id: departmentId,
        credits: Number(form.credits),
        hours: Number(form.hours),
        is_closed: form.closed,
        enrollment_total: parseOptionalInt(form.enrollmentTotal, t('admin.fieldTotalEnroll')),
        enrollment_male: parseOptionalInt(form.enrollmentMale, t('admin.fieldMale')),
        enrollment_female: parseOptionalInt(form.enrollmentFemale, t('admin.fieldFemale')),
        meetings: form.slots.map(toMeetingPayload),
    };
}
