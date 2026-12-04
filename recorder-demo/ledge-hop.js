export const build = new URLSearchParams(location.search).get('build') === 'b' ? 'b' : 'a';
// The one visible difference: build B's camera sits 80 px lower, so the landing is on screen at takeoff.
const other = build === 'b' ? 'a' : 'b';
document.getElementById('build-note').innerHTML =
  `This is build ${build.toUpperCase()} (camera ${build === 'b' ? 'lowered' : 'high'}). <a href="?build=${other}">Switch to build ${other.toUpperCase()}</a>.`;


const otherDemo = document.getElementById('other-demo');
otherDemo.href += '?build=' + build;

export function onStop({ reason, error }) {
  document.querySelector('#start').disabled = false;
  document.querySelector('#stop').disabled = true;
  document.querySelector('#save').disabled = false;
  document.querySelector('#status').textContent = error ?? (reason === 'time limit'
    ? 'Stopped at the time limit. Save capture to keep it.' : 'Stopped. Save capture to keep it.');
}

export function play(canvas, recorder, draw, cameraY) {
  const platforms = [{ x: 0, y: 200, w: 200 }, { x: 290, y: 300, w: 130 }];
  const keys = new Set();
  let pointerWalk = false, jumpQueued = false;
  let p;

  const status = document.getElementById('status');
  const buttons = { start: document.getElementById('start'), stop: document.getElementById('stop'), save: document.getElementById('save') };
  function reset() {
    p = { x: 40, y: 200, vx: 0, vy: 0, ground: true, w: 14, h: 22 };
  }

  function step(dt) {
    const walk = keys.has('ArrowRight') || keys.has('d') || keys.has('D') || pointerWalk;
    const back = keys.has('ArrowLeft') || keys.has('a') || keys.has('A');
    p.vx = (walk ? 120 : 0) - (back ? 120 : 0);
    if (jumpQueued && p.ground) {
      p.vy = -330; p.ground = false;
      canvas.dispatchEvent(new Event('takeoff'));
    }
    jumpQueued = false;
    p.vy += 900 * dt;
    const before = p.y;
    p.x = Math.max(0, Math.min(460, p.x + p.vx * dt));
    p.y += p.vy * dt;
    const wasGround = p.ground;
    p.ground = false;
    for (const s of platforms) {
      if (p.x + p.w > s.x && p.x < s.x + s.w && before <= s.y && p.y >= s.y && p.vy >= 0) {
        p.y = s.y; p.vy = 0; p.ground = true;
        if (!wasGround) canvas.dispatchEvent(new Event('landed'));
      }
    }
    if (p.y > 520) { canvas.dispatchEvent(new Event('fell')); reset(); }
  }

  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    step(dt);
    draw(p, platforms, recorder.recording);
    if (recorder.recording) {
      recorder.camera({ x: 0, y: cameraY, width: 480, height: 270 });
      recorder.track('player', { x: p.x, y: p.y - p.h, width: p.w, height: p.h }, { trail: true, covered: 0 });
      const landing = platforms[1];
      recorder.track('landing', { x: landing.x, y: landing.y, width: landing.w, height: 5 }, { covered: 0 });
    }
    requestAnimationFrame(frame);
  }

  window.addEventListener('keydown', (e) => {
    if (['ArrowRight', 'ArrowLeft', 'ArrowUp', ' '].includes(e.key) && document.activeElement?.tagName !== 'BUTTON') e.preventDefault();
    if ((e.key === ' ' || e.key === 'ArrowUp' || e.key === 'w') && !e.repeat) jumpQueued = true;
    keys.add(e.key);
  });
  window.addEventListener('keyup', (e) => keys.delete(e.key));
  canvas.addEventListener('pointerdown', (e) => {
    const box = canvas.getBoundingClientRect();
    if (e.clientX - box.left < box.width / 3) jumpQueued = true;
    else pointerWalk = true;
  });
  window.addEventListener('pointerup', () => { pointerWalk = false; });

  buttons.start.onclick = () => {
    reset();
    recorder.start();
    if (!recorder.recording) { status.textContent = recorder.error; return; }
    buttons.start.disabled = true; buttons.stop.disabled = false; buttons.save.disabled = true;
    status.textContent = 'Recording. Play for a few seconds, then choose Stop.';
    canvas.focus();
  };
  buttons.stop.onclick = () => recorder.stop();
  buttons.save.onclick = async () => { status.textContent = 'Saved ' + await recorder.save() + ' to your downloads.'; };

  // For scripted captures (tools/poltergeist-recorder/record-sample.mjs).
  window.ledgeHop = { recorder, reset };
  reset();
  requestAnimationFrame(frame);
}
