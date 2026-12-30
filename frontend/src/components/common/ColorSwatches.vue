<script setup>
import { TIMETABLE_COLOR_OPTIONS } from '../../core/schedule-logic.mjs';
import { t } from '../../i18n/index.js';
import SvgIcon from './SvgIcon.vue';

defineProps({ modelValue: { type: String, default: 'default' } });
defineEmits(['update:modelValue']);
</script>

<template>
    <div class="color-swatches" role="radiogroup">
        <button
            v-for="option in TIMETABLE_COLOR_OPTIONS"
            :key="option.key"
            type="button"
            role="radio"
            class="color-swatch"
            :class="[`swatch-${option.key}`, { 'is-selected': option.key === modelValue }]"
            :aria-checked="option.key === modelValue"
            :aria-label="t(`color.${option.key}`)"
            :data-color-key="option.key"
            @click="$emit('update:modelValue', option.key)"
        >
            <SvgIcon v-if="option.key === modelValue" name="check" />
            <template v-if="option.key === 'default'">{{ t('color.default') }}</template>
        </button>
    </div>
</template>
