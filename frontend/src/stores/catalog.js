import { computed, shallowReactive } from 'vue';
import { clearCatalogCache, fetchCatalogOptions } from '../services/catalog-service.mjs';

/** 學期、系所等課程目錄選項。generation 改變代表目錄已被管理員修改。 */
export const catalog = shallowReactive({ options: null, generation: 0 });

export const semesters = computed(() => catalog.options?.semesters ?? []);
export const departments = computed(() => catalog.options?.departments ?? []);

export async function ensureOptions({ includeLatestBundle = false } = {}) {
    catalog.options = await fetchCatalogOptions(undefined, { includeLatestBundle }).catch(() => catalog.options);
    return catalog.options;
}

export function resetCatalog() {
    catalog.options = null;
}

export function invalidateCatalog() {
    catalog.options = null;
    catalog.generation += 1;
    clearCatalogCache();
}
