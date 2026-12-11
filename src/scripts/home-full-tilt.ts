import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { fullTiltFrameUrl, fullTiltPhases, type FullTiltPhase } from '../config/home-full-tilt';

const playbackFps = 48;
const transitionIdleDelay = 240;
const [takeoff, transition, cruise] = fullTiltPhases;

type DecodedFrame = ImageBitmap | HTMLImageElement;

function releaseFrame(frame?: DecodedFrame) {
  if (frame && 'close' in frame) frame.close();
}

function createFrameCache(onReady: (url: string) => void) {
  const cache = new Map<string, DecodedFrame>();
  const compressed = new Map<string, Blob>();
  const pending = new Map<string, AbortController>();
  const unavailable = new Set<string>();
  let queue: string[] = [];

  async function decodeFrame(url: string, signal: AbortSignal) {
    let blob = compressed.get(url);
    if (!blob) {
      const response = await fetch(url, { signal });
      if (!response.ok) throw new Error(`Frame request failed: ${response.status}`);
      blob = await response.blob();
    }
    signal.throwIfAborted();
    compressed.delete(url);
    compressed.set(url, blob);
    if (compressed.size > 64) {
      const oldest = compressed.keys().next().value;
      if (oldest) compressed.delete(oldest);
    }
    if (typeof createImageBitmap === 'function') return createImageBitmap(blob);

    const image = new Image();
    const source = URL.createObjectURL(blob);
    try {
      image.src = source;
      await image.decode();
      return image;
    } finally {
      URL.revokeObjectURL(source);
    }
  }

  function fill() {
    while (pending.size < 5) {
      const url = queue.find((frame) => !cache.has(frame) && !pending.has(frame) && !unavailable.has(frame));
      if (!url) return;

      const controller = new AbortController();
      pending.set(url, controller);
      void decodeFrame(url, controller.signal).then((bitmap) => {
        if (controller.signal.aborted) {
          releaseFrame(bitmap);
          return;
        }
        cache.set(url, bitmap);
        if (cache.size > 12) {
          const oldest = cache.keys().next().value;
          if (oldest) {
            releaseFrame(cache.get(oldest));
            cache.delete(oldest);
          }
        }
        onReady(url);
      }).catch(() => {
        if (!controller.signal.aborted) unavailable.add(url);
      }).finally(() => {
        if (pending.get(url) === controller) pending.delete(url);
        fill();
      });
    }
  }

  return {
    request(urls: string[]) {
      queue = urls;
      fill();
    },
    get(url: string) {
      const bitmap = cache.get(url);
      if (bitmap) {
        cache.delete(url);
        cache.set(url, bitmap);
      }
      return bitmap;
    },
    failed(url: string) {
      return unavailable.has(url);
    },
    clear() {
      queue = [];
      pending.forEach((controller) => controller.abort());
      pending.clear();
      cache.forEach(releaseFrame);
      cache.clear();
      compressed.clear();
      unavailable.clear();
    },
  };
}

function upcomingFrames(phase: FullTiltPhase, index: number, direction: number, count: number) {
  return Array.from({ length: count }, (_, offset) => index + offset * direction)
    .map((frame) => phase === transition ? frame : frame % phase.frameCount)
    .filter((frame) => frame >= 0 && frame < phase.frameCount)
    .map((frame) => fullTiltFrameUrl(phase, frame));
}

export function initFullTilt(section: HTMLElement) {
  const chapter = section.querySelector<HTMLElement>('[data-full-tilt-chapter]');
  const stage = section.querySelector<HTMLElement>('[data-full-tilt-stage]');
  const media = section.querySelector<HTMLElement>('[data-full-tilt-media]');
  const poster = section.querySelector<HTMLImageElement>('[data-full-tilt-poster]');
  const canvas = section.querySelector<HTMLCanvasElement>('[data-full-tilt-canvas]');
  const caption = section.querySelector<HTMLElement>('[data-full-tilt-caption]');
  const count = section.querySelector<HTMLElement>('[data-full-tilt-count]');
  const title = section.querySelector<HTMLElement>('[data-full-tilt-title]');
  const description = section.querySelector<HTMLElement>('[data-full-tilt-description]');
  const controls = section.querySelector<HTMLElement>('[data-full-tilt-controls]');
  const steps = [...section.querySelectorAll<HTMLButtonElement>('[data-full-tilt-step]')];
  if (!chapter || !stage || !media || !poster || !canvas || !caption || !count || !title || !description || !controls) return;

  const showPhase = (index: number) => {
    const phase = fullTiltPhases[index];
    count.textContent = `阶段 ${String(index + 1).padStart(2, '0')} / 03`;
    title.textContent = phase.title;
    description.textContent = phase.description;
    steps.forEach((button, step) => {
      if (step === index) button.setAttribute('aria-current', 'step');
      else button.removeAttribute('aria-current');
      button.toggleAttribute('data-complete', step < index);
    });
  };

  function bindSteps(select: (index: number) => void) {
    const events = new AbortController();
    steps.forEach((button, index) => {
      button.disabled = false;
      button.addEventListener('click', () => select(index), { signal: events.signal });
    });
    return () => events.abort();
  }

  const context = canvas.getContext('2d');
  gsap.registerPlugin(ScrollTrigger);
  const motion = gsap.matchMedia();

  motion.add({ always: 'all', animate: '(prefers-reduced-motion: no-preference)' }, ({ conditions }) => {
    showPhase(0);
    poster.src = fullTiltFrameUrl(takeoff, 0);

    if (!conditions?.animate || !context) {
      return bindSteps((index) => {
        showPhase(index);
        poster.src = fullTiltFrameUrl(fullTiltPhases[index], 0);
        section.style.setProperty('--full-tilt-progress', String(index / 2));
      });
    }

    section.setAttribute('data-full-tilt-animated', '');
    gsap.set([media, controls, caption], { autoAlpha: 0 });

    const flightScenes = section.closest<HTMLElement>('[data-home-flight-scenes]');
    const flightScene = flightScenes?.querySelector<HTMLElement>('[data-home-flight-scene]');
    if (flightScenes && flightScene) {
      const updatePalette = ({ progress }: ScrollTrigger) => {
        flightScenes.toggleAttribute('data-home-flight-dark', progress >= 0.25);
      };

      gsap.fromTo(flightScenes, { '--home-flight-background-progress': 0 }, {
        '--home-flight-background-progress': 1,
        ease: 'none',
        scrollTrigger: {
          trigger: section,
          start: 'top 50%',
          endTrigger: flightScene,
          end: 'bottom top',
          scrub: true,
          onUpdate: updatePalette,
          onRefresh: updatePalette,
        },
      });
    }

    let phaseIndex = 0;
    let progress = 0;
    let visible = false;
    let mediaShown = false;
    let desired = '';
    let drawn = '';
    let frame = 0;
    let nextFrameTime = 0;
    let playback = 0;
    let captionTween: gsap.core.Tween | undefined;
    let transitionTop = 0;
    let transitionBottom = 0;
    let autoScrollDirection = 1;
    let autoScrollRequested = false;
    let idleTimer = 0;
    let autoScrollFrame = 0;
    let nextAutoFrameTime = 0;

    const frames = createFrameCache((url) => {
      if (visible && url === desired) draw(url);
    });

    const draw = (url: string) => {
      const bitmap = frames.get(url);
      if (!bitmap) return false;
      if (drawn !== url) {
        context.clearRect(0, 0, canvas.width, canvas.height);
        context.drawImage(bitmap, 0, 0);
        media.setAttribute('data-full-tilt-frame-ready', '');
        drawn = url;
      }
      return true;
    };

    function bufferFrames(phase: FullTiltPhase, index: number, direction: number, buffer: number) {
      const urls = upcomingFrames(phase, index, direction, buffer);
      if (phase === takeoff) urls.push(fullTiltFrameUrl(transition, 0));
      if (phase === transition) urls.push(fullTiltFrameUrl(direction > 0 ? cruise : takeoff, 0));
      frames.request(urls);
    }

    function request(phase: FullTiltPhase, index: number, direction: number, buffer: number) {
      desired = fullTiltFrameUrl(phase, index);
      bufferFrames(phase, index, direction, buffer);
    }

    function playFrame(now: number) {
      playback = 0;
      const phase = fullTiltPhases[phaseIndex];
      if (!visible || !mediaShown || phase === transition) return;
      if (now >= nextFrameTime) {
        request(phase, frame, 1, 9);
        if (draw(desired) || frames.failed(desired)) {
          frame = (frame + 1) % phase.frameCount;
          nextFrameTime += 1000 / playbackFps;
          if (nextFrameTime < now) nextFrameTime = now + 1000 / playbackFps;
        }
      }
      playback = requestAnimationFrame(playFrame);
    }

    function showCaption() {
      captionTween?.kill();
      captionTween = gsap.fromTo(caption,
        { autoAlpha: 0, y: 48 },
        { autoAlpha: 1, y: 0, duration: 0.75, ease: 'power2.out' },
      );
    }

    function transitionFrameAt(position: number) {
      const localProgress = (position - transitionTop) / Math.max(1, transitionBottom - transitionTop);
      return Math.round((transition.frameCount - 1) * gsap.utils.clamp(0, 1, localProgress));
    }

    function updateFrames(direction: number) {
      if (!visible) return;
      const phase = fullTiltPhases[phaseIndex];
      if (phase === transition) {
        request(phase, transitionFrameAt(window.scrollY), direction, 6);
        draw(desired);
      } else if (mediaShown && !playback) {
        nextFrameTime = performance.now();
        playback = requestAnimationFrame(playFrame);
      } else if (!mediaShown) {
        request(phase, 0, 1, 9);
        draw(desired);
      }
    }

    function stopAutoScroll() {
      window.clearTimeout(idleTimer);
      cancelAnimationFrame(autoScrollFrame);
      idleTimer = 0;
      autoScrollFrame = 0;
    }

    function cancelAutoScroll() {
      autoScrollRequested = false;
      stopAutoScroll();
    }

    function canAutoScroll() {
      return autoScrollRequested && visible && mediaShown && phaseIndex === 1 && !document.hidden;
    }

    function advanceTransition(now: number) {
      const position = Math.round(window.scrollY);
      const edge = autoScrollDirection > 0 ? transitionBottom : transitionTop;
      if (!canAutoScroll() || position < transitionTop || position > transitionBottom) {
        cancelAutoScroll();
        return;
      }

      if (now >= nextAutoFrameTime) {
        if (position === edge) {
          const index = transitionFrameAt(edge);
          const url = fullTiltFrameUrl(transition, index);
          if (drawn !== url && !frames.failed(url)) {
            request(transition, index, autoScrollDirection, 1);
            draw(desired);
            autoScrollFrame = requestAnimationFrame(advanceTransition);
            return;
          }

          const nextPhasePosition = edge + autoScrollDirection;
          cancelAutoScroll();
          window.scrollTo({ top: nextPhasePosition, behavior: 'instant' });
          return;
        }

        const last = transition.frameCount - 1;
        const next = gsap.utils.clamp(0, last, transitionFrameAt(position) + autoScrollDirection);
        const framePosition = Math.round(transitionTop + next / last * (transitionBottom - transitionTop));
        const target = autoScrollDirection > 0
          ? Math.min(edge, Math.max(position + 1, framePosition))
          : Math.max(edge, Math.min(position - 1, framePosition));
        const targetFrame = transitionFrameAt(target);
        const url = fullTiltFrameUrl(transition, targetFrame);

        // Keep the page and image on the same frame while the next image is downloading.
        bufferFrames(transition, targetFrame, autoScrollDirection, 9);
        if (frames.get(url) || frames.failed(url)) {
          window.scrollTo({ top: target, behavior: 'instant' });
          nextAutoFrameTime += 1000 / playbackFps;
          if (nextAutoFrameTime < now) nextAutoFrameTime = now + 1000 / playbackFps;
        }
      }

      autoScrollFrame = requestAnimationFrame(advanceTransition);
    }

    function scheduleAutoScroll() {
      if (autoScrollFrame || !canAutoScroll()) return;
      window.clearTimeout(idleTimer);
      idleTimer = window.setTimeout(() => {
        if (!canAutoScroll()) return;
        nextAutoFrameTime = performance.now();
        autoScrollFrame = requestAnimationFrame(advanceTransition);
      }, transitionIdleDelay);
    }

    function requestAutoScroll(direction: number) {
      stopAutoScroll();
      autoScrollRequested = true;
      autoScrollDirection = direction;
      scheduleAutoScroll();
    }

    function handleWheel(event: WheelEvent) {
      if (event.ctrlKey || event.deltaY === 0 || Math.abs(event.deltaY) < Math.abs(event.deltaX)) return;
      requestAutoScroll(Math.sign(event.deltaY));
    }

    const entrance = gsap.timeline({ paused: true })
      .to([media, controls], { autoAlpha: 1, duration: 0.45, ease: 'power2.out' })
      .call(() => {
        if (!visible) return;
        mediaShown = true;
        showCaption();
        updateFrames(1);
        scheduleAutoScroll();
      });

    function updatePhase(trigger: ScrollTrigger) {
      const travel = trigger.end - trigger.start;
      transitionTop = Math.ceil(trigger.start + travel * transition.start);
      transitionBottom = Math.ceil(trigger.start + travel * cruise.start) - 1;
      progress = trigger.progress;
      const index = progress >= cruise.start ? 2 : progress >= transition.start ? 1 : 0;
      const trackProgress = progress < transition.start
        ? progress / transition.start / 2
        : 0.5 + 0.5 * gsap.utils.clamp(0, 1, (progress - transition.start) / (cruise.start - transition.start));
      section.style.setProperty('--full-tilt-progress', String(trackProgress));

      if (index !== phaseIndex) {
        cancelAnimationFrame(playback);
        playback = 0;
        frame = 0;
        phaseIndex = index;
        showPhase(index);
        if (visible && mediaShown) showCaption();
      }

      updateFrames(trigger.direction);
      scheduleAutoScroll();
    }

    const scroll = ScrollTrigger.create({
      trigger: chapter,
      start: 'bottom top',
      end: () => `+=${section.offsetHeight - chapter.offsetHeight - stage.offsetHeight}`,
      onUpdate: updatePhase,
      onRefresh: updatePhase,
    });

    function syncVisibility(trigger: ScrollTrigger) {
      if (trigger.isActive === visible) return;
      visible = trigger.isActive;
      if (visible) {
        updatePhase(scroll);
        entrance.restart();
      } else {
        cancelAutoScroll();
        cancelAnimationFrame(playback);
        playback = 0;
        frame = 0;
        mediaShown = false;
        entrance.pause(0, true);
        captionTween?.kill();
        gsap.set(caption, { autoAlpha: 0 });
        frames.clear();
        drawn = '';
        media!.removeAttribute('data-full-tilt-frame-ready');
      }
    }

    ScrollTrigger.create({
      trigger: chapter,
      endTrigger: section,
      start: 'bottom 78%',
      end: 'bottom top',
      onToggle: syncVisibility,
      onRefresh: syncVisibility,
    });

    const warmup = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting && !visible) frames.request(upcomingFrames(takeoff, 0, 1, 9));
    }, { rootMargin: '900px 0px' });
    warmup.observe(section);

    const scrollEvents = new AbortController();
    const passive = { passive: true, signal: scrollEvents.signal };
    window.addEventListener('wheel', handleWheel, passive);
    window.addEventListener('keydown', cancelAutoScroll, passive);
    document.addEventListener('visibilitychange', cancelAutoScroll, passive);

    const unbindSteps = bindSteps((index) => {
      const phase = fullTiltPhases[index];
      if (phase === transition) requestAutoScroll(1);
      else cancelAutoScroll();
      const target = scroll.start + phase.start * (scroll.end - scroll.start);
      window.scrollTo({ top: Math.ceil(target), behavior: 'smooth' });
    });

    return () => {
      unbindSteps();
      scrollEvents.abort();
      cancelAutoScroll();
      warmup.disconnect();
      cancelAnimationFrame(playback);
      captionTween?.kill();
      frames.clear();
      flightScenes?.removeAttribute('data-home-flight-dark');
      section.removeAttribute('data-full-tilt-animated');
      section.style.removeProperty('--full-tilt-progress');
      media.removeAttribute('data-full-tilt-frame-ready');
      gsap.set(caption, { clearProps: 'opacity,visibility,transform' });
    };
  });

  return () => motion.revert();
}
