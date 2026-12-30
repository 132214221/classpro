<script setup>
import { computed } from 'vue';
import { summarizeBySemester } from '../../core/credits-simulation.js';
import { formatNumber, termLabel } from '../../core/format.js';
import { t } from '../../i18n/index.js';

const props = defineProps({ records: { type: Array, required: true } });

const rows = computed(() => summarizeBySemester(props.records).map(row => ({
    ...row,
    average: row.weightCredits > 0 ? (row.weightedSum / row.weightCredits).toFixed(2) : '—',
})));
</script>

<template>
    <div v-if="rows.length" class="credit-panel">
        <h2>{{ t('credits.semSummaryTitle') }}</h2>
        <div class="demo-table-wrap">
            <table class="demo-table">
                <thead>
                    <tr>
                        <th scope="col">{{ t('detail.semester') }}</th>
                        <th scope="col">{{ t('search.thCredits') }}</th>
                        <th scope="col">{{ t('credits.avgCol') }}</th>
                    </tr>
                </thead>
                <tbody>
                    <tr v-for="row in rows" :key="row.semester">
                        <td>{{ termLabel(row.semester) }}</td>
                        <td>{{ formatNumber(row.credits) }}</td>
                        <td>{{ row.average }}</td>
                    </tr>
                </tbody>
            </table>
        </div>
    </div>
</template>
