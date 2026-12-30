import { mapTypeCodeToClassification, normalizeText } from './course-schema.mjs';

/** 畢業學分的試算與彙總（純函式，不依賴 DOM）。 */

const round2 = value => Math.round(value * 100) / 100;

function calcPercent(earned, required) {
    if (!required || required <= 0) return 100;
    return Math.min(100, Math.round((earned / required) * 1000) / 10);
}

export function passedCourseKeys(records = []) {
    const codes = new Set();
    const names = new Set();
    for (const record of records) {
        if (record.status !== 'passed') continue;
        codes.add(normalizeText(record.course_code));
        names.add(normalizeText(record.course_name));
    }
    return { codes, names };
}

export function simulateProgressWithPlan(progressData, plannedCourses = []) {
    const base = progressData.summary;
    const { codes, names } = passedCourseKeys(progressData.records);
    const counted = new Set([...codes, ...names]);

    let addedMandatory = 0;
    let addedElective = 0;
    let addedCoursesCount = 0;
    for (const course of plannedCourses) {
        if (course.is_closed || course.is_archived) continue;
        const codeKey = normalizeText(course.course_code);
        const nameKey = normalizeText(course.course_name);
        if (counted.has(codeKey) || counted.has(nameKey)) continue;
        counted.add(codeKey);
        counted.add(nameKey);

        const credits = Number(course.credits ?? 0);
        if (!Number.isFinite(credits) || credits <= 0) continue;
        const { courseType } = mapTypeCodeToClassification(course.course_type_code);
        if (courseType === 'required') addedMandatory += credits;
        else addedElective += credits;
        addedCoursesCount += 1;
    }

    const earnedMandatory = round2(base.earned_mandatory + addedMandatory);
    const earnedElective = round2(base.earned_elective + addedElective);
    const earnedTotal = round2(base.earned_total + addedMandatory + addedElective);
    const hasGoal = progressData.hasRequirement;
    const remaining = (required, earned) => (hasGoal ? round2(Math.max(0, required - earned)) : null);
    const percent = (earned, required) => (hasGoal ? calcPercent(earned, required) : null);

    return {
        addedTotal: round2(addedMandatory + addedElective),
        addedCoursesCount,
        summary: {
            ...base,
            earned_total: earnedTotal,
            earned_mandatory: earnedMandatory,
            earned_elective: earnedElective,
            remaining_total: remaining(base.required_total, earnedTotal),
            remaining_mandatory: remaining(base.required_mandatory, earnedMandatory),
            remaining_elective: remaining(base.required_elective, earnedElective),
            progress_percent: percent(earnedTotal, base.required_total),
            mandatory_percent: percent(earnedMandatory, base.required_mandatory),
            elective_percent: percent(earnedElective, base.required_elective),
        },
    };
}

export function summarizeBySemester(records = []) {
    const groups = new Map();
    for (const record of records) {
        const entry = groups.get(record.semester)
            ?? { semester: record.semester, credits: 0, weightedSum: 0, weightCredits: 0 };
        if (record.counting_status === 'counted') {
            entry.credits += record.numeric_credits;
            const score = Number(record.grade);
            if (record.numeric_credits > 0 && Number.isFinite(score)) {
                entry.weightedSum += score * record.numeric_credits;
                entry.weightCredits += record.numeric_credits;
            }
        }
        groups.set(record.semester, entry);
    }
    return [...groups.values()].sort((a, b) => a.semester.localeCompare(b.semester));
}

/** 學分組成長條圖中必修、選修所占百分比。 */
export function creditBarShares(summary, hasRequirement) {
    const goal = hasRequirement && summary.required_total > 0
        ? summary.required_total
        : Math.max(summary.earned_total, 1);
    const mandatory = Math.min(100, (summary.earned_mandatory / goal) * 100);
    const elective = Math.min(100 - mandatory, (summary.earned_elective / goal) * 100);
    return { mandatory, elective };
}
