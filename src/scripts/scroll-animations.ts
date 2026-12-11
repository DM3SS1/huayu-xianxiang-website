import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

export function initSiteScroll(header: HTMLElement, backToTop: HTMLElement, footer: HTMLElement | null) {
  let previousScroll = window.scrollY;
  const stopFooterBounce = footer ? initFooterBounce(footer) : undefined;

  function updateScroll() {
    const scroll = window.scrollY;
    if (scroll === previousScroll) return;

    const scrollingUp = scroll < previousScroll;
    const floating = scroll > 0 && scrollingUp;
    header.toggleAttribute('data-scroll-hidden', scroll > 0 && !scrollingUp);
    header.toggleAttribute('data-scroll-floating', floating);
    backToTop.inert = !floating;
    previousScroll = scroll;
  }

  window.addEventListener('scroll', updateScroll, { passive: true });
  return () => {
    window.removeEventListener('scroll', updateScroll);
    stopFooterBounce?.();
  };
}

function initFooterBounce(footer: HTMLElement) {
  const desktop = gsap.matchMedia();

  desktop.add('(min-width: 768px) and (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)', () => {
    const root = document.documentElement;
    const events = new AbortController();
    const bounce = { distance: 0 };
    const holdScreens = 0.5;
    const initialDistance = 64;
    const maxDistance = 128;
    let wheelTravel = 0;
    let target = 0;
    let returnTimer: number | undefined;
    let tween: gsap.core.Tween | undefined;

    function paint() {
      root.style.setProperty('--footer-bounce-offset', `${-bounce.distance}px`);
    }

    function reset() {
      window.clearTimeout(returnTimer);
      returnTimer = undefined;
      tween?.kill();
      wheelTravel = 0;
      target = bounce.distance = 0;
      root.removeAttribute('data-footer-bounce');
      root.style.removeProperty('--footer-bounce-offset');
      root.style.removeProperty('--footer-bounce-page-height');
    }

    function isAtBottom() {
      const scroller = document.scrollingElement;
      if (!scroller) return false;
      const end = scroller.scrollHeight - scroller.clientHeight;
      return end > 0 && scroller.scrollTop >= end - 1;
    }

    function release() {
      returnTimer = undefined;
      tween?.kill();
      tween = gsap.to(bounce, {
        distance: 0,
        duration: 0.52,
        ease: 'power3.out',
        onUpdate: paint,
        onComplete: () => {
          reset();
          if (document.querySelector('dialog[open]')) return;
          // Return to the footer's reveal position if its content extends below the viewport.
          const revealTop = Math.max(0, root.clientHeight - footer.offsetHeight);
          const distanceToStart = revealTop - footer.getBoundingClientRect().top;
          if (distanceToStart > 1) {
            window.scrollTo({ top: window.scrollY - distanceToStart, behavior: 'smooth' });
          }
        },
      });
    }

    function handleWheel(event: WheelEvent) {
      if (event.defaultPrevented || event.ctrlKey || event.shiftKey) return;
      const { deltaMode, deltaX, deltaY } = event;
      if (deltaY <= Math.abs(deltaX) || !isAtBottom()) return;
      if (root.hasAttribute('data-route-slide') || document.querySelector('dialog[open]')) return;
      if (event.target instanceof Element && event.target.closest('textarea')) return;

      if (event.cancelable) event.preventDefault();
      const unit = deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : 1;
      const pixels = deltaY * (deltaMode === WheelEvent.DOM_DELTA_PAGE ? root.clientHeight : unit);
      const holdDistance = root.clientHeight * holdScreens;
      if (wheelTravel <= holdDistance) {
        wheelTravel += pixels;
        if (wheelTravel <= holdDistance) return;
      }

      if (bounce.distance === 0) {
        target = initialDistance;
      } else {
        const currentTarget = returnTimer === undefined ? Math.max(initialDistance, bounce.distance) : target;
        const remaining = (maxDistance - currentTarget) * Math.exp(-pixels / 170);
        target = remaining < 0.25 ? maxDistance : maxDistance - remaining;
      }

      if (!root.hasAttribute('data-footer-bounce')) {
        root.style.setProperty('--footer-bounce-page-height', `${root.scrollHeight}px`);
        root.setAttribute('data-footer-bounce', '');
      }
      tween?.kill();
      tween = gsap.to(bounce, { distance: target, duration: 0.14, ease: 'power2.out', onUpdate: paint });
      window.clearTimeout(returnTimer);
      returnTimer = window.setTimeout(release, 150);
    }

    window.addEventListener('wheel', handleWheel, { passive: false, signal: events.signal });
    window.addEventListener('scroll', () => {
      if (wheelTravel > 0 && !isAtBottom()) reset();
    }, { passive: true, signal: events.signal });
    window.addEventListener('resize', reset, { signal: events.signal });
    document.addEventListener('astro:before-preparation', reset, { signal: events.signal });

    return () => {
      events.abort();
      reset();
    };
  });

  return () => desktop.revert();
}

export function initMessageSectionScroll(section: HTMLElement, footer: HTMLElement) {
  const form = section.querySelector<HTMLFormElement>('[data-site-message-form]');
  const panel = form?.parentElement;
  if (!form || !panel) return;

  gsap.registerPlugin(ScrollTrigger);

  const intro = section.querySelector<HTMLElement>('[data-site-message-intro]');
  const [firstParagraph, secondParagraph] = intro?.querySelectorAll('p') ?? [];
  const media = gsap.matchMedia();
  media.add({
    motion: '(prefers-reduced-motion: no-preference)',
    narrow: '(max-width: 767px)',
  }, ({ conditions }) => {
    if (!conditions?.motion) return;

    const holdDistance = () => section.getBoundingClientRect().height - panel.getBoundingClientRect().height;

    if (intro && firstParagraph && secondParagraph) {
      const colors = getComputedStyle(intro);
      const highlighted = colors.getPropertyValue('--blk-1').trim();
      const muted = colors.getPropertyValue('--blk-3').trim();
      const entrance = { opacity: 1, y: 0, color: highlighted };

      gsap.set([firstParagraph, secondParagraph], { opacity: 0, y: 24, color: muted });
      gsap.set(form, {
        '--site-message-form-opacity': 0,
        '--site-message-form-pointer-events': 'none',
      });

      gsap.timeline({
        defaults: { duration: 1, ease: 'power2.out' },
        scrollTrigger: {
          trigger: section,
          start: 'top 66.6667%',
          end: () => `top+=${holdDistance()} top`,
          scrub: true,
        },
      })
        .to(firstParagraph, entrance)
        .to(firstParagraph, { color: muted })
        .to(secondParagraph, entrance, '<')
        .to(form, {
          '--site-message-form-opacity': 1,
          '--site-message-form-pointer-events': 'auto',
          duration: 0.45,
        });
    }

    const sectionStyles = getComputedStyle(section);
    const paddingStart = Number.parseFloat(sectionStyles.getPropertyValue('--site-message-padding-bottom-start'));
    const paddingEnd = Number.parseFloat(sectionStyles.getPropertyValue('--site-message-padding-bottom-end'));

    const exitEdge = (paddingBottom: number) => {
      const styles = getComputedStyle(panel);
      const contentHeight = (intro?.getBoundingClientRect().height ?? 0) + form.getBoundingClientRect().height;
      const panelHeight = Math.max(
        Number.parseFloat(styles.minBlockSize),
        contentHeight + Number.parseFloat(styles.paddingBlockStart) + paddingBottom,
      );
      return holdDistance() + panelHeight;
    };

    // Resolve each edge with its own padding so the reveal is independent of the current progress.
    gsap.to(section, {
      '--site-message-exit-progress': 1,
      ease: 'none',
      scrollTrigger: {
        trigger: section,
        start: () => `top+=${exitEdge(paddingStart)} bottom`,
        end: () => {
          const footerTop = conditions.narrow ? 0 : Math.max(0, window.innerHeight - footer.offsetHeight);
          return `top+=${exitEdge(paddingEnd)} ${footerTop}px`;
        },
        scrub: true,
      },
    });

    // Observe content size so the animated padding does not trigger a refresh.
    const observer = new ResizeObserver(() => ScrollTrigger.refresh(true));
    if (intro) observer.observe(intro);
    observer.observe(form);
    if (section.previousElementSibling) observer.observe(section.previousElementSibling);
    observer.observe(footer);

    return () => observer.disconnect();
  });

  return () => media.revert();
}

export function initHomeHeroScroll(hero: HTMLElement) {
  const stage = hero.querySelector<HTMLElement>('[data-home-hero-stage]');
  if (!stage) return;
  const intro = hero.parentElement?.querySelector<HTMLElement>('[data-home-intro]');
  const flightScene = hero.parentElement?.querySelector<HTMLElement>('[data-home-flight-scene]');

  gsap.registerPlugin(ScrollTrigger);

  const media = gsap.matchMedia();

  media.add({
    wide: '(min-width: 768px) and (prefers-reduced-motion: no-preference)',
    narrow: '(max-width: 767px) and (prefers-reduced-motion: no-preference)',
  }, ({ conditions }) => {
    const narrow = conditions?.narrow;
    const mobileContent = narrow ? hero.querySelector<HTMLElement>('[data-home-hero-content]') : null;
    const stopMobileScroll = mobileContent ? initMobileHomeHeroScroll(hero, stage, mobileContent) : undefined;

    if (!narrow) {
      const timeline = gsap.timeline({
        defaults: { ease: 'power2.out' },
        scrollTrigger: {
          trigger: hero,
          start: 'top top',
          end: () => `+=${hero.offsetHeight - stage.offsetHeight}`,
          scrub: true,
        },
      });

      timeline
        .to(stage, { '--home-hero-scrim-opacity': 1, duration: 3.0 }, 6.0)
        .from(hero.querySelectorAll('[data-home-hero-copy]'), {
          autoAlpha: 0, duration: 5.0, stagger: 0.0,
        }, 1.0)
        .to(hero.querySelectorAll('[data-home-hero-scroll-cue]'), {
          autoAlpha: 0, y: -96, duration: 0.65, ease: 'power2.in',
        }, 0)
        .from(hero.querySelectorAll('[data-home-hero-highlight]'), {
          autoAlpha: 0, y: 24, duration: 1.5, stagger: 4.5,
        }, 6.0)
        .to({}, { duration: 4.0 });
    }

    gsap.to(intro ? [hero, intro] : hero, {
      '--home-hero-exit-progress': 1,
      ease: 'none',
      scrollTrigger: {
        trigger: hero,
        start: () => `bottom ${stage.offsetHeight}px`,
        end: 'bottom top',
        scrub: true,
      },
    });

    if (intro) {
      gsap.from(intro, {
        '--home-intro-reveal-progress': 0,
        ease: 'power2.out',
        scrollTrigger: {
          trigger: intro,
          start: 'top 60%',
          end: 'top 20%',
          scrub: true,
        },
      });
    }

    return stopMobileScroll;
  });

  if (flightScene) {
    media.add({
      all: 'all',
      motion: '(prefers-reduced-motion: no-preference)',
    }, ({ conditions }) => initHomeFlightScene(flightScene, Boolean(conditions?.motion)));
  }

  return () => media.revert();
}

function initMobileHomeHeroScroll(hero: HTMLElement, stage: HTMLElement, content: HTMLElement) {
  const intro = content.querySelector<HTMLElement>('.home-hero__intro');
  const highlightsWindow = content.querySelector<HTMLElement>('[data-home-hero-highlights-window]');
  const highlights = highlightsWindow?.querySelector<HTMLElement>('.home-hero__highlights');
  const cards = [...content.querySelectorAll<HTMLElement>('[data-home-hero-highlight]')];
  const firstCard = cards[0];
  if (!intro || !highlightsWindow || !highlights || !firstCard) return;

  const mobileScrollAttribute = 'data-home-hero-mobile-scroll';
  hero.setAttribute(mobileScrollAttribute, '');

  const introExitStart = 0.32;
  const introExitEnd = 0.48;
  const highlightsMovementStart = 0.62;
  const exitHold = Number.parseFloat(getComputedStyle(hero).getPropertyValue('--mobile-hero-exit-hold')) || 0;
  const highlightStep = (1 - highlightsMovementStart) / Math.max(1, cards.length - 1);
  const scrollDistance = () => hero.offsetHeight - stage.offsetHeight;
  const introBottom = () => intro.offsetTop + intro.offsetHeight;
  const cardPosition = (card: HTMLElement) => highlightsWindow.offsetHeight - card.offsetTop - card.offsetHeight;

  gsap.set(cards, { autoAlpha: 0, y: 24 });

  const timeline = gsap.timeline({
    defaults: { ease: 'power2.out' },
    scrollTrigger: {
      trigger: hero,
      start: 'top top',
      end: () => `+=${scrollDistance()}`,
      scrub: true,
      invalidateOnRefresh: true,
    },
  });

  timeline
    .to(stage, { '--home-hero-scrim-opacity': 1, duration: 0.2 }, 0.04)
    .to(hero.querySelectorAll('[data-home-hero-scroll-cue]'), {
      autoAlpha: 0, y: -48, duration: 0.1, ease: 'power2.in',
    }, 0)
    .from(content.querySelectorAll('[data-home-hero-copy]'), { autoAlpha: 0, duration: 0.18 }, 0.06)
    .to(intro, {
      y: () => -introBottom(), duration: introExitEnd - introExitStart, ease: 'none',
    }, introExitStart)
    .set(intro, { visibility: 'hidden' }, introExitEnd)
    .set(highlights, { y: () => Math.max(0, cardPosition(firstCard)) }, 0)
    .to(firstCard, { autoAlpha: 1, y: 0, duration: 0.08 }, introExitEnd + 0.015)
    .to({}, { duration: 1 + exitHold - highlightsMovementStart }, highlightsMovementStart);

  cards.slice(1).forEach((card, index) => {
    const start = highlightsMovementStart + index * highlightStep;
    const movementDuration = highlightStep * 0.55;
    const entranceDuration = index === cards.length - 2 ? highlightStep - movementDuration : highlightStep * 0.25;
    timeline
      .to(highlights, { y: () => cardPosition(card), duration: movementDuration, ease: 'none' }, start)
      .to(card, { autoAlpha: 1, y: 0, duration: entranceDuration }, start + movementDuration);
  });

  return () => hero.removeAttribute(mobileScrollAttribute);
}

function initHomeFlightScene(scene: HTMLElement, animate: boolean) {
  const stage = scene.querySelector<HTMLElement>('[data-home-flight-scene-stage]');
  if (!stage) return;
  const progress = stage.querySelector<HTMLElement>('[data-home-flight-progress]');

  const visibleAttribute = 'data-home-flight-route-visible';
  const pointEntrance = { autoAlpha: 1, y: 0, duration: 0.35, ease: 'power2.out' };
  const routes = [...stage.querySelectorAll<HTMLElement>('[data-home-showcase]')].flatMap((panel) => {
    const routeStage = panel.querySelector<HTMLElement>('[data-home-showcase-stage]');
    const origin = panel.querySelector<HTMLElement>('[data-home-flight-origin]');
    const destination = panel.querySelector<HTMLElement>('[data-home-flight-destination]');
    const map = panel.querySelector<HTMLElement>('.home-flight-route__map');
    const phone = panel.querySelector<HTMLElement>('.home-flight-route__phone');
    if (!routeStage || !origin || !destination || !map || !phone) return [];

    const drawing = animate ? gsap.timeline({ paused: true })
      .to(origin, { ...pointEntrance }, 0)
      .to(routeStage, { '--home-flight-route-progress': 1, duration:1.2, ease: 'power2.inOut'}, 0)
      .to(destination, { ...pointEntrance }) : undefined;

    return [{ panel, map, phone, drawing }];
  });
  if (!routes.length) return;

  scene.style.setProperty('--home-flight-route-count', String(routes.length));
  scene.setAttribute('data-home-flight-scene-ready', '');
  scene.toggleAttribute('data-home-flight-scene-animated', animate);

  let activeIndex = 0;
  let transition: gsap.core.Timeline | undefined;
  routes.forEach(({ panel, map, phone }, index) => {
    panel.inert = index !== activeIndex;
    gsap.set([map, phone], { autoAlpha: index === activeIndex ? 1 : 0 });
  });

  const positionProgress = () => {
    if (!progress) return;
    const phone = routes[activeIndex].phone;
    const phoneBounds = phone.getBoundingClientRect();
    const stageBounds = stage.getBoundingClientRect();
    const slide = Number.parseFloat(getComputedStyle(phone).getPropertyValue('--phone-slide')) || 0;
    const center = phoneBounds.top - stageBounds.top + phoneBounds.height / 2 - slide;
    progress.style.setProperty('--flight-progress-phone-left', `${phoneBounds.left - stageBounds.left}px`);
    progress.style.setProperty('--flight-progress-center', `${center}px`);
  };

  const progressObserver = progress ? new ResizeObserver(positionProgress) : undefined;
  progressObserver?.observe(stage);
  routes.forEach(({ phone }) => progressObserver?.observe(phone));
  positionProgress();

  function resetDrawing({ panel, drawing }: (typeof routes)[number]) {
    panel.removeAttribute(visibleAttribute);
    drawing?.pause(0);
  }

  function playDrawing({ panel, drawing }: (typeof routes)[number]) {
    if (!drawing || panel.hasAttribute(visibleAttribute)) return;
    panel.setAttribute(visibleAttribute, '');
    drawing.play();
  }

  function switchRoute(index: number, withTransition: boolean) {
    transition?.progress(1).kill();
    transition = undefined;

    const outgoing = routes[activeIndex];
    const incoming = routes[index];
    activeIndex = index;
    positionProgress();
    outgoing.panel.inert = true;
    incoming.panel.inert = false;

    gsap.set(outgoing.panel, { zIndex: 0 });
    gsap.set(incoming.panel, { zIndex: 1 });

    if (!withTransition) {
      gsap.set([outgoing.map, outgoing.phone], { autoAlpha: 0 });
      gsap.set(incoming.map, { autoAlpha: 1 });
      gsap.set(incoming.phone, { autoAlpha: 1, '--phone-slide': '0px' });
      resetDrawing(outgoing);
      return;
    }

    const mapExit = { duration: 0.3, ease: 'power2.in' };
    const mapEntrance = { duration: 0.3, ease: 'power2.out' };
    const phoneExit = { duration: 0.28, ease: 'power2.in' };
    const phoneEntrance = { duration: 0.36, ease: 'power2.out' };
    const phoneExitStart = mapExit.duration;
    const mapEntranceStart = phoneExitStart + 0.1;
    const phoneEntranceStart = mapEntranceStart + mapEntrance.duration;

    transition = gsap.timeline()
      .to(outgoing.map, { ...mapExit, autoAlpha: 0, onComplete: () => resetDrawing(outgoing) }, 0)
      .to(outgoing.phone, { ...phoneExit, autoAlpha: 0, '--phone-slide': '-32px' }, phoneExitStart)
      .fromTo(incoming.map, { autoAlpha: 0 }, { ...mapEntrance, autoAlpha: 1 }, mapEntranceStart)
      .fromTo(incoming.phone, { autoAlpha: 0, '--phone-slide': '32px' }, {
        ...phoneEntrance,
        autoAlpha: 1,
        '--phone-slide': '0px',
        onStart: () => playDrawing(incoming),
      }, phoneEntranceStart);
  }

  function updateRoute(trigger: ScrollTrigger, transitionOnChange = true) {
    if (progress) {
      progress.style.setProperty('--flight-progress', String(trigger.progress));
      progress.setAttribute('aria-valuenow', String(Math.round(trigger.progress * 100)));
    }

    const index = Math.min(Math.floor(trigger.progress * routes.length), routes.length - 1);
    if (index !== activeIndex) {
      switchRoute(index, animate && trigger.isActive && transitionOnChange);
    }

    if (trigger.isActive && (!transition || transition.progress() === 1)) {
      playDrawing(routes[activeIndex]);
    }
  }

  function resetOutsideViewport({ isActive }: ScrollTrigger) {
    if (isActive) return;
    transition?.progress(1).kill();
    transition = undefined;
    resetDrawing(routes[activeIndex]);
  }

  ScrollTrigger.create({
    trigger: scene,
    start: 'top bottom',
    end: 'bottom top',
    onToggle: resetOutsideViewport,
    onRefresh: resetOutsideViewport,
  });

  ScrollTrigger.create({
    trigger: scene,
    start: 'top top',
    end: () => `+=${scene.offsetHeight - stage.offsetHeight}`,
    onUpdate: updateRoute,
    onRefresh: (trigger) => updateRoute(trigger, false),
  });

  return () => {
    transition?.kill();
    progressObserver?.disconnect();
    progress?.style.removeProperty('--flight-progress');
    progress?.style.removeProperty('--flight-progress-phone-left');
    progress?.style.removeProperty('--flight-progress-center');
    progress?.setAttribute('aria-valuenow', '0');
    scene.removeAttribute('data-home-flight-scene-ready');
    scene.removeAttribute('data-home-flight-scene-animated');
    scene.style.removeProperty('--home-flight-route-count');
    routes.forEach(({ panel }) => {
      panel.inert = false;
      panel.removeAttribute(visibleAttribute);
    });
  };
}

export function initScrollAnimations() {
  gsap.registerPlugin(ScrollTrigger);

  const media = gsap.matchMedia();

  media.add('(prefers-reduced-motion: no-preference)', () => {
    const heroVisual = document.querySelector<HTMLElement>('[data-scroll-hero]');
    const hero = heroVisual?.closest('section');

    if (hero) {
      gsap.to(heroVisual, {
        yPercent: -8,
        ease: 'none',
        scrollTrigger: {
          trigger: hero,
          start: 'top top',
          end: 'bottom top',
          scrub: true,
        },
      });
    }

    for (const element of document.querySelectorAll<HTMLElement>('[data-scroll-reveal]')) {
      gsap.from(element, {
        y: 28,
        autoAlpha: 0,
        duration: 0.7,
        ease: 'power2.out',
        scrollTrigger: {
          trigger: element,
          start: 'top 88%',
          once: true,
        },
      });
    }
  });
}
