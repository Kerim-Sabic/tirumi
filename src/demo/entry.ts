/**
 * Where a demo build starts (vite.config.ts points index.html here instead of
 * src/main.tsx when the mode is "demo").
 *
 * It puts the demo backend in place, shows a loading screen while the
 * in-browser database opens (a few seconds the very first time, when it is
 * built from the migrations and seeded), and only then loads the app itself —
 * the unchanged src/main.tsx — so the app's first request already has
 * something to answer it.
 *
 * The loading screen is the first thing a restaurant owner sees, so it is
 * drawn like the product: the mark, the name, and a progress line that says
 * what is being prepared. It sits over the page (not inside #root), so the
 * app renders underneath and the screen fades off it instead of blinking.
 */
import { PRODUCT, RESTAURANT } from './brand';
// The product's own face, the file restaurants/_base/chrome.css loads (the demo always wears the product chrome).
import jakarta from '../../restaurants/_base/fonts/plus-jakarta-sans-latin-ext.woff2?url';
import { startDemoRuntime } from './runtime';
import type { DemoMessage } from './channel';

type Step = 'open' | 'schema' | 'seed' | 'ready';

/** What each step says, and how far along the line it ends. */
const STEPS: Record<Step, { label: string; until: number; seconds: number }> = {
  open: { label: 'Opening the restaurant', until: 14, seconds: 1.2 },
  schema: { label: 'Setting up the kitchen, the floor and the back office', until: 52, seconds: 4 },
  seed: { label: `Seating guests at ${RESTAURANT.name} and writing ten weeks of service`, until: 94, seconds: 6 },
  ready: { label: 'Ready', until: 100, seconds: 0.35 },
};

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

/*
 * The splash wears the product's look, tirumi's (restaurants/_base/chrome.css,
 * the website's direction H): oat, ink navy, the tomato tile with its two
 * dots, "ti" and "mi", which arrive one after the other.
 */
function showSplash(): { report: (message: DemoMessage) => void; dismiss: () => void } {
  const ink = '#1F2A3B';
  const soft = '#5B6474';
  const splash = document.createElement('div');
  splash.setAttribute('data-demo-splash', '');
  splash.setAttribute('role', 'status');
  splash.setAttribute('aria-live', 'polite');
  splash.innerHTML = `
    <style>
      @font-face{font-family:'Plus Jakarta Sans';font-weight:400 800;font-display:swap;src:url('${jakarta}') format('woff2')}
      [data-demo-splash]{position:fixed;inset:0;z-index:2147483000;display:flex;flex-direction:column;align-items:center;justify-content:center;
        padding:32px;text-align:center;color:${ink};font-family:'Plus Jakarta Sans',system-ui,sans-serif;font-weight:500;
        background:#EDE2D6 radial-gradient(1200px 600px at 75% -10%,#F6EFE7 0%,rgba(246,239,231,0) 70%) no-repeat;
        transition:opacity .42s cubic-bezier(.22,.8,.3,1),transform .42s cubic-bezier(.22,.8,.3,1)}
      [data-demo-splash][data-leaving]{opacity:0;transform:scale(1.015);pointer-events:none}
      .ds-mark{width:76px;height:76px;filter:drop-shadow(0 16px 22px rgba(194,62,28,.32));animation:ds-rise .7s cubic-bezier(.22,.8,.3,1) both}
      .ds-ti,.ds-mi{transform-box:fill-box;transform-origin:center;animation:ds-pop .5s cubic-bezier(.34,1.56,.64,1) both}
      .ds-ti{animation-delay:.35s}.ds-mi{animation-delay:.6s}
      .ds-name{margin-top:20px;font-size:34px;font-weight:800;letter-spacing:-.045em;line-height:1;animation:ds-rise .7s .08s cubic-bezier(.22,.8,.3,1) both}
      .ds-by{margin-top:12px;display:inline-flex;align-items:center;gap:8px;padding:6px 13px;border-radius:999px;background:#BFE3CF;color:#1F4A3A;font-size:13px;font-weight:700;animation:ds-rise .7s .16s cubic-bezier(.22,.8,.3,1) both}
      .ds-by::before{content:'';width:7px;height:7px;border-radius:50%;background:currentColor}
      .ds-progress{margin-top:34px;width:min(280px,70vw);opacity:0;transition:opacity .4s}
      .ds-progress[data-on]{opacity:1}
      .ds-track{height:6px;border-radius:99px;background:rgba(31,42,59,.1);overflow:hidden}
      .ds-bar{height:100%;width:0;border-radius:99px;background:linear-gradient(90deg,#FFD36E,#F2643D);transition:width 1.2s cubic-bezier(.2,.7,.2,1)}
      .ds-step{margin-top:14px;min-height:36px;font-size:14px;line-height:1.45;color:${soft};transition:opacity .25s}
      @keyframes ds-rise{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
      @keyframes ds-pop{from{opacity:0;transform:scale(0)}to{opacity:1;transform:scale(1)}}
      @media (prefers-reduced-motion: reduce){[data-demo-splash] *{animation:none!important;transition:none!important}}
    </style>
    <svg class="ds-mark" viewBox="0 0 32 32" aria-hidden="true">
      <defs><linearGradient id="ds-tile" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FF8A63"/><stop offset="1" stop-color="#E4522B"/></linearGradient></defs>
      <rect x="1" y="1" width="30" height="30" rx="9" fill="url(#ds-tile)"/>
      <rect x="1" y="1" width="30" height="30" rx="9" fill="none" stroke="rgba(0,0,0,.12)" stroke-width="1"/>
      <circle class="ds-ti" cx="11.5" cy="17" r="4.2" fill="#FFF7EE"/>
      <circle class="ds-mi" cx="20.5" cy="17" r="4.2" fill="#FFD36E"/>
    </svg>
    <div class="ds-name">${PRODUCT.name}</div>
    <div class="ds-by">${PRODUCT.byline}</div>
    <div class="ds-progress" data-demo-progress>
      <div class="ds-track"><div class="ds-bar" data-demo-bar></div></div>
      <div class="ds-step" data-demo-step>${STEPS.open.label}</div>
    </div>`;
  document.body.appendChild(splash);

  const progress = splash.querySelector<HTMLElement>('[data-demo-progress]');
  const bar = splash.querySelector<HTMLElement>('[data-demo-bar]');
  const label = splash.querySelector<HTMLElement>('[data-demo-step]');
  const go = (step: Step) => {
    if (!bar || !label) return;
    bar.style.transitionDuration = `${STEPS[step].seconds}s`;
    bar.style.width = `${STEPS[step].until}%`;
    label.textContent = step === 'ready' ? `${RESTAURANT.name} is open` : `${STEPS[step].label}…`;
  };
  // A database that is already there opens in well under a second: the line
  // only appears when there is something worth waiting for.
  const reveal = window.setTimeout(() => { progress?.setAttribute('data-on', ''); go('open'); }, 650);

  return {
    report(message) {
      if (message.type === 'progress') {
        if (message.step !== 'ready') progress?.setAttribute('data-on', '');
        go(message.step);
      }
      if (message.type === 'failed' && label) {
        progress?.setAttribute('data-on', '');
        label.textContent = `The demo could not start: ${message.message}`;
      }
    },
    dismiss() {
      window.clearTimeout(reveal);
      go('ready');
      const remove = () => splash.remove();
      if (reducedMotion()) { remove(); return; }
      // Two frames: the app underneath has painted before the cover starts to lift.
      requestAnimationFrame(() => requestAnimationFrame(() => {
        splash.setAttribute('data-leaving', '');
        splash.addEventListener('transitionend', remove, { once: true });
        window.setTimeout(remove, 600);
      }));
    },
  };
}

async function start() {
  document.title = `${PRODUCT.name} — ${PRODUCT.byline}`;
  // A service worker from a non-demo build on this address would answer for the app.
  if ('serviceWorker' in navigator) {
    void navigator.serviceWorker.getRegistrations().then((all) => all.forEach((r) => { void r.unregister(); })).catch(() => undefined);
  }
  const splash = showSplash();
  try {
    await startDemoRuntime(splash.report);
  } catch (error) {
    splash.report({ type: 'failed', message: error instanceof Error ? error.message : String(error) });
    throw error;
  }
  await import('../main');
  splash.dismiss();
}

void start();
