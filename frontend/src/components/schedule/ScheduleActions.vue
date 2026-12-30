<script setup>
import { computed } from 'vue';
import { run } from '../../composables/notice.js';
import { exportPlanIcs, exportPlanImage, exportPlanXls, printPlan } from '../../composables/timetable-export.js';
import { WEEKS_PER_SEMESTER } from '../../core/course-schema.mjs';
import { t } from '../../i18n/index.js';
import SvgIcon from '../common/SvgIcon.vue';

const props = defineProps({ plan: { type: Object, required: true } });
defineEmits(['share']);
const view = defineModel('view', { type: String, required: true });
const week = defineModel('week', { type: String, required: true });

const VIEWS = [['week', 'schedule.viewWeek'], ['list', 'schedule.viewList']];
const noCourses = computed(() => props.plan.courses.length === 0);
</script>

<template>
    <div class="schedule-heading">
        <h2>{{ t('schedule.weeklyTitle') }}</h2>
        <div class="schedule-actions">
            <label class="week-select"><span>{{ t('schedule.week') }}</span>
                <select id="week-select" v-model="week">
                    <option value="all">{{ t('schedule.allWeeks') }}</option>
                    <option v-for="number in WEEKS_PER_SEMESTER" :key="number" :value="String(number)">{{ t('schedule.weekNum', { n: number }) }}</option>
                </select>
            </label>
            <div class="view-switch" :aria-label="t('schedule.viewModeAria')">
                <button v-for="[value, label] in VIEWS" :key="value" type="button" :data-view="value" :aria-pressed="view === value" @click="view = value">
                    {{ t(label) }}
                </button>
            </div>
            <button id="export-plan-image" class="button small" type="button" :disabled="noCourses" @click="run(() => exportPlanImage(plan, week))">
                <SvgIcon name="image" /><span>{{ t('schedule.exportImage') }}</span>
            </button>
            <button id="export-plan-share" class="button small" type="button" :disabled="noCourses" @click="$emit('share')">
                <SvgIcon name="share" /><span>{{ t('schedule.exportShare') }}</span>
            </button>
            <button id="export-plan" class="button small" type="button" :disabled="noCourses" @click="run(() => exportPlanXls(plan))">
                <SvgIcon name="download" /><span>{{ t('schedule.exportXls') }}</span>
            </button>
            <button id="export-plan-ics" class="button small" type="button" :disabled="noCourses" @click="run(() => exportPlanIcs(plan))">{{ t('schedule.exportIcs') }}</button>
            <button id="print-plan" class="button small" type="button" @click="printPlan">{{ t('schedule.print') }}</button>
        </div>
    </div>
</template>
