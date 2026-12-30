<script setup>
import { computed, ref, shallowRef } from 'vue';
import SvgIcon from '../components/common/SvgIcon.vue';
import CustomizeDialog from '../components/schedule/CustomizeDialog.vue';
import ImportPlanDialog from '../components/schedule/ImportPlanDialog.vue';
import PlanCourseList from '../components/schedule/PlanCourseList.vue';
import PlanSummary from '../components/schedule/PlanSummary.vue';
import PlanToolbar from '../components/schedule/PlanToolbar.vue';
import PlanWarnings from '../components/schedule/PlanWarnings.vue';
import ScheduleActions from '../components/schedule/ScheduleActions.vue';
import SharePlanDialog from '../components/schedule/SharePlanDialog.vue';
import WeekGrid from '../components/schedule/WeekGrid.vue';
import { loadOrRefresh } from '../composables/refresh.js';
import { useRouteActivation } from '../composables/route-activation.js';
import { serializeTimetableShare } from '../core/timetable-share.mjs';
import { t } from '../i18n/index.js';
import { ensureOptions } from '../stores/catalog.js';
import { openPlanDialog, planner, reloadPlans } from '../stores/planner.js';
import { isStudent } from '../stores/session.js';

const NARROW_SCREEN = '(max-width: 600px)';

const plan = computed(() => planner.detail);
const view = ref(matchMedia(NARROW_SCREEN).matches ? 'list' : 'week');
const week = ref('all');
const importOpen = ref(false);
const sharedPlan = shallowRef(null);
const customizing = shallowRef(null);

const isEmptyPlan = computed(() => Boolean(plan.value)
    && plan.value.courses.length + (plan.value.unavailable_course_ids?.length ?? 0) === 0);

function share() {
    const { semester, name } = plan.value;
    sharedPlan.value = { semester, name, json: serializeTimetableShare(plan.value) };
}

useRouteActivation('schedule', async () => {
    if (!isStudent.value) return;
    await ensureOptions();
    await loadOrRefresh({ loaded: planner.loaded, loadedAt: planner.loadedAt, load: reloadPlans });
});
</script>

<template>
    <section id="schedule-page" aria-labelledby="schedule-title">
        <div class="page-heading">
            <h1 id="schedule-title" tabindex="-1">{{ t('schedule.title') }}</h1>
            <div class="page-heading-actions">
                <button type="button" class="button" data-import-plan @click="importOpen = true">
                    <SvgIcon name="upload" /><span>{{ t('schedule.import') }}</span>
                </button>
                <button type="button" class="button primary" data-create-plan @click="openPlanDialog()">
                    <SvgIcon name="plus" /><span>{{ t('schedule.create') }}</span>
                </button>
            </div>
        </div>
        <div id="no-plans" class="empty-state bordered" :hidden="Boolean(plan)">
            <SvgIcon name="calendar" variant="empty-icon" />
            <h2>{{ t('schedule.emptyTitle') }}</h2>
            <div class="empty-actions">
                <button class="button primary" type="button" data-create-plan @click="openPlanDialog()">{{ t('schedule.create') }}</button>
                <button class="button" type="button" data-import-plan @click="importOpen = true">{{ t('schedule.import') }}</button>
            </div>
        </div>
        <div id="plan-workspace" :hidden="!plan">
            <template v-if="plan">
                <PlanToolbar />
                <PlanSummary :plan="plan" />
                <PlanWarnings :plan="plan" />
                <ScheduleActions v-model:view="view" v-model:week="week" :plan="plan" @share="share" />
                <div id="empty-plan" class="notice print-exclude" :hidden="!isEmptyPlan">
                    <strong>{{ t('schedule.emptyPlan') }}</strong><a href="#student">{{ t('schedule.goSearch') }}</a>
                </div>
                <p id="grid-help" class="grid-help muted" :hidden="view !== 'week'">{{ t('schedule.gridHelp') }}</p>
                <WeekGrid :plan="plan" :week="week" :hidden="view !== 'week'" />
                <PlanCourseList :plan="plan" :hidden="view !== 'list'" @customize="customizing = $event" />
                <p class="print-disclaimer">{{ t('schedule.disclaimer') }}</p>
            </template>
        </div>

        <CustomizeDialog :course="customizing" @close="customizing = null" />
        <SharePlanDialog :shared="sharedPlan" @close="sharedPlan = null" />
        <ImportPlanDialog :open="importOpen" @close="importOpen = false" />
    </section>
</template>
