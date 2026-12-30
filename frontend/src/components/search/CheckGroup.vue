<script setup>
defineOptions({ inheritAttrs: false });
defineProps({
    id: { type: String, required: true },
    name: { type: String, required: true },
    legend: { type: String, required: true },
    values: { type: Array, required: true },
    labelFor: { type: Function, required: true },
});
const selected = defineModel({ type: Array, required: true });
</script>

<template>
    <fieldset class="filter-group" v-bind="$attrs">
        <legend>{{ legend }}</legend>
        <div :id="id" class="check-options">
            <label v-for="value in values" :key="value" class="check-option">
                <input v-model="selected" type="checkbox" :name="name" :value="String(value)">
                <span>{{ labelFor(String(value)) }}</span>
            </label>
        </div>
    </fieldset>
</template>
