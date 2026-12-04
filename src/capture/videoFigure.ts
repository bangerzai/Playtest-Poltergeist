import { createFrameSeeker, readFrameCode, type SeekResult } from './frameSeek';
import type { VideoCapture } from './format';

export function videoFigure(capture: VideoCapture, label: string, shown: (result: SeekResult, requested: number) => void,
  failed: (message: string) => void) {
  const { width, height } = capture.size;
  const wrapper = document.createElement('div');
  wrapper.className = 'capture-video';
  wrapper.style.aspectRatio = width + ' / ' + height;
  // When the picture is scaled down, a device row at the wrapper's bottom edge can blend in the code row below the
  // picture. Clip the wrapper's last 2 CSS px as well, so no code-row pixel shows at any size or position.
  wrapper.style.clipPath = 'inset(0 0 2px 0)';
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.setAttribute('aria-label', label);
  // Hide the code rows plus one picture row: rounding and scaler blending must never show a code-row pixel.
  const hidden = Math.ceil((capture.video.codeRows + 1) / (height + capture.video.codeRows) * 1e6) / 1e4;
  video.style.clipPath = 'inset(0 0 ' + hidden + '% 0)';
  wrapper.append(video);
  const url = URL.createObjectURL(capture.blob);
  const lifetime = new AbortController();
  const signal = lifetime.signal;
  const strip = document.createElement('canvas');
  strip.width = width;
  strip.height = capture.video.codeRows;
  const ctx = strip.getContext('2d', { willReadFrequently: true })!;

  function until(event: string, ready: () => boolean, action?: () => void): Promise<void> {
    return new Promise((resolve, reject) => {
      function end(error?: Error) {
        clearTimeout(timeout);
        video.removeEventListener(event, check);
        video.removeEventListener('error', bad);
        signal.removeEventListener('abort', bad);
        if (error) reject(error);
        else resolve();
      }
      const check = () => { if (ready()) end(); };
      const bad = () => end(new Error(video.error?.message || 'The video could not be read.'));
      const timeout = setTimeout(bad, 30000);
      video.addEventListener(event, check);
      video.addEventListener('error', bad);
      signal.addEventListener('abort', bad);
      if (video.error || signal.aborted) { bad(); return; }
      try { if (action) action(); else check(); }
      catch { bad(); }
    });
  }

  video.src = url;
  const ready = (async () => {
    await until('loadedmetadata', () => video.readyState >= 1);
    if (video.videoWidth !== width || video.videoHeight !== height + strip.height)
      throw new Error('The video dimensions differ from the capture.');
    if (!Number.isFinite(video.duration)) {
      await until('durationchange', () => Number.isFinite(video.duration), () => { video.currentTime = 1e101; });
    }
  })();
  // `seeked` can fire before the new frame can be drawn, and reading then returns the old picture. So also wait
  // for a frame near the target to be presented, or 120 ms when none is (a seek within the frame already shown).
  type FrameCallback = (now: number, metadata: { mediaTime: number }) => void;
  const onVideoFrame = (video as unknown as { requestVideoFrameCallback?: (callback: FrameCallback) => number })
    .requestVideoFrameCallback?.bind(video);
  function presented(target: number): Promise<void> {
    return new Promise(resolve => {
      const timer = setTimeout(resolve, 120);
      if (!onVideoFrame) return;
      const check: FrameCallback = (_now, metadata) => {
        if (signal.aborted) return;
        if (Math.abs(metadata.mediaTime - target) <= 0.25) { clearTimeout(timer); resolve(); } else onVideoFrame(check);
      };
      onVideoFrame(check);
    });
  }

  const show = createFrameSeeker(capture.frames, async seconds => {
    await ready;
    const target = Math.max(0, Math.min(seconds, video.duration));
    const drawn = presented(target);
    await until('seeked', () => !video.seeking, () => { video.currentTime = target; });
    await drawn;
  }, () => {
    ctx.drawImage(video, 0, height, width, strip.height, 0, 0, width, strip.height);
    return readFrameCode(ctx.getImageData(0, 0, width, strip.height).data, width);
  }, shown);
  let last = -1;
  return {
    wrapper,
    show(index: number) {
      if (index === last) return;
      last = index;
      void show(index).catch(err => {
        if (!signal.aborted) failed('I cannot show this video frame. ' + err.message);
      });
    },
    image() {
      if (video.seeking || video.readyState < 2) return null;
      const picture = document.createElement('canvas');
      picture.width = width;
      picture.height = height;
      picture.getContext('2d')!.drawImage(video, 0, 0, width, height, 0, 0, width, height);
      return picture.toDataURL('image/jpeg');
    },
    destroy() {
      lifetime.abort();
      video.removeAttribute('src');
      video.load();
      wrapper.remove();
      URL.revokeObjectURL(url);
    },
  };
}
