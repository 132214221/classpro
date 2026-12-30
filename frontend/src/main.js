import { createApp } from 'vue';
import App from './App.vue';
import { applyDocumentLang } from './i18n/index.js';
import { startSession } from './stores/session.js';
import './styles/base.css';
import './styles/controls.css';
import './styles/schedule.css';
import './styles/admin.css';
import './styles/account.css';
import './styles/credits.css';
import './styles/responsive.css';
import './styles/animations.css';

applyDocumentLang();
createApp(App).mount('#app');
void startSession();
