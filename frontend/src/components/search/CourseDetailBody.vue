<script setup>
import { computed } from 'vue';
import { formatNumber, termLabel } from '../../core/format.js';
import { courseTypeLabel, isEn, t } from '../../i18n/index.js';
import CourseTimes from './CourseTimes.vue';
import FactList from './FactList.vue';

const props = defineProps({ course: { type: Object, required: true } });

const enrollment = computed(() => {
    const { enrollment_total: total, enrollment_male: male = 0, enrollment_female: female = 0 } = props.course;
    if (!(Number(total ?? 0) > 0)) return '0';
    return isEn() ? `${total} (M ${male} / F ${female})` : `${total} 人（男 ${male}／女 ${female}）`;
});

const facts = computed(() => {
    const { course } = props;
    return [
        [t('detail.semester'), termLabel(course.semester)],
        [t('detail.serial'), course.source_serial || '—'],
        [t('detail.fullCode'), course.full_code],
        [t('detail.coreCode'), `${course.course_code}${course.section ? ` (${course.section})` : ''}`],
        [t('detail.creditsHours'), `${formatNumber(course.credits)} / ${formatNumber(course.hours)}`],
        [t('detail.type'), `${courseTypeLabel(course)} (${course.course_type_code})`],
        [t('detail.deptGroup'), `${course.department_code} ${course.department_name}／${course.class_group}`],
        [t('detail.grade'), `${course.grade}`],
        [t('detail.mainTeacher'), course.main_teacher || '—'],
        [t('detail.teachers'), course.teachers || course.main_teacher || '—'],
        [t('detail.enrollment'), enrollment.value],
        [t('detail.status'), t(course.is_closed ? 'search.closed' : 'search.open')],
    ];
});

const legacyCodes = computed(() => {
    const { course } = props;
    return [
        [t('detail.oldMainTeacher'), course.old_main_teacher_code || '—'],
        [t('detail.oldTeachers'), course.old_teacher_codes || '—'],
        [t('detail.oldSubject'), course.old_subject_code || '—'],
        [t('detail.oldScheduleCode'), course.old_schedule_code || '—'],
        [t('detail.oldScheduleName'), course.old_schedule_name || '—'],
    ];
});
</script>

<template>
    <h2 id="detail-title" class="detail-title">{{ course.course_name }}</h2>
    <p class="english-title">{{ course.english_name || '' }}</p>
    <FactList :facts="facts" />
    <h3>{{ t('detail.meetings') }}</h3>
    <p class="course-meeting"><CourseTimes :meetings="course.meetings" /></p>
    <h3>{{ t('detail.remarks') }}</h3>
    <p class="detail-summary">{{ course.remarks || t('detail.noRemarks') }}</p>
    <p v-if="course.chinese_summary === undefined" class="muted">{{ t('detail.loadingSummary') }}</p>
    <template v-else>
        <h3>{{ t('detail.zhSummary') }}</h3>
        <p class="detail-summary">{{ course.chinese_summary || t('detail.noZhSummary') }}</p>
        <h3>{{ t('detail.enSummary') }}</h3>
        <p class="detail-summary">{{ course.english_summary || t('detail.noEnSummary') }}</p>
        <details class="detail-old-codes">
            <summary>{{ t('detail.oldCodes') }}</summary>
            <FactList :facts="legacyCodes" />
        </details>
    </template>
</template>
