import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';

function hideInjectedNetlifyBadges() {
  const rootEl = document.getElementById('root');
  const shouldHide = (el: Element): boolean => {
    if (el === rootEl || (rootEl && rootEl.contains(el))) return false;
    const tag = el.tagName.toLowerCase();
    if (tag === 'script' || tag === 'style' || tag === 'link' || tag === 'meta') {
      return false;
    }
    const id = (el.id || '').toLowerCase();
    const cls = typeof el.className === 'string' ? el.className.toLowerCase() : '';
    const src = (el.getAttribute('src') || '').toLowerCase();
    const href = (el.getAttribute('href') || '').toLowerCase();
    const aria = (el.getAttribute('aria-label') || '').toLowerCase();
    const text = (el.textContent || '').trim().toLowerCase();

    if (
      (tag === 'iframe' && src.includes('netlify')) ||
      cls.includes('netlify-badge') ||
      id.includes('netlify') ||
      (tag === 'a' && href.includes('netlify.com')) ||
      aria.includes('powered by netlify')
    ) {
      return true;
    }
    if (text.length > 0 && text.length <= 80 && text.includes('powered by netlify')) {
      return true;
    }
    return false;
  };

  const scan = () => {
    if (!document.body) return;
    const candidates = document.body.children;
    for (let i = 0; i < candidates.length; i += 1) {
      const child = candidates[i];
      if (child === rootEl) continue;
      if (shouldHide(child)) {
        (child as HTMLElement).style.setProperty('display', 'none', 'important');
        continue;
      }
      child
        .querySelectorAll('iframe[src*="netlify"], [class*="netlify-badge"], [id*="netlify"], a[href*="netlify.com"], [aria-label*="Powered by Netlify" i]')
        .forEach((nested) => {
          (nested as HTMLElement).style.setProperty('display', 'none', 'important');
        });
    }
  };

  scan();
  if (typeof MutationObserver !== 'undefined' && document.body) {
    const observer = new MutationObserver(() => scan());
    observer.observe(document.body, { childList: true });
  }
}

hideInjectedNetlifyBadges();

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);
