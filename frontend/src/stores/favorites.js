import { reactive } from 'vue';
import { addFavorite, fetchFavorites, removeFavorite } from '../services/student-service.mjs';

export const favorites = reactive({ items: [], ids: new Set(), loaded: false, loadedAt: 0 });

export const isFavorited = courseId => favorites.ids.has(courseId);

export async function loadFavorites() {
    const items = await fetchFavorites();
    favorites.items = items;
    favorites.ids = new Set(items.map(item => item.course_id));
    favorites.loaded = true;
    favorites.loadedAt = Date.now();
}

/** 先更新畫面再呼叫後端，失敗時還原。 */
export async function removeFavoriteCourse(courseId) {
    const previous = favorites.items;
    favorites.items = previous.filter(item => item.course_id !== courseId);
    favorites.ids.delete(courseId);
    try {
        await removeFavorite(courseId);
    } catch (error) {
        favorites.items = previous;
        favorites.ids.add(courseId);
        throw error;
    }
}

/** 回傳 true 表示加入收藏，false 表示取消收藏。 */
export async function toggleFavorite(courseId) {
    if (isFavorited(courseId)) {
        await removeFavoriteCourse(courseId);
        return false;
    }
    favorites.ids.add(courseId);
    try {
        await addFavorite(courseId);
    } catch (error) {
        favorites.ids.delete(courseId);
        throw error;
    }
    void loadFavorites().catch(() => undefined);
    return true;
}

export function clearFavorites() {
    Object.assign(favorites, { items: [], ids: new Set(), loaded: false, loadedAt: 0 });
}
