<script setup>
import { computed } from 'vue';
import { dayLabel, periodLabel } from '../../core/format.js';
import { isEn, t } from '../../i18n/index.js';
import { isPlannableSemester } from '../../stores/planner.js';

const props = defineProps({ plan: { type: Object, required: true } });

const conflictLines = computed(() => {
    const separator = isEn() ? ', ' : '、';
    const colon = isEn() ? ': ' : '：';
    return (props.plan.conflicts ?? []).map(conflict => {
        let weeks = '';
        if (conflict.weeks) weeks = isEn() ? ` (W${conflict.weeks.join(',')})` : `（${conflict.weeks.join('、')}）`;
        const periods = conflict.periods.map(periodLabel).join(separator);
        return `${conflict.firstName}${separator}${conflict.secondName}${colon}${dayLabel(conflict.weekday)} ${periods}${weeks}`;
    });
});

const hasClosedCourse = computed(() => props.plan.courses.some(course => course.is_closed));
const archivedCount = computed(() => props.plan.unavailable_course_ids?.length ?? 0);
</script>

<template>
    <div id="conflict-region" aria-live="polite">
        <p v-if="!isPlannableSemester(plan.semester)" class="notice pending">{{ t('schedule.pastNotice') }}</p>
        <div v-if="conflictLines.length" class="conflict-list" role="alert">
            <h3>{{ t('schedule.conflictHeading') }}</h3>
            <ul><li v-for="line in conflictLines" :key="line">{{ line }}</li></ul>
        </div>
        <p v-if="hasClosedCourse" class="notice danger">{{ t('schedule.closedNotice') }}</p>
        <p v-if="archivedCount" class="notice">{{ t('schedule.archivedNotice', { count: archivedCount }) }}</p>
    </div>
</template>
