<script setup>
import { t } from '../../i18n/index.js';
import { ADMIN_PAGE_SIZE } from '../../stores/admin.js';
import TablePager from '../common/TablePager.vue';

defineProps({
    page: { type: Number, required: true },
    logs: { type: Array, required: true },
    total: { type: Number, required: true },
});
defineEmits(['update:page']);

const OUTCOME_KEYS = { success: 'admin.outcomeSuccess', denied: 'admin.outcomeDenied', error: 'admin.outcomeError' };

const outcomeText = outcome => (OUTCOME_KEYS[outcome] ? t(OUTCOME_KEYS[outcome]) : String(outcome ?? ''));
const timeText = value => String(value ?? '').replace('T', ' ').slice(0, 19);
</script>

<template>
    <h3>{{ t('admin.auditTitle') }}</h3>
    <div class="demo-table-wrap">
        <table class="demo-table">
            <thead>
                <tr>
                    <th scope="col">{{ t('admin.thTime') }}</th>
                    <th scope="col">{{ t('admin.thAuditAction') }}</th>
                    <th scope="col">{{ t('admin.thTarget') }}</th>
                    <th scope="col">{{ t('admin.thOutcome') }}</th>
                </tr>
            </thead>
            <tbody id="admin-audit-rows">
                <tr v-if="!logs.length"><td colspan="4">{{ t('admin.noAudit') }}</td></tr>
                <tr v-for="(log, index) in logs" :key="log.id ?? index">
                    <td>{{ timeText(log.created_at) }}</td>
                    <td>{{ log.action }}</td>
                    <td>{{ log.target_table }}:{{ log.target_id }}</td>
                    <td>{{ outcomeText(log.outcome) }}</td>
                </tr>
            </tbody>
        </table>
    </div>
    <TablePager id-prefix="admin-audit" :page="page" :page-size="ADMIN_PAGE_SIZE" :total="total" :count="logs.length" @update:page="$emit('update:page', $event)" />
</template>
