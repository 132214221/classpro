<script setup>
import { computed } from 'vue';
import { t } from '../../i18n/index.js';

const props = defineProps({
    idPrefix: { type: String, required: true },
    page: { type: Number, required: true },
    pageSize: { type: Number, required: true },
    total: { type: Number, required: true },
    count: { type: Number, required: true },
    emptyKey: { type: String, default: 'admin.pagerZeroSimple' },
});
defineEmits(['update:page']);

const totalPages = computed(() => Math.max(1, Math.ceil(props.total / props.pageSize)));
const summary = computed(() => {
    if (!props.count) return t(props.emptyKey);
    const start = (props.page - 1) * props.pageSize + 1;
    return t('admin.pager', {
        start,
        end: start + props.count - 1,
        total: props.total,
        page: props.page,
        totalPages: totalPages.value,
    });
});
</script>

<template>
    <div class="results-pager">
        <span :id="`${idPrefix}-count`" aria-live="polite" tabindex="-1">{{ summary }}</span>
        <div>
            <button :id="`${idPrefix}-prev`" class="button small" type="button" :disabled="page <= 1" @click="$emit('update:page', page - 1)">
                {{ t('common.prev') }}
            </button>
            <button :id="`${idPrefix}-next`" class="button small" type="button" :disabled="page >= totalPages" @click="$emit('update:page', page + 1)">
                {{ t('common.next') }}
            </button>
        </div>
    </div>
</template>
