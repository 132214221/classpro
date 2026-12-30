<script setup>
import { computed } from 'vue';
import { formatNumber } from '../../core/format.js';
import { t } from '../../i18n/index.js';

const props = defineProps({
    statKey: { type: String, required: true },
    title: { type: String, required: true },
    earned: { type: Number, required: true },
    required: { type: Number, default: null },
    remaining: { type: Number, default: null },
    percent: { type: Number, default: null },
});

const hasGoal = computed(() => props.required !== null);
</script>

<template>
    <article class="credit-stat-card" :data-stat-card="statKey">
        <h3>{{ title }}</h3>
        <div class="credit-stat-numbers">
            <strong>{{ formatNumber(earned) }}</strong>
            <span>{{ hasGoal ? `/ ${formatNumber(required)} ${t('schedule.creditUnit')}` : t('schedule.creditUnit') }}</span>
        </div>
        <progress
            class="credit-progress" :max="hasGoal && required > 0 ? required : 100"
            :value="hasGoal ? Math.min(earned, required) : 0"
        />
        <div class="credit-stat-meta">
            <span>{{ hasGoal ? t('credits.remaining', { n: formatNumber(remaining) }) : t('credits.noGoal') }}</span>
            <strong>{{ hasGoal ? `${formatNumber(percent)}%` : t('credits.noGoal') }}</strong>
        </div>
    </article>
</template>
