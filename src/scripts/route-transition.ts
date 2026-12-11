import { gsap } from 'gsap';

const slideDuration = 0.55;
const primaryDelay = 0.25;

export function initRouteTransition() {
  const root = document.documentElement;
  const motion = window.matchMedia('(prefers-reduced-motion: no-preference)');
  let activeSignal: AbortSignal | undefined;
  let timeline: gsap.core.Timeline | undefined;

  function slide(offset: number, phase: 'out' | 'in') {
    return new Promise<void>((resolve) => {
      const end = `${offset}px`;
      timeline = gsap.timeline({
        defaults: { duration: slideDuration, ease: 'power2.inOut' },
        onComplete: resolve,
        onInterrupt: resolve,
      });

      timeline.to(root, { '--route-offset': end }, 0);

      if (phase === 'out') {
        timeline.to(root, {
          '--route-primary-offset': end,
          duration: slideDuration - primaryDelay,
        }, primaryDelay);
      }
    });
  }

  function clearSlide(signal: AbortSignal) {
    if (activeSignal !== signal) return;

    activeSignal = undefined;
    timeline?.kill();
    timeline = undefined;
    delete root.dataset.routeSlide;
    root.style.removeProperty('--route-offset');
    root.style.removeProperty('--route-primary-offset');
  }

  document.addEventListener('astro:before-preparation', (event) => {
    if (activeSignal) clearSlide(activeSignal);
    if (!motion.matches || !event.sourceElement?.hasAttribute('data-route-link')) return;

    const { loader, signal } = event;
    activeSignal = signal;
    signal.addEventListener('abort', () => clearSlide(signal), { once: true });
    root.dataset.routeSlide = 'out';
    root.style.setProperty('--route-offset', '0px');
    root.style.setProperty('--route-primary-offset', '0px');

    event.loader = async () => {
      try {
        await Promise.all([loader(), slide(root.clientWidth, 'out')]);
      } catch {
        event.preventDefault();
      }

      if (event.defaultPrevented) clearSlide(signal);
    };
  });

  document.addEventListener('astro:before-swap', (event) => {
    void event.viewTransition.ready.catch(() => {});
    event.viewTransition.skipTransition();
    if (activeSignal !== event.signal) return;

    // Start the incoming document behind the curtain before Astro swaps it in.
    const nextRoot = event.newDocument.documentElement;
    nextRoot.dataset.routeSlide = 'in';
    nextRoot.style.setProperty('--route-offset', `${-root.clientWidth}px`);
  });

  document.addEventListener('astro:after-swap', () => {
    const signal = activeSignal;
    if (!signal || root.dataset.routeSlide !== 'in') return;

    root.style.setProperty('--route-offset', `${-root.clientWidth}px`);
    void slide(0, 'in').then(() => clearSlide(signal));
  });

  document.addEventListener('click', (event) => {
    if (activeSignal) event.preventDefault();
  }, { capture: true });
}
