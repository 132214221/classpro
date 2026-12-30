<script setup>
import { computed, ref, watch } from 'vue';
import CreditChart from '../components/credits/CreditChart.vue';
import HistoryTable from '../components/credits/HistoryTable.vue';
import SemesterTable from '../components/credits/SemesterTable.vue';
import StatCard from '../components/credits/StatCard.vue';
import { loadOrRefresh } from '../composables/refresh.js';
import { useRouteActivation } from '../composables/route-activation.js';
import { simulateProgressWithPlan } from '../core/credits-simulation.js';
import { formatNumber } from '../core/format.js';
import { evaluateSemesterCreditLimit } from '../core/schedule-logic.mjs';
import { t } from '../i18n/index.js';
import { credits, loadCredits } from '../stores/credits.js';
import { plannedCourses } from '../stores/planner.js';
import { isStudent } from '../stores/session.js';

const progress = computed(() => credits.progress);
const limit = computed(() => evaluateSemesterCreditLimit(plannedCourses.value));
const simulation = computed(() => (progress.value && credits.simulatePlan
    ? simulateProgressWithPlan(progress.value, plannedCourses.value)
    : null));
const summary = computed(() => simulation.value?.summary ?? progress.value?.summary);

const department = computed(() => {
    const { profile } = progress.value;
    return profile.department_name ? `${profile.department_code} ${profile.department_name}` : t('credits.deptUnset');
});
const year = computed(() => String(progress.value.profile.admission_year || t('credits.yearUnset')));
const missingRuleText = computed(() => {
    const { profile } = progress.value;
    return profile.department_name && profile.admission_year
        ? t('credits.noReq', { dept: department.value, year: year.value })
        : t('credits.profileMissing');
});

const limitAlert = computed(() => {
    if (!credits.simulatePlan || !plannedCourses.value.length) return null;
    const { status, credits: total } = limit.value;
    if (status === 'under') return { kind: 'pending', text: t('credits.underMin', { credits: formatNumber(total) }) };
    if (status === 'over') return { kind: 'danger', text: t('credits.overMax', { credits: formatNumber(total) }) };
    return null;
});

const cards = computed(() => [
    ['total', 'credits.cardTotal', 'total', 'progress_percent'],
    ['mand', 'credits.cardMand', 'mandatory', 'mandatory_percent'],
    ['elec', 'credits.cardElec', 'elective', 'elective_percent'],
].map(([key, title, field, percentField]) => ({
    key,
    title: t(title),
    earned: summary.value[`earned_${field}`],
    required: summary.value[`required_${field}`] ?? null,
    remaining: summary.value[`remaining_${field}`],
    percent: summary.value[percentField],
})));

// 進場動畫只在第一次顯示時播放，之後數值變動不再重播
const animateChart = ref(true);
watch(summary, (next, previous) => {
    if (previous) animateChart.value = false;
});

useRouteActivation('credits', async () => {
    if (!isStudent.value) return;
    await loadOrRefresh({ loaded: Boolean(credits.progress), loadedAt: credits.loadedAt, load: loadCredits });
});
</script>

<template>
    <section id="credits-page" aria-labelledby="credits-title">
        <div class="page-heading">
            <h1 id="credits-title" tabindex="-1">{{ t('credits.title') }}</h1>
        </div>
        <div id="credits-dashboard">
            <template v-if="progress">
                <div class="notice credit-disclaimer">
                    <strong>{{ department }} · {{ year }}</strong>
                    <span>{{ t('credits.disclaimer') }}</span>
                </div>
                <p v-if="!progress.hasRequirement" class="notice pending">{{ missingRuleText }}</p>
                <div class="credit-simulate-bar" :hidden="!plannedCourses.length">
                    <label class="check-option">
                        <input id="credits-simulate-plan" v-model="credits.simulatePlan" type="checkbox">
                        <span>{{ t('credits.simToggle', { count: plannedCourses.length, credits: formatNumber(limit.credits) }) }}</span>
                    </label>
                    <span class="status-pill counted" :hidden="!(simulation?.addedTotal > 0)">
                        <template v-if="simulation">{{ t('credits.simAdded', { added: formatNumber(simulation.addedTotal), count: simulation.addedCoursesCount }) }}</template>
                    </span>
                </div>
                <div id="credit-sim-alerts" class="credit-sim-alerts" :hidden="!limitAlert">
                    <p v-if="limitAlert" class="notice" :class="limitAlert.kind" role="alert">{{ limitAlert.text }}</p>
                </div>
                <div class="credit-cards-grid">
                    <StatCard
                        v-for="card in cards" :key="card.key" :stat-key="card.key" :title="card.title" :earned="card.earned"
                        :required="card.required" :remaining="card.remaining" :percent="card.percent"
                    />
                </div>
                <CreditChart :summary="summary" :has-requirement="progress.hasRequirement" :animate="animateChart" />
                <SemesterTable :records="progress.records" />
                <HistoryTable :records="progress.records" />
            </template>
        </div>
    </section>
</template>
