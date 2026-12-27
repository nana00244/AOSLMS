import '@fontsource/dm-sans/latin-400.css';
import '@fontsource/dm-sans/latin-500.css';
import '@fontsource/dm-sans/latin-600.css';
import '@fontsource/dm-sans/latin-700.css';
import '@fontsource/manrope/latin-600.css';
import '@fontsource/manrope/latin-700.css';
import '@fontsource/manrope/latin-800.css';
import { createRoot } from 'react-dom/client';
import App from './App';
import { campusId, defaultCrest, schoolSlug } from './currentSchool';
import { registerOfflineApp } from './offlineApp';
import './styles.css';
import './readability.css';
import './score-grid.css';
import './pages/practice-arena.css';
import './lms-identity.css';
import './lms-learning.css';
import './school-identity.css';
import './school-canvas-identity.css';
if (campusId !== null) {
  document.title = 'School portal';
  document.querySelector('link[rel="manifest"]')?.remove();
  document.querySelector('link[rel="icon"]')?.setAttribute('href', defaultCrest);
  document
    .querySelectorAll('meta[name="description"], meta[property^="og:"]')
    .forEach((tag) => tag.remove());
}
if (campusId !== undefined) registerOfflineApp();
createRoot(document.getElementById('root')!).render(
  campusId === undefined ? (
    <main className="school-admin-gate">
      <p role="alert">
        {schoolSlug
          ? 'This school is unavailable. Check the address or reconnect and reload.'
          : 'Invalid school address. Use the full link provided by your school.'}
      </p>
    </main>
  ) : (
    <App />
  ),
);
