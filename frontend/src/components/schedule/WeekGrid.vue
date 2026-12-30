<script setup>
import { computed } from 'vue';
import { dayLabel, periodLabel, termLabel } from '../../core/format.js';
import { weekTimetable } from '../../core/schedule-logic.mjs';
import { t } from '../../i18n/index.js';
import TimetableEvent from './TimetableEvent.vue';

const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7];

const props = defineProps({
    plan: { type: Object, required: true },
    week: { type: String, required: true },
});

const rows = computed(() => weekTimetable(props.plan.courses, props.week));
const caption = computed(() => {
    const weekText = props.week === 'all' ? t('schedule.allWeeks') : t('schedule.weekNum', { n: props.week });
    return `${props.plan.name} · ${termLabel(props.plan.semester)} · ${weekText}`;
});

function isConflicting(courseId, weekday, period) {
    return (props.plan.conflicts ?? []).some(conflict => [conflict.firstId, conflict.secondId].includes(courseId)
        && conflict.weekday === weekday
        && conflict.periods.includes(period)
        && (props.week === 'all' || !conflict.weeks || conflict.weeks.includes(Number(props.week))));
}
</script>

<template>
    <div id="week-grid" class="week-grid" tabindex="0" role="region" :aria-label="t('schedule.weeklyTitle')">
        <table class="week-table">
            <caption>{{ caption }}</caption>
            <thead>
                <tr>
                    <th class="period-column" scope="col">{{ t('schedule.periodCol') }}</th>
                    <th v-for="day in WEEKDAYS" :key="day" scope="col">{{ dayLabel(day) }}</th>
                </tr>
            </thead>
            <tbody>
                <tr v-for="row in rows" :key="row.period">
                    <th class="period" scope="row">{{ periodLabel(row.period) }}</th>
                    <td v-for="(events, index) in row.days" :key="index">
                        <TimetableEvent
                            v-for="entry in events" :key="entry.course.id" :course="entry.course" :meeting="entry.meeting"
                            :conflicting="isConflicting(entry.course.id, entry.meeting.weekday, row.period)"
                        />
                    </td>
                </tr>
            </tbody>
        </table>
    </div>
</template>
