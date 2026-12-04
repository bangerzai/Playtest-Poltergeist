import { drawReplayGhost } from '../render/replayGhost';
import {
  ANGLE, DOORS, H, PILLARS, PULSE_LENGTH, PULSE_PERIOD, PULSE_START, RADIUS, W, inkActive, mounts, visibilityAtMount, ward,
  type Frame, type Layout,
} from './model';

type Ctx = CanvasRenderingContext2D;
const TAU = Math.PI * 2;
const stone = ['#586168', '#596268', '#61696c', '#525d64', '#646b6d', '#525d63'];
const bookColors = ['#914d42', '#677d7c', '#a28557', '#475969', '#715564', '#77704f', '#87634c'];

function line(c: Ctx, x1: number, y1: number, x2: number, y2: number): void {
  c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke();
}

function circle(c: Ctx, x: number, y: number, r: number): void {
  c.beginPath(); c.arc(x, y, r, 0, TAU);
}

function polygon(c: Ctx, points: readonly number[]): void {
  c.beginPath(); c.moveTo(points[0], points[1]);
  for (let i = 2; i < points.length; i += 2) c.lineTo(points[i], points[i + 1]);
  c.closePath();
}

function noise(x: number, y: number): number {
  let n = Math.imul(x + 41, 374761393) + Math.imul(y + 97, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function label(c: Ctx, text: string, x: number, y: number, color: string, size = 10): void {
  c.fillStyle = color;
  c.font = `600 ${size}px ui-monospace, Consolas, monospace`;
  c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, x, y);
}

/** The same silhouette is used on the violet ink ward and the Moth door's brass nameplate. */
function moth(c: Ctx, x: number, y: number, scale: number, light: string, detail: string): void {
  c.save(); c.translate(x, y); c.scale(scale, scale);
  for (const side of [-1, 1]) {
    c.save(); c.scale(side, 1);
    c.fillStyle = light;
    c.beginPath(); c.moveTo(1, -2); c.bezierCurveTo(3, -6, 9, -9, 17, -10);
    c.quadraticCurveTo(16, -3, 10, 1); c.quadraticCurveTo(15, 0, 14, 4);
    c.quadraticCurveTo(12, 8, 6, 10); c.lineTo(2, 5); c.closePath(); c.fill();
    c.strokeStyle = detail; c.lineWidth = 1.05;
    c.beginPath(); c.moveTo(3, -1); c.quadraticCurveTo(9, -3, 13, -7); c.stroke();
    c.fillStyle = detail; circle(c, 8.3, 4.4, 1.25); c.fill();
    c.strokeStyle = light; c.lineWidth = 1.05;
    c.beginPath(); c.moveTo(0, -5); c.quadraticCurveTo(2, -10, 5, -11); c.stroke();
    c.restore();
  }
  c.fillStyle = light; c.beginPath(); c.ellipse(0, 1, 1.65, 6.5, 0, 0, TAU); c.fill();
  c.restore();
}

function raven(c: Ctx, x: number, y: number): void {
  c.save(); c.translate(x, y); c.scale(0.71, 0.71);
  c.fillStyle = '#dcc497';
  c.beginPath(); c.moveTo(-14, 10); c.lineTo(-5, -2); c.quadraticCurveTo(-2, -11, 5, -9);
  c.quadraticCurveTo(8, -9, 9, -6); c.lineTo(15, -4); c.lineTo(8, -3);
  c.quadraticCurveTo(9, 3, 3, 6); c.lineTo(0, 9); c.lineTo(-1, 5);
  c.lineTo(-8, 11); c.lineTo(-6, 6); c.closePath(); c.fill();
  c.fillStyle = '#343638'; circle(c, 5.5, -6.2, 1); c.fill();
  c.strokeStyle = '#665c4d'; c.lineWidth = 1.2; line(c, -7, 4, 2, -2);
  c.restore();
}

function rosette(c: Ctx, x: number, y: number, r: number): void {
  c.save(); c.translate(x, y); c.strokeStyle = '#b09968'; c.lineWidth = 1;
  circle(c, 0, 0, r); c.stroke(); circle(c, 0, 0, r - 3); c.stroke();
  for (let i = 0; i < 8; i++) {
    c.rotate(Math.PI / 4);
    c.beginPath(); c.moveTo(0, -r + 3); c.quadraticCurveTo(4, -r / 2, 0, -3);
    c.quadraticCurveTo(-4, -r / 2, 0, -r + 3); c.stroke();
  }
  c.restore();
}

function stonework(c: Ctx): void {
  c.fillStyle = '#30383e'; c.fillRect(0, 0, W, H);
  for (let row = 0; row < 17; row++) {
    const y = row * 32;
    for (let col = -1; col < 16; col++) {
      const x = col * 57 + (row % 2) * 28, n = noise(col, row);
      c.fillStyle = stone[Math.floor(n * stone.length)]; c.fillRect(x + 1, y + 1, 56, 31);
      c.fillStyle = 'rgba(209,212,195,.18)'; c.fillRect(x + 2, y + 2, 52, 1);
      c.fillStyle = 'rgba(22,29,32,.26)'; c.fillRect(x + 3, y + 30, 52, 1);
      c.strokeStyle = 'rgba(39,44,47,.24)'; c.lineWidth = 0.9;
      if (n > 0.72) {
        const k = x + 6 + n * 27;
        c.beginPath(); c.moveTo(k, y + 2); c.lineTo(k + 3, y + 7); c.lineTo(k + 2, y + 11); c.stroke();
      }
    }
  }
  for (let i = 0; i < 6500; i++) {
    const x = Math.floor(noise(i, 91) * W), y = Math.floor(noise(i, 23) * H);
    c.fillStyle = i % 3 ? 'rgba(223,216,197,.10)' : 'rgba(24,30,33,.15)';
    c.fillRect(x, y, i % 7 === 0 ? 3 : 1.2, 1);
  }
  // Thin brass stringing and a compass rose are inlaid flush with the stone.
  for (const inset of [0, 5]) {
    const l = 65 + inset, r = 735 - inset, t = 88 + inset, b = 409 - inset, ch = 30;
    polygon(c, [l + ch,t,r - ch,t,r,t + ch,r,b - ch,r - ch,b,l + ch,b,l,b - ch,l,t + ch]);
    c.strokeStyle = inset ? '#a39370' : '#333d41'; c.lineWidth = inset ? 1.4 : 3.4; c.stroke();
  }
  c.save(); c.translate(400, 246);
  for (const r of [105, 101, 87]) { c.strokeStyle = r === 101 ? '#9d8e70' : '#3c484e'; c.lineWidth = r === 105 ? 3 : 1.5; circle(c, 0, 0, r); c.stroke(); }
  for (let i = 0; i < 32; i++) {
    c.rotate(TAU / 32); c.strokeStyle = '#a49474'; c.lineWidth = i % 4 ? 1.25 : 2;
    line(c, 0, -101, 0, i % 4 ? -97 : -89);
  }
  for (let i = 0; i < 8; i++) {
    c.rotate(TAU / 8); const r = i % 2 ? 49 : 76;
    polygon(c, [0,-r,10,-13,0,0]); c.fillStyle = '#827d6c'; c.fill();
    polygon(c, [0,-r,-10,-13,0,0]); c.fillStyle = '#424e54'; c.fill();
  }
  rosette(c, 0, 0, 13); c.restore();
}

/** An actual row of leather-bound volumes tucked into the room's perimeter joinery. */
function shelf(c: Ctx, x: number, y: number, length: number, seed: number): void {
  c.save(); c.translate(x,y); c.fillStyle = '#25272a'; c.fillRect(0,0,length,21);
  for (let left = 3, i = 0; left < length - 5; i++) {
    const n = noise(i,seed), w = 3 + Math.floor(n * 5), ht = 10 + Math.floor(noise(seed,i) * 7);
    c.fillStyle = bookColors[Math.floor(noise(i + seed,222) * bookColors.length)];
    c.fillRect(left,18 - ht,w,ht); c.fillStyle = '#343338'; c.fillRect(left + w - 1,18 - ht,1,ht);
    c.fillStyle = n > 0.3 ? '#a79570' : '#cbc2a5'; c.fillRect(left + 1,21 - ht,Math.max(1,w - 3),1);
    c.fillRect(left + 1,15,Math.max(1,w - 3),1); left += w + 1;
  }
  c.fillStyle = '#896f51'; c.fillRect(0,0,length,2); c.fillRect(0,19,length,2);
  c.fillStyle = '#b1986c'; c.fillRect(0,19,length,0.8); c.restore();
}

function door(c: Ctx, d: typeof DOORS[number]): void {
  c.save(); c.translate(d.x, d.y);
  // Doors are set into the east gallery. The jambs and threshold run outward into the wall.
  c.fillStyle = '#242932'; c.fillRect(0, -33, 39, 66);
  c.fillStyle = '#8c8272'; c.fillRect(0,-34,42,5); c.fillRect(0,29,42,5);
  c.fillStyle = '#514c48'; c.fillRect(5,-28,33,56);
  for (let i = 0; i < 7; i++) {
    c.fillStyle = i % 2 ? '#675344' : '#715c48'; c.fillRect(9,-26+i*7.6,26,7);
    c.fillStyle = '#917956'; c.fillRect(9,-26+i*7.6,26,1);
  }
  c.fillStyle = '#353b3b'; c.fillRect(11,-22,3,44); c.fillRect(31,-22,3,44);
  c.fillStyle = '#ad996e'; c.fillRect(-2,-26,3,52);
  c.fillStyle = '#333a3e'; c.fillRect(5,-15,28,29);
  c.strokeStyle = '#b8a277'; c.lineWidth = 1.2; c.strokeRect(5,-15,28,29);
  if (d.sign === 'moth') moth(c,19,-2,0.62,'#dfc99f','#655f54'); else raven(c,19,-2);
  // The two public door markings are the choices even if the ward has never been illuminated.
  label(c,d.sign.toUpperCase(),-24,0,'#e3d3b1',10);
  c.restore();
}

function architecture(c: Ctx): void {
  const shadow = c.createLinearGradient(0,64,0,101);
  shadow.addColorStop(0,'rgba(10,19,25,.68)'); shadow.addColorStop(1,'rgba(10,19,25,0)');
  c.fillStyle = shadow; c.fillRect(24,64,W-48,37);
  c.fillStyle = '#3e454a'; c.fillRect(0,0,W,74);
  c.fillStyle = '#202a33'; c.fillRect(0,0,W,32);
  c.fillStyle = '#77756a'; c.fillRect(0,32,W,3); c.fillStyle = '#919083'; c.fillRect(0,72,W,2);
  for (let i = 0; i < 6; i++) {
    const x = 80 + i * 128;
    shelf(c, x - 55, 7, 108, i + 15);
    c.fillStyle = '#505958'; c.fillRect(x-58,41,116,29);
    c.strokeStyle = '#827e6a'; c.lineWidth = 1; c.strokeRect(x-56,42,112,27);
    for (const side of [-1,1]) {
      const at = x + side*43;
      c.strokeStyle = '#69716c'; c.lineWidth = 1;
      polygon(c,[at,48,at+3,54,at,60,at-3,54]); c.stroke();
    }
    c.fillStyle = '#383f43'; c.fillRect(x+57,30,11,43);
    c.fillStyle = '#8a8471'; c.fillRect(x+58,31,3,42); c.fillRect(x+54,33,17,4);
  }
  // Recessed cabinets along the side walls, with gaps where the doors open.
  c.fillStyle = '#303a40'; c.fillRect(0,36,38,405); c.fillRect(759,36,41,405);
  for (const y of [96,172,248,324]) {
    c.save(); c.translate(31,y); c.rotate(Math.PI/2); shelf(c,0,0,66,Math.floor(y/3)); c.restore();
  }
  for (const y of [78,209,362]) {
    c.save(); c.translate(787,y); c.rotate(Math.PI/2); shelf(c,0,0,42,y); c.restore();
  }
  c.fillStyle = '#8b826a'; c.fillRect(37,75,3,346); c.fillRect(756,75,3,346);
  c.fillStyle = '#242d36'; c.fillRect(0,426,W,54);
  c.fillStyle = '#7a786c'; c.fillRect(0,426,W,5); c.fillStyle = '#4c5353'; c.fillRect(0,434,W,4);
  for (let i=0;i<7;i++) shelf(c, 17+i*112,445,102,i+82);
  for (const d of DOORS) door(c,d);
  for (const p of PILLARS) {
    const grad = c.createRadialGradient(p.x+4,p.y+9,p.r*0.5,p.x+6,p.y+11,p.r*1.65);
    grad.addColorStop(0,'rgba(12,20,25,.64)'); grad.addColorStop(1,'rgba(12,20,25,0)');
    c.fillStyle=grad; c.fillRect(p.x-p.r*2,p.y-p.r*2,p.r*4,p.r*4.5);
  }
}

function column(c: Ctx, p: typeof PILLARS[number]): void {
  const {x,y,r}=p;
  c.save(); c.translate(x,y);
  const shaft = c.createLinearGradient(-r,-r,r,r);
  shaft.addColorStop(0,'#a6a492'); shaft.addColorStop(.28,'#818783');
  shaft.addColorStop(.65,'#565f63'); shaft.addColorStop(1,'#3c484f');
  circle(c,0,0,r); c.fillStyle=shaft; c.fill();
  c.strokeStyle='#2a353a'; c.lineWidth=2; c.stroke();
  for (let i=0;i<14;i++) {
    const a=TAU*i/14; c.strokeStyle=i%2?'#b4b09a':'#636d6c'; c.lineWidth=1.1;
    line(c,Math.cos(a)*(r-2),Math.sin(a)*(r-2),Math.cos(a)*(r-6),Math.sin(a)*(r-6));
  }
  circle(c,0,0,r-6); c.strokeStyle='#b2ac91'; c.lineWidth=1.8; c.stroke();
  circle(c,0,0,r-8); c.strokeStyle='#4e5a5c'; c.lineWidth=1.4; c.stroke();
  rosette(c,0,0,r-10); c.restore();
}

let plate: HTMLCanvasElement | null = null;
let capitals: HTMLCanvasElement | null = null;
function room(c: Ctx): void {
  if (!plate) {
    plate = document.createElement('canvas'); plate.width=W; plate.height=H;
    const p = plate.getContext('2d', {willReadFrequently:true});
    if (p) { stonework(p); architecture(p); }
  }
  c.drawImage(plate,0,0);
}

function columnTops(c: Ctx): void {
  if (!capitals) {
    capitals=document.createElement('canvas'); capitals.width=W; capitals.height=H;
    const p=capitals.getContext('2d',{willReadFrequently:true});
    if(p) for(const pillar of PILLARS) column(p,pillar);
  }
  c.drawImage(capitals,0,0);
}

/** Clip at the first true circle hit on every ray. Tangent samples keep sharp shadows at the column edges. */
function beam(f: Frame): Path2D {
  const offsets: number[] = [];
  for (let i=0;i<=84;i++) offsets.push(-ANGLE + 2*ANGLE*i/84);
  for (const p of PILLARS) {
    const dx=p.x-f.x, dy=p.y-f.y, d=Math.hypot(dx,dy);
    if (d <= p.r) continue;
    const center = Math.atan2(Math.sin(Math.atan2(dy,dx)-f.aim),Math.cos(Math.atan2(dy,dx)-f.aim));
    const arc = Math.asin(p.r/d);
    for (const tangent of [center-arc,center+arc]) {
      for (const delta of [-.00005,.00005]) {
        const a=tangent+delta;
        if (a>-ANGLE && a<ANGLE) offsets.push(a);
      }
    }
  }
  offsets.sort((a,b)=>a-b);
  const path = new Path2D(); path.moveTo(f.x,f.y);
  for (const offset of offsets) {
    const a=f.aim+offset, ux=Math.cos(a), uy=Math.sin(a);
    let dist=RADIUS;
    for (const p of PILLARS) {
      const dx=p.x-f.x, dy=p.y-f.y, along=dx*ux+dy*uy, cross=dx*uy-dy*ux;
      if (along<=0 || Math.abs(cross)>=p.r) continue;
      const hit=along-Math.sqrt(Math.max(0,p.r*p.r-cross*cross));
      if (hit>0) dist=Math.min(dist,hit);
    }
    path.lineTo(f.x+ux*dist,f.y+uy*dist);
  }
  path.closePath(); return path;
}

function investigator(c: Ctx, f: Frame): void {
  c.save(); c.translate(f.x,f.y); c.rotate(f.aim);
  c.fillStyle='rgba(5,11,16,.6)'; c.beginPath(); c.ellipse(-1,2,12,9,0,0,TAU); c.fill();
  c.strokeStyle='#20252b'; c.lineWidth=1.4; c.fillStyle='#747d7d';
  polygon(c,[-11,-7,-2,-9,6,-6,7,3,-2,9,-12,6,-9,1]); c.fill(); c.stroke();
  c.fillStyle='#b5a48b'; polygon(c,[-8,-6,-2,-7,3,-2,-2,1]); c.fill();
  c.strokeStyle='#49575b'; c.lineWidth=2; line(c,-8,5,0,2);
  c.fillStyle='#3d494e'; circle(c,1,-.6,6.3); c.fill(); c.strokeStyle='#b7ada0'; c.lineWidth=1; c.stroke();
  c.fillStyle='#8d8574'; c.beginPath(); c.ellipse(2,-.7,5,4.6,0,0,TAU); c.fill();
  c.fillStyle='#d9c59b'; c.fillRect(5,-2,3,3); c.fillStyle='#54575a'; c.fillRect(4,4,6,3);
  c.fillStyle='#b89963'; c.fillRect(9,1,4,4); c.fillStyle='#fff1be'; c.fillRect(12,1,2.5,4);
  c.restore();
}

/** Frosted dial lantern in a brass wall mount. It marks the exposure independently of the ward's position. */
function archiveClock(c: Ctx, tick: number): void {
  const x=72, y=55;
  const elapsed=(tick%PULSE_PERIOD)-PULSE_START;
  const opening=inkActive(tick) ? Math.min(1,(elapsed+1)/9,(PULSE_LENGTH-elapsed)/9) : 0;
  c.save(); c.translate(x,y);
  const glow=c.createRadialGradient(0,0,8,0,0,38);
  glow.addColorStop(0,`rgba(161,219,222,${0.06+0.29*opening})`); glow.addColorStop(1,'rgba(161,219,222,0)');
  c.fillStyle=glow; c.fillRect(-38,-38,76,76);
  c.fillStyle='#4e4d46'; polygon(c,[-16,-10,-10,-17,10,-17,16,-10,16,11,6,17,-6,17,-16,11]); c.fill();
  c.strokeStyle='#a29879'; c.lineWidth=1.3; c.stroke();
  circle(c,0,0,13.5); c.fillStyle='#242e36'; c.fill(); c.strokeStyle='#8e8b72'; c.stroke();
  circle(c,0,0,11.5); c.fillStyle=`rgb(${Math.round(74+89*opening)},${Math.round(100+104*opening)},${Math.round(102+104*opening)})`; c.fill();
  c.save(); c.strokeStyle='#3b5557'; c.lineWidth=1.2;
  for(let i=0;i<12;i++) { c.rotate(TAU/12); line(c,0,-10.5,0,i%3?-9:-8); }
  c.restore(); c.strokeStyle='#294648'; c.lineWidth=1.7;
  const a=(tick%PULSE_PERIOD)*TAU/PULSE_PERIOD-Math.PI/2;
  line(c,0,0,Math.cos(a)*8,Math.sin(a)*8); line(c,0,0,-4,3);
  circle(c,0,0,1.6); c.fillStyle='#c7ac7e'; c.fill(); c.restore();
}

function doorLamps(c: Ctx): void {
  for(const d of DOORS) {
    const x=d.x+32,y=d.y-24;
    const glow=c.createRadialGradient(x,y,1,x,y,24);
    glow.addColorStop(0,'rgba(196,175,114,.26)'); glow.addColorStop(1,'rgba(196,175,114,0)');
    c.fillStyle=glow; c.fillRect(x-24,y-24,48,48);
    c.fillStyle='#dbc89f'; c.fillRect(x-1.5,y-1.5,3,3);
  }
}

function ink(c: Ctx, f: Frame, layout: Layout): void {
  for (const mount of mounts(layout)) {
    const status = visibilityAtMount(f, mount);
    if (status !== 'readable' && status !== 'partial') continue;
    const pos = ward(mount);
    moth(c, pos.x, pos.y, 1, '#eeedff', '#696185');
  }
}

function paintPlayer(c: Ctx, f: Frame, layout: Layout): void {
  c.save(); room(c);
  c.fillStyle='rgba(7,17,31,.71)'; c.fillRect(0,0,W,H);
  const path=beam(f);
  c.save(); c.clip(path); room(c);
  const warmth=c.createRadialGradient(f.x,f.y,3,f.x,f.y,RADIUS);
  warmth.addColorStop(0,'rgba(255,218,142,.54)'); warmth.addColorStop(.43,'rgba(246,203,119,.36)');
  warmth.addColorStop(.77,'rgba(235,186,105,.23)'); warmth.addColorStop(1,'rgba(133,112,74,.17)');
  c.fillStyle=warmth; c.fillRect(0,0,W,H); ink(c,f,layout); c.restore();
  // The front face of the column catches the lamp, while its cast shadow continues behind it.
  columnTops(c);
  for (const p of PILLARS) {
    circle(c,p.x,p.y,p.r); c.fillStyle='rgba(13,26,36,.30)'; c.fill();
    const toLamp=Math.atan2(f.y-p.y,f.x-p.x);
    const facing=Math.atan2(Math.sin(toLamp+Math.PI-f.aim),Math.cos(toLamp+Math.PI-f.aim));
    if (Math.abs(facing) < ANGLE + Math.asin(Math.min(1,p.r/Math.max(p.r,Math.hypot(f.x-p.x,f.y-p.y)))) && Math.hypot(f.x-p.x,f.y-p.y)<RADIUS+p.r) {
      c.beginPath(); c.arc(p.x,p.y,p.r-1,toLamp-.91,toLamp+.91); c.strokeStyle='#c4b28a'; c.lineWidth=2; c.stroke();
    }
  }
  const vignette=c.createRadialGradient(W/2,H/2,150,W/2,H/2,470);
  vignette.addColorStop(0,'rgba(7,13,21,0)'); vignette.addColorStop(1,'rgba(6,12,20,.30)');
  c.fillStyle=vignette; c.fillRect(0,0,W,H);
  doorLamps(c); archiveClock(c,f.tick);
  investigator(c,f); c.restore();
}

// Some GPU-backed canvases dither gradients relative to their compositor surface.
// Rasterizing each saved frame on one software surface keeps live and rewind pixels identical.
let playerSurface: Ctx | null = null;
export function drawPlayer(c: Ctx, f: Frame, layout: Layout): void {
  if (!playerSurface) {
    const surface=document.createElement('canvas'); surface.width=W; surface.height=H;
    playerSurface=surface.getContext('2d',{alpha:false,willReadFrequently:true});
  }
  if (!playerSurface) { paintPlayer(c,f,layout); return; }
  paintPlayer(playerSurface,f,layout);
  c.drawImage(playerSurface.canvas,0,0);
}

interface RecordedTrail {
  full: Path2D;
  walked: Path2D;
  tick: number;
}

// Completed recordings are immutable. Forward playback appends only new movement;
// dragging backward rebuilds the bright portion against the same cached full path.
const trailCache = new WeakMap<readonly Frame[], RecordedTrail>();

function appendMovement(path: Path2D, frames: readonly Frame[], from: number, to: number): void {
  for (let i = from; i <= to; i++) {
    const here = frames[i];
    const previous = frames[i - 1];
    if (here.x !== previous.x || here.y !== previous.y) path.lineTo(here.x, here.y);
  }
}

function drawTrail(c: Ctx, frames: readonly Frame[], tick: number): void {
  if (!frames.length) return;
  const start = frames[0];
  let trail = trailCache.get(frames);
  if (!trail) {
    const full = new Path2D();
    full.moveTo(start.x, start.y);
    appendMovement(full, frames, 1, frames.length - 1);
    const walked = new Path2D();
    walked.moveTo(start.x, start.y);
    trail = { full, walked, tick: 0 };
    trailCache.set(frames, trail);
  }
  const through = Math.max(0, Math.min(frames.length - 1, tick));
  if (through < trail.tick) {
    trail.walked = new Path2D();
    trail.walked.moveTo(start.x, start.y);
    trail.tick = 0;
  }
  appendMovement(trail.walked, frames, trail.tick + 1, through);
  trail.tick = through;

  c.save();
  c.lineJoin = 'round';
  c.lineCap = 'round';
  c.setLineDash([4, 9]);
  c.strokeStyle = '#91a9a0';
  c.lineWidth = 3;
  c.stroke(trail.full);
  c.setLineDash([]);
  c.strokeStyle = '#072e2e';
  c.lineWidth = 9;
  c.stroke(trail.walked);
  c.shadowColor = '#71e3bb';
  c.shadowBlur = 6;
  c.strokeStyle = '#9cffe0';
  c.lineWidth = 5;
  c.stroke(trail.walked);

  c.shadowBlur = 0;
  // A square start remains distinct from the ring at the current position.
  c.fillStyle = '#123731';
  c.strokeStyle = '#b2ffe6';
  c.lineWidth = 3;
  c.fillRect(start.x - 6, start.y - 6, 12, 12);
  c.strokeRect(start.x - 6, start.y - 6, 12, 12);
  c.restore();
}

export function drawPlan(c: Ctx, f: Frame, _layout: Layout, fullFrames: readonly Frame[]): void {
  c.save();
  room(c);
  columnTops(c);
  c.fillStyle = 'rgba(8, 27, 29, .66)';
  c.fillRect(0, 0, W, H);
  drawTrail(c, fullFrames, f.tick);
  const previous = fullFrames[Math.max(0, f.tick - 3)] ?? f;
  drawReplayGhost(c, f.x, f.y, f.tick, (f.x - previous.x) / 3, f.aim);
  c.restore();
}
