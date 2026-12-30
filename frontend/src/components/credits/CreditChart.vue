<script setup>
import { computed } from 'vue';
import { creditBarShares } from '../../core/credits-simulation.js';
import { formatNumber } from '../../core/format.js';
import { t } from '../../i18n/index.js';

const props = defineProps({
    summary: { type: Object, required: true },
    hasRequirement: { type: Boolean, required: true },
    animate: { type: Boolean, default: false },
});

const shares = computed(() => creditBarShares(props.summary, props.hasRequirement));
const amount = value => `${formatNumber(value)} ${t('schedule.creditUnit')}`;
</script>

<template>
    <div class="credit-chart-wrap">
        <svg
            class="credit-chart-svg" :class="{ 'animate-enter': animate }" viewBox="0 0 100 10"
            preserveAspectRatio="none" role="img" :aria-label="t('credits.chartAria')"
        >
            <rect class="bar-mandatory" x="0" y="0" :width="shares.mandatory.toFixed(2)" height="10" />
            <rect class="bar-elective" :x="shares.mandatory.toFixed(2)" y="0" :width="shares.elective.toFixed(2)" height="10" />
        </svg>
        <div class="credit-chart-legend">
            <span><span class="legend-dot mandatory" />{{ t('credits.required') }}：{{ amount(summary.earned_mandatory) }}</span>
            <span><span class="legend-dot elective" />{{ t('credits.elective') }}：{{ amount(summary.earned_elective) }}</span>
            <span>
                <span class="legend-dot remaining" />{{ hasRequirement ? t('credits.remaining', { n: formatNumber(summary.remaining_total) }) : t('credits.noGoal') }}
            </span>
        </div>
    </div>
</template>
