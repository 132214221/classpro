<script setup>
import { nextTick, ref } from 'vue';
import { t } from '../../i18n/index.js';

const props = defineProps({ slots: { type: Array, required: true } });
const emit = defineEmits(['add', 'remove']);

const container = ref(null);
const addButton = ref(null);
const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7];

async function add() {
    emit('add');
    await nextTick();
    container.value.querySelectorAll('[name="day"]')[props.slots.length - 1]?.focus();
}

function remove(index) {
    emit('remove', index);
    addButton.value.focus();
}
</script>

<template>
    <div id="catalog-editor-slots" ref="container">
        <fieldset v-for="(slot, index) in slots" :key="slot.id" class="filter-group">
            <legend>{{ t('admin.slotLegend') }}</legend>
            <div class="demo-form">
                <label><span>{{ t('search.day') }}</span>
                    <select v-model="slot.day" name="day" required>
                        <option value="">{{ t('admin.selectDay') }}</option>
                        <option v-for="day in WEEKDAYS" :key="day" :value="String(day)">{{ t(`admin.day${day}`) }}</option>
                    </select>
                </label>
                <label><span>{{ t('search.period') }}</span><input v-model="slot.periods" name="periods" required></label>
                <label><span>{{ t('admin.weeks') }}</span><input v-model="slot.weeks" name="weeks"></label>
                <label><span>{{ t('admin.classroom') }}</span><input v-model="slot.room" name="room" maxlength="128"></label>
                <button class="button small danger-button" type="button" data-remove-slot @click="remove(index)">{{ t('common.remove') }}</button>
            </div>
        </fieldset>
    </div>
    <button id="catalog-add-slot" ref="addButton" type="button" class="button small" @click="add">{{ t('admin.addSlot') }}</button>
</template>
