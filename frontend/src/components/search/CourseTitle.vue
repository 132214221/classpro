<script setup>
import { computed } from 'vue';
import { termLabel } from '../../core/format.js';
import { courseTitleForLang, t } from '../../i18n/index.js';
import { openCourseDetail } from '../../stores/course-detail.js';
import { isCoursePassed } from '../../stores/credits.js';
import { hasConflictWithPlan, isCourseInTargetPlan, isPlannableSemester } from '../../stores/planner.js';
import { isStudent } from '../../stores/session.js';

const props = defineProps({
    course: { type: Object, required: true },
    includeTerm: { type: Boolean, default: false },
});

const passed = computed(() => isStudent.value && isCoursePassed(props.course));
const conflicting = computed(() => isStudent.value
    && isPlannableSemester(props.course.semester)
    && !isCourseInTargetPlan(props.course.semester, props.course.id)
    && hasConflictWithPlan(props.course));

const meta = computed(() => {
    const { course } = props;
    const parts = [course.department_name, course.class_group, course.course_code];
    const teacher = course.teachers || course.main_teacher;
    if (teacher) parts.push(teacher);
    if (course.enrollment_total > 0) parts.push(t('search.people', { count: course.enrollment_total }));
    if (props.includeTerm) parts.push(termLabel(course.semester));
    return parts.join(' · ');
});
</script>

<template>
    <div class="course-title-row">
        <button class="course-name" type="button" :data-course-detail="course.id" @click="openCourseDetail(course)">
            {{ courseTitleForLang(course) }}
        </button>
        <span v-if="passed" class="inline-badge passed">{{ t('search.badgePassed') }}</span>
        <span v-if="conflicting" class="inline-badge conflict">{{ t('search.badgeConflict') }}</span>
    </div>
    <span class="course-meta">{{ meta }}</span>
</template>
