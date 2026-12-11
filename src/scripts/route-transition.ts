import { gsap } from 'gsap';

const slideDuration = 0.55;
const primaryDelay = 0.25;
const splashLoadTimeout = 10000;

export function initRouteTransition() {
  const root = document.documentElement;
  const motion = window.matchMedia('(prefers-reduced-motion: no-preference)');
  let activeSignal: AbortSignal | undefined;
  let timeline: gsap.core.Timeline | undefined;
  let stopSplash: (() => void) | undefined;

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

  async function playSplash(splash: HTMLElement, picture: HTMLPictureElement, image: HTMLImageElement) {
    const controller = new AbortController();
    const { signal } = controller;
    activeSignal = signal;
    stopSplash = () => {
      controller.abort();
      clearSlide(signal);
      splash.remove();
      root.removeAttribute('data-splash-loading');
      stopSplash = undefined;
    };

    const loadDeadline = new Promise<void>((resolve) => {
      const timeout = window.setTimeout(resolve, splashLoadTimeout);
      signal.addEventListener('abort', () => {
        window.clearTimeout(timeout);
        resolve();
      }, { once: true });
    });
    const pageLoaded = new Promise<void>((resolve) => {
      if (document.readyState === 'complete') resolve();
      else window.addEventListener('load', () => resolve(), { once: true, signal });
    }).then(() => document.fonts.ready);

    try {
      const imageReady = await Promise.race([
        image.decode().then(() => true, () => false),
        loadDeadline.then(() => false),
      ]);
      if (signal.aborted) return;
      if (imageReady) {
        await gsap.to(picture, { x: 0, duration: slideDuration, ease: 'power2.out' });
      }

      await Promise.race([pageLoaded, loadDeadline]);
      if (signal.aborted || !motion.matches) return;
      if (imageReady) {
        const exitX = -(window.innerWidth + picture.offsetWidth) / 2;
        await gsap.to(picture, { x: exitX, duration: slideDuration, ease: 'power2.in' });
      }

      if (signal.aborted) return;
      root.dataset.routeSlide = 'out';
      root.style.setProperty('--route-offset', '0px');
      root.style.setProperty('--route-primary-offset', '0px');
      await slide(splash.clientWidth, 'out');

      if (signal.aborted) return;
      root.dataset.routeSlide = 'in';
      root.style.setProperty('--route-offset', `${-splash.clientWidth}px`);
      splash.remove();
      await slide(0, 'in');
    } finally {
      if (!signal.aborted) stopSplash?.();
    }
  }

  document.addEventListener('astro:before-preparation', (event) => {
    stopSplash?.();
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

  if (root.hasAttribute('data-splash-loading')) {
    const splash = document.querySelector<HTMLElement>('[data-site-splash]');
    const picture = splash?.querySelector('picture');
    const image = picture?.querySelector('img');
    if (splash && picture && image) void playSplash(splash, picture, image);
  }
}
