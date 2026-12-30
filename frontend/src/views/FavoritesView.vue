<script setup>
import FavoriteCard from '../components/favorites/FavoriteCard.vue';
import { loadOrRefresh } from '../composables/refresh.js';
import { useRouteActivation } from '../composables/route-activation.js';
import { t } from '../i18n/index.js';
import { favorites, loadFavorites } from '../stores/favorites.js';
import { isStudent } from '../stores/session.js';

useRouteActivation('favorites', async () => {
    if (!isStudent.value) return;
    await loadOrRefresh({ loaded: favorites.loaded, loadedAt: favorites.loadedAt, load: loadFavorites });
});
</script>

<template>
    <section id="favorites-page" aria-labelledby="favorites-title">
        <div class="page-heading">
            <h1 id="favorites-title" tabindex="-1">{{ t('fav.title') }}</h1>
            <a class="button" href="#student">{{ t('fav.backSearch') }}</a>
        </div>
        <div id="favorites-empty" class="empty-state bordered" :hidden="favorites.items.length > 0">
            <h2>{{ t('fav.empty') }}</h2>
        </div>
        <div id="favorites-list" class="plan-courses" :hidden="favorites.items.length === 0">
            <FavoriteCard v-for="item in favorites.items" :key="item.course_id" :item="item" />
        </div>
    </section>
</template>
