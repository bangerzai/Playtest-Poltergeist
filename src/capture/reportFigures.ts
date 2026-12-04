import type { Capture, ReportRect, ReportTrack } from './format';
import { afterTime, sampleAt, worldExtent, type Verdict } from './reported';

function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, number | string> = {}) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, String(value));
  return el;
}
function box(rect: ReportRect) {
  return svg('rect', { x: rect.x, y: rect.y, width: rect.width, height: rect.height });
}
function label(text: string, x: number, y: number, anchor = 'start') {
  const el = svg('text', { x, y, 'text-anchor': anchor });
  el.textContent = text;
  return el;
}
const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(x, hi));
const stateIds: Record<Verdict['state'], string> = {
  'fully drawn': 'fully-drawn', 'partly drawn': 'partly-drawn', 'fully covered': 'fully-covered',
  'inside the view': 'in-view', 'partly inside the view': 'partly-in-view', 'outside the view': 'outside',
  unknown: 'unknown', absent: 'absent',
};
export const stateId = (state: Verdict['state']) => stateIds[state];

export function pictureOverlay(capture: Capture) {
  const { width, height } = capture.size;
  const layer = svg('svg', { class: 'capture-outlines', viewBox: '0 0 ' + width + ' ' + height, 'aria-hidden': 'true' });
  const font = Math.min(width / 33, height / 12);
  layer.setAttribute('font-size', String(font));
  function paint(items: Map<string, Verdict>) {
    const groups: SVGGElement[] = [];
    for (const [name, v] of items) {
      if (!v.screen) continue;
      const r = v.screen;
      const group = svg('g', { 'data-name': name, 'data-state': stateId(v.state) });
      const outside = v.state === 'outside the view';
      group.dataset.kind = outside ? 'edge-arrow' : 'outline';
      const x = clamp((r.x + (outside ? r.width / 2 : 0)) * width, 0, width);
      const y = clamp((r.y + (outside ? r.height / 2 : 0)) * height, 0, height);
      let caption = name;
      let shape: SVGPathElement | SVGRectElement;
      if (outside) {
        const arrows = { above: '↑', below: '↓', left: '←', right: '→' };
        caption += ' ' + v.gaps!.map(gap => arrows[gap.direction] + ' ' + gap.distance).join(' ');
        const has = (dir: string) => v.gaps!.some(g => g.direction === dir);
        const dx = Number(has('right')) - Number(has('left')), dy = Number(has('below')) - Number(has('above'));
        const tipX = clamp(x, 2, width - 2), tipY = clamp(y, 2, height - 2);
        const angle = Math.atan2(dy, dx) * 180 / Math.PI;
        shape = svg('path', { class: 'capture-edge-pointer',
          transform: 'translate(' + tipX + ' ' + tipY + ') rotate(' + angle + ') scale(' + font * .65 + ')',
          d: 'M-1 0H0L-.45 -.4M0 0L-.45 .4' });
      } else {
        shape = box({ x: r.x * width, y: r.y * height, width: r.width * width, height: r.height * height });
      }
      const backing = shape.cloneNode(false) as SVGGraphicsElement;
      backing.classList.add('capture-stroke-backing');
      group.append(backing, shape);
      const anchor = x > width / 2 ? 'end' : 'start';
      const inset = outside ? font : 3;
      group.append(label(caption, clamp(x, inset, width - inset), clamp(y - 3, font + inset, height - inset), anchor));
      groups.push(group);
    }
    layer.replaceChildren(...groups);
  }
  return { layer, paint };
}

// Draw the geometry once. Reveal the solid portion over the dotted path by its
// cumulative length. Each continuous lifetime has its own path across removals.
function trailLayer(track: ReportTrack, up: boolean) {
  const group = svg('g', { class: 'capture-trail', 'data-name': track.name });
  const runs: { t: number; points: { t: number; length: number }[]; solid: SVGPathElement }[] = [];
  let points: { t: number; length: number }[] = [], d = '', lastX = 0, lastY = 0;
  function finish() {
    if (points.length > 1 && points.at(-1)!.length > 0) {
      const dotted = svg('path', { d, class: 'trail-future' });
      const solid = svg('path', { d, pathLength: 1, 'stroke-dasharray': '0 2' });
      group.append(dotted, solid);
      runs.push({ t: points[0].t, points, solid });
    }
    points = []; d = '';
  }
  for (const s of track.samples) {
    if ('gone' in s) { finish(); continue; }
    const x = s.x + s.width / 2, y = (up ? -1 : 1) * (s.y + s.height / 2);
    const previous = points.at(-1);
    points.push({ t: s.t, length: previous ? previous.length + Math.hypot(x - lastX, y - lastY) : 0 });
    d += (previous ? 'L' : 'M') + x + ' ' + y;
    lastX = x; lastY = y;
  }
  finish();
  let lastRun = -1;
  function paint(t: number) {
    const current = afterTime(runs, t) - 1;
    for (let i = Math.max(0, Math.min(current, lastRun)); i <= Math.max(current, lastRun); i++) {
      const run = runs[i];
      const point = run.points[afterTime(run.points, t) - 1];
      const fraction = (point?.length ?? 0) / run.points.at(-1)!.length;
      run.solid.setAttribute('stroke-dasharray', fraction + ' 2');
    }
    lastRun = current;
  }
  return { group, paint };
}

export function reportedMap(capture: Capture, portrait: string) {
  if (!capture.camera?.length) return;
  const bounds = worldExtent(capture)!;
  const up = capture.world?.yUp ?? false;
  const mapY = (r: ReportRect) => up ? -r.y - r.height : r.y;
  const pad = Math.max(bounds.width, bounds.height) * 0.045;
  const x = bounds.x - pad, y = mapY(bounds) - pad, w = bounds.width + 2 * pad, h = bounds.height + 2 * pad;
  const figure = document.createElement('figure');
  figure.className = 'capture-reported-map';
  const caption = document.createElement('figcaption');
  caption.textContent = 'Map from what the game reported · build ' + capture.build;
  const layer = svg('svg', { viewBox: [x, y, w, h].join(' '), role: 'img', 'font-size': pad * .74 });
  const title = svg('title'), objects = svg('g'), view = svg('g', { class: 'capture-map-camera' });
  const shade = svg('path', { class: 'capture-map-shade', 'fill-rule': 'evenodd' });
  const outline = 'M' + x + ' ' + y + 'h' + w + 'v' + h + 'h' + -w + 'Z';
  const tracks = (capture.tracks ?? []).filter(track => track.space === 'world');
  const trails = tracks.filter(track => track.trail).map(track => trailLayer(track, up));
  layer.append(title, ...trails.map(trail => trail.group), objects, shade, view);
  figure.append(caption, layer);

  function paint(t: number, items: Map<string, Verdict>, facts: string[]) {
    title.textContent = facts.join('. ');
    for (const trail of trails) trail.paint(t);
    objects.replaceChildren();
    for (const track of tracks) {
      const rect = sampleAt(track.samples, t);
      if (!rect) continue;
      const top = mapY(rect);
      const group = svg('g', { 'data-name': track.name, 'data-state': stateId(items.get(track.name)!.state) });
      group.append(box({ ...rect, y: top }), label(track.name, rect.x, top - pad * .16));
      if (track.trail) {
        const cx = rect.x + rect.width / 2, cy = top + rect.height / 2;
        const marker = svg('image', { href: portrait, x: cx - pad / 2, y: cy - pad / 2,
          width: pad, height: pad, preserveAspectRatio: 'xMidYMid slice', class: 'capture-map-ghost' });
        group.append(marker);
      }
      objects.append(group);
    }
    view.replaceChildren();
    const camera = sampleAt(capture.camera!, t);
    if (!camera) { shade.removeAttribute('d'); return; }
    const top = mapY(camera);
    shade.setAttribute('d', outline + 'M' + camera.x + ' ' + top + 'h' + camera.width + 'v' + camera.height + 'h' + -camera.width + 'Z');
    const border = box({ ...camera, y: top });
    border.setAttribute('aria-label', 'Recorded view');
    view.append(border, label('Recorded view', camera.x, top - pad * .15));
  }
  return { figure, paint };
}
