const standardOutput = { width: 1920, height: 1080 };
const highOutput = { width: 3840, height: 2160 };
const playbackSampleDuration = 2000;

const vertexSource = `
  attribute vec2 aPosition;
  varying vec2 vUv;

  void main() {
    vUv = (aPosition + 1.0) * 0.5;
    gl_Position = vec4(aPosition, 0.0, 1.0);
  }
`;

const videoSamplingSource = `
  uniform sampler2D uVideo;
  uniform vec2 uCrop;

  vec2 videoUv() {
    // Video uploads start at the top row. Rendered textures use WebGL coordinates.
    return (vec2(vUv.x, 1.0 - vUv.y) - 0.5) * uCrop + 0.5;
  }
`;

const radiusSource = `
  uniform float uMaxRadius;

  float blurRadius() {
    const float blurStart = 0.2;
    float y = 1.0 - vUv.y;
    return clamp((y - blurStart) / (1.0 - blurStart), 0.0, 1.0) * uMaxRadius;
  }
`;

const downsampleSource = `
  precision highp float;
  varying vec2 vUv;
  ${videoSamplingSource}
  uniform vec2 uFootprint;
  uniform vec2 uSampleCount;

  void main() {
    vec2 uv = videoUv();
    vec2 stepSize = uFootprint / uSampleCount;
    vec3 color = vec3(0.0);

    // Sample across the output pixel footprint before applying the Gaussian passes.
    for (int row = 0; row < 4; row++) {
      if (float(row) >= uSampleCount.y) break;
      for (int column = 0; column < 4; column++) {
        if (float(column) >= uSampleCount.x) break;
        vec2 offset = (vec2(float(column), float(row)) + 0.5) * stepSize - 0.5 * uFootprint;
        color += texture2D(uVideo, uv + offset).rgb;
      }
    }

    gl_FragColor = vec4(color / (uSampleCount.x * uSampleCount.y), 1.0);
  }
`;

const blurSource = `
  precision highp float;
  varying vec2 vUv;
  ${radiusSource}
  uniform sampler2D uSource;
  uniform vec2 uTexel;
  uniform float uTexelsPerPixel;

  void main() {
    float sigma = max(blurRadius() * uTexelsPerPixel, 0.25);
    float ratio = exp(-0.5 / (sigma * sigma));
    float ratioStep = ratio * ratio;
    float lastWeight = 1.0;
    vec3 color = texture2D(uSource, vUv).rgb;
    float totalWeight = 1.0;

    // Linear sampling combines adjacent Gaussian weights in one texture lookup.
    for (int i = 1; i <= 13; i += 2) {
      float firstWeight = lastWeight * ratio;
      ratio *= ratioStep;
      float secondWeight = firstWeight * ratio;
      ratio *= ratioStep;
      lastWeight = secondWeight;

      float weight = firstWeight + secondWeight;
      if (weight <= 0.0001) break;

      vec2 offset = uTexel * (float(i) + secondWeight / weight);
      color += (texture2D(uSource, vUv - offset).rgb + texture2D(uSource, vUv + offset).rgb) * weight;
      totalWeight += 2.0 * weight;
    }

    gl_FragColor = vec4(color / totalWeight, 1.0);
  }
`;

const compositeSource = `
  precision highp float;
  varying vec2 vUv;
  ${videoSamplingSource}
  ${radiusSource}
  uniform sampler2D uBlur;
  uniform float uTexelsPerPixel;

  void main() {
    float coverage = smoothstep(0.5, 1.5, blurRadius() * uTexelsPerPixel);
    if (coverage == 0.0) {
      gl_FragColor = vec4(texture2D(uVideo, videoUv()).rgb, 1.0);
    } else if (coverage == 1.0) {
      gl_FragColor = vec4(texture2D(uBlur, vUv).rgb, 1.0);
    } else {
      vec3 clear = texture2D(uVideo, videoUv()).rgb;
      vec3 blurred = texture2D(uBlur, vUv).rgb;
      gl_FragColor = vec4(mix(clear, blurred, coverage), 1.0);
    }
  }
`;

function compileShader(gl: WebGLRenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) return null;

  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
  gl.deleteShader(shader);
  return null;
}

function createProgram(gl: WebGLRenderingContext, vertex: WebGLShader, source: string) {
  const fragment = compileShader(gl, gl.FRAGMENT_SHADER, source);
  if (!fragment) return null;

  const program = gl.createProgram();
  if (program) {
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.bindAttribLocation(program, 0, 'aPosition');
    gl.linkProgram(program);
  }

  gl.deleteShader(fragment);
  if (program && gl.getProgramParameter(program, gl.LINK_STATUS)) return program;
  gl.deleteProgram(program);
  return null;
}

function createTexture(gl: WebGLRenderingContext) {
  const texture = gl.createTexture();
  if (!texture) return null;

  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return texture;
}

function createBlurRenderer(canvas: HTMLCanvasElement, requireHardware: boolean) {
  const gl = canvas.getContext('webgl', {
    alpha: false,
    antialias: false,
    failIfMajorPerformanceCaveat: requireHardware,
    preserveDrawingBuffer: true,
  });
  if (!gl) return;

  const vertex = compileShader(gl, gl.VERTEX_SHADER, vertexSource);
  const downsample = vertex && createProgram(gl, vertex, downsampleSource);
  const blur = vertex && createProgram(gl, vertex, blurSource);
  const composite = vertex && createProgram(gl, vertex, compositeSource);
  gl.deleteShader(vertex);

  const vertices = gl.createBuffer();
  const videoTexture = createTexture(gl);
  const blurTexture = createTexture(gl);
  const horizontalTexture = createTexture(gl);
  const framebuffer = gl.createFramebuffer();

  const dispose = () => {
    gl.deleteProgram(downsample);
    gl.deleteProgram(blur);
    gl.deleteProgram(composite);
    gl.deleteBuffer(vertices);
    gl.deleteTexture(videoTexture);
    gl.deleteTexture(blurTexture);
    gl.deleteTexture(horizontalTexture);
    gl.deleteFramebuffer(framebuffer);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  };

  if (!downsample || !blur || !composite || !vertices ||
      !videoTexture || !blurTexture || !horizontalTexture || !framebuffer) {
    dispose();
    return;
  }

  gl.bindBuffer(gl.ARRAY_BUFFER, vertices);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  const downsampleCrop = gl.getUniformLocation(downsample, 'uCrop');
  const footprint = gl.getUniformLocation(downsample, 'uFootprint');
  const sampleCount = gl.getUniformLocation(downsample, 'uSampleCount');
  const blurTexel = gl.getUniformLocation(blur, 'uTexel');
  const blurScale = gl.getUniformLocation(blur, 'uTexelsPerPixel');
  const blurRadius = gl.getUniformLocation(blur, 'uMaxRadius');
  const compositeCrop = gl.getUniformLocation(composite, 'uCrop');
  const compositeScale = gl.getUniformLocation(composite, 'uTexelsPerPixel');
  const compositeRadius = gl.getUniformLocation(composite, 'uMaxRadius');

  gl.useProgram(composite);
  gl.uniform1i(gl.getUniformLocation(composite, 'uBlur'), 1);
  const maxTextureSize = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
  const [maxViewportWidth, maxViewportHeight] = gl.getParameter(gl.MAX_VIEWPORT_DIMS) as Int32Array;
  const maxRenderbufferSize = gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) as number;

  let uploadedFrame = -1;
  let sourceWidth = 0;
  let sourceHeight = 0;
  let blurWidth = 0;
  let blurHeight = 0;

  const draw = (
    video: HTMLVideoElement,
    width: number,
    height: number,
    strength: number,
    videoFrame: number,
    outputLimit: typeof standardOutput,
  ) => {
    const { videoWidth, videoHeight } = video;
    if (gl.isContextLost() || !videoWidth || !videoHeight || Math.max(videoWidth, videoHeight) > maxTextureSize) {
      return false;
    }

    const aspect = (width / height) / (videoWidth / videoHeight);
    const cropX = Math.min(1, aspect);
    const cropY = Math.min(1, 1 / aspect);
    const cropWidth = cropX * videoWidth;
    const cropHeight = cropY * videoHeight;
    const outputScale = Math.min(
      window.devicePixelRatio,
      cropWidth / width,
      cropHeight / height,
      Math.min(outputLimit.width, maxViewportWidth, maxRenderbufferSize) / width,
      Math.min(outputLimit.height, maxViewportHeight, maxRenderbufferSize) / height,
    );
    const outputWidth = Math.max(1, Math.round(width * outputScale));
    const outputHeight = Math.max(1, Math.round(height * outputScale));

    if (canvas.width !== outputWidth) canvas.width = outputWidth;
    if (canvas.height !== outputHeight) canvas.height = outputHeight;

    const scale = Math.min(1 / 4.5, 320 / width, 180 / height);
    const pixelWidth = Math.max(1, Math.round(width * scale));
    const pixelHeight = Math.max(1, Math.round(height * scale));

    gl.activeTexture(gl.TEXTURE0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    if (blurWidth !== pixelWidth || blurHeight !== pixelHeight) {
      blurWidth = pixelWidth;
      blurHeight = pixelHeight;
      for (const texture of [blurTexture, horizontalTexture]) {
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, blurWidth, blurHeight, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
        if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) return false;
      }
    }

    gl.bindTexture(gl.TEXTURE_2D, videoTexture);
    if (sourceWidth !== videoWidth || sourceHeight !== videoHeight) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
      sourceWidth = videoWidth;
      sourceHeight = videoHeight;
      uploadedFrame = videoFrame;
    } else if (uploadedFrame !== videoFrame) {
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, video);
      uploadedFrame = videoFrame;
    }

    gl.useProgram(downsample);
    gl.viewport(0, 0, blurWidth, blurHeight);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, blurTexture, 0);
    gl.uniform2f(downsampleCrop, cropX, cropY);
    gl.uniform2f(footprint, cropX / blurWidth, cropY / blurHeight);
    gl.uniform2f(sampleCount,
      Math.min(4, Math.ceil(cropWidth / blurWidth / 2)),
      Math.min(4, Math.ceil(cropHeight / blurHeight / 2)),
    );
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    const radius = 16 * strength;
    gl.useProgram(blur);
    gl.uniform1f(blurRadius, radius);

    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, horizontalTexture, 0);
    gl.bindTexture(gl.TEXTURE_2D, blurTexture);
    gl.uniform2f(blurTexel, 1 / blurWidth, 0);
    gl.uniform1f(blurScale, blurWidth / width);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, blurTexture, 0);
    gl.bindTexture(gl.TEXTURE_2D, horizontalTexture);
    gl.uniform2f(blurTexel, 0, 1 / blurHeight);
    gl.uniform1f(blurScale, blurHeight / height);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    // Composite the unfiltered and blurred pixels into the same opaque output frame.
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, outputWidth, outputHeight);
    gl.useProgram(composite);
    gl.uniform2f(compositeCrop, cropX, cropY);
    gl.uniform1f(compositeScale, blurHeight / height);
    gl.uniform1f(compositeRadius, radius);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, blurTexture);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, videoTexture);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return true;
  };

  return { draw, dispose };
}

export function initHomeHeroBlur(hero: HTMLElement) {
  const stage = hero.querySelector<HTMLElement>('[data-home-hero-stage]');
  const video = hero.querySelector('video');
  const canvas = hero.querySelector<HTMLCanvasElement>('[data-home-hero-blur]');
  if (!stage || !video || !canvas) return;

  let frame = 0;
  let videoFrameRequest = 0;
  let videoFrame = 0;
  let width = stage.clientWidth;
  let height = stage.clientHeight;
  let renderer: ReturnType<typeof createBlurRenderer>;
  let visible = false;
  let unavailable = false;
  let resized = true;
  let previousVideoFrame = -1;
  let previousStrength = -1;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const tracksPresentedFrames = typeof video.requestVideoFrameCallback === 'function';
  let outputLimit = stage.dataset.blurResolution === '4k' && tracksPresentedFrames ? highOutput : standardOutput;
  let playbackSample: {
    time: number;
    frames: number;
    presentedFrames: number;
    quality: VideoPlaybackQuality;
  } | undefined;

  const resetPlaybackSample = () => {
    playbackSample = undefined;
  };

  const stopDrawing = () => {
    resetPlaybackSample();
    cancelAnimationFrame(frame);
    frame = 0;
    if (videoFrameRequest) {
      video.cancelVideoFrameCallback(videoFrameRequest);
      videoFrameRequest = 0;
    }
  };

  const useNativeVideo = () => {
    unavailable = true;
    stopDrawing();
    canvas.removeAttribute('data-rendering');
    renderer?.dispose();
    renderer = undefined;
  };

  const updateBlur = () => {
    const scrimOpacity = stage.style.getPropertyValue('--home-hero-scrim-opacity');
    const strength = scrimOpacity ? Number(scrimOpacity) : Number(reducedMotion.matches);

    if (!(strength > 0) || width <= 0 || height <= 0) {
      resetPlaybackSample();
      canvas.removeAttribute('data-rendering');
      return;
    }

    // Keep the last complete frame visible while the next video frame is unavailable.
    if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;

    const currentFrame = tracksPresentedFrames ? videoFrame : video.getVideoPlaybackQuality().totalVideoFrames;
    if (resized || currentFrame !== previousVideoFrame || strength !== previousStrength) {
      try {
        const highResolutionVideo = video.videoWidth * video.videoHeight > standardOutput.width * standardOutput.height;
        renderer ??= createBlurRenderer(canvas, highResolutionVideo);
        if (!renderer?.draw(video, width, height, strength, currentFrame, outputLimit)) {
          useNativeVideo();
          return;
        }
      } catch {
        useNativeVideo();
        return;
      }
      resized = false;
      previousVideoFrame = currentFrame;
      previousStrength = strength;
    }

    canvas.toggleAttribute('data-rendering', true);
  };

  const requestDraw = () => {
    if (!visible || unavailable || frame) return;

    frame = requestAnimationFrame(() => {
      frame = 0;
      updateBlur();
      if (!tracksPresentedFrames) requestDraw();
    });
  };

  const checkPlayback = (now: number, presentedFrames: number) => {
    if (!canvas.hasAttribute('data-rendering') || document.hidden || video.paused || video.seeking) {
      resetPlaybackSample();
      return;
    }

    const previous = playbackSample;
    const elapsed = previous ? now - previous.time : 0;
    if (previous && elapsed < playbackSampleDuration / 2) return;

    const quality = video.getVideoPlaybackQuality();
    if (!previous) {
      playbackSample = { time: now, frames: videoFrame, presentedFrames, quality };
      return;
    }

    const total = quality.totalVideoFrames - previous.quality.totalVideoFrames;
    const dropped = quality.droppedVideoFrames - previous.quality.droppedVideoFrames;
    const presented = presentedFrames - previous.presentedFrames;
    if (total < 12 && presented < 12) return;

    const missed = presented - (videoFrame - previous.frames);
    const loss = Math.max(dropped / Math.max(1, total), missed / Math.max(1, presented));
    if (elapsed < playbackSampleDuration && loss < 0.5) return;

    playbackSample = { time: now, frames: videoFrame, presentedFrames, quality };
    const aboveStandard = canvas.width > standardOutput.width || canvas.height > standardOutput.height;

    if (aboveStandard && loss >= 0.12) {
      outputLimit = standardOutput;
      resetPlaybackSample();
    } else if (!aboveStandard && loss >= 0.25) {
      useNativeVideo();
    }
  };

  const onVideoFrame: VideoFrameRequestCallback = (now, metadata) => {
    videoFrameRequest = 0;
    videoFrame++;
    updateBlur();
    if (!unavailable) checkPlayback(now, metadata.presentedFrames);
    if (!unavailable) videoFrameRequest = video.requestVideoFrameCallback(onVideoFrame);
  };

  const resize = new ResizeObserver(([entry]) => {
    width = entry.contentRect.width;
    height = entry.contentRect.height;
    resized = true;
    resetPlaybackSample();
    requestDraw();
  });
  resize.observe(stage);

  const style = new MutationObserver(requestDraw);
  style.observe(stage, { attributes: true, attributeFilter: ['style'] });
  reducedMotion.addEventListener('change', requestDraw);
  video.addEventListener('loadeddata', requestDraw);
  video.addEventListener('seeking', resetPlaybackSample);
  document.addEventListener('visibilitychange', resetPlaybackSample);

  const intersection = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (!visible) {
      stopDrawing();
      return;
    }

    if (tracksPresentedFrames && !videoFrameRequest && !unavailable) {
      videoFrame++;
      videoFrameRequest = video.requestVideoFrameCallback(onVideoFrame);
    }
    requestDraw();
  });
  intersection.observe(stage);

  return () => {
    stopDrawing();
    intersection.disconnect();
    resize.disconnect();
    style.disconnect();
    reducedMotion.removeEventListener('change', requestDraw);
    video.removeEventListener('loadeddata', requestDraw);
    video.removeEventListener('seeking', resetPlaybackSample);
    document.removeEventListener('visibilitychange', resetPlaybackSample);
    renderer?.dispose();
    canvas.removeAttribute('data-rendering');
  };
}
