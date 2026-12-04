import { drawReplayGhost } from '../render/replayGhost';
import { downloadComparisonCanvas } from './comparisonImage';

export interface Crop { x: number; y: number; w: number; h: number }
export interface FindingCaption { title: string; result: string; source: string; file: string }
type Side = 0 | 1;

export function inspectionLens(id: string, labels: [string, string], caption: () => FindingCaption) {
  const element = document.createElement('section');
  element.className = 'inspection-lens';
  element.id = id;
  element.setAttribute('aria-label', 'Lantern lens, matched comparison');
  const bar = document.createElement('div');
  bar.className = 'lens-bar';
  const heading = document.createElement('h3');
  heading.textContent = 'Lantern lens';
  const switcher = document.createElement('div');
  switcher.className = 'lens-switch';
  switcher.setAttribute('role', 'group');
  switcher.setAttribute('aria-label', 'Choose magnified version');
  const grid = document.createElement('div');
  grid.className = 'lens-glass';
  const figures: HTMLElement[] = [], canvases: HTMLCanvasElement[] = [], buttons: HTMLButtonElement[] = [];
  for (const side of [0, 1] as const) {
    const figure = document.createElement('figure');
    const label = document.createElement('figcaption');
    const canvas = document.createElement('canvas');
    canvas.width = 560; canvas.height = 264;
    figure.append(label, canvas);
    figure.dataset.side = String(side);
    figures.push(figure); canvases.push(canvas);
    grid.append(figure);
    const button = document.createElement('button');
    button.type = 'button';
    button.addEventListener('click', () => show(side));
    buttons.push(button); switcher.append(button);
  }
  function show(side: Side): void {
    element.dataset.side = String(side);
    buttons.forEach((b, n) => b.setAttribute('aria-pressed', String(side === n)));
  }
  function names(values: [string, string]): void {
    values.forEach((name, n) => {
      figures[n].querySelector('figcaption')!.textContent = name;
      canvases[n].setAttribute('aria-label', name + ', magnified view');
      buttons[n].textContent = name;
    });
  }
  const save = document.createElement('button');
  save.type = 'button'; save.className = 'lens-save'; save.textContent = 'Save comparison image';
  save.id = id + '-save';
  const status = document.createElement('output'); status.className = 'lens-status';
  status.setAttribute('aria-live','polite');
  bar.append(heading, switcher, save);
  element.append(bar, grid, status);
  names(labels); show(1);
  const contexts = canvases.map(c => c.getContext('2d'));
  function draw(sources: [CanvasImageSource, CanvasImageSource], rect: Crop): void {
    contexts.forEach((ctx, n) => {
      if (!ctx) return;
      ctx.drawImage(sources[n], rect.x, rect.y, rect.w, rect.h, 0, 0, 560, 264);
    });
  }
  function reveal(): void {
    grid.animate?.([{filter:'brightness(.76)'},{filter:'brightness(1.13)',offset:.45},{filter:'brightness(1)'}],{ duration:520 });
  }
  function card() {
    const note = caption();
    const sheet = document.createElement('canvas');
    sheet.width = 1280; sheet.height = 720;
    const c = sheet.getContext('2d');
    if (!c) return null;
    c.fillStyle = '#14241f'; c.fillRect(0,0,1280,720);
    drawReplayGhost(c,61,69,0,0,-.6,.65);
    c.fillStyle = '#f5ead5'; c.font = '24px Georgia'; c.fillText('Playtest Poltergeist',94,52);
    c.fillStyle = '#788c7a'; c.fillRect(40,88,1200,1);
    c.font = '40px Georgia'; c.fillStyle = '#fff1d7'; c.fillText(note.title,40,158,1200);
    c.font = '21px Segoe UI, sans-serif'; c.fillStyle = '#c1d4c6'; c.fillText(note.source,40,205,1200);
    for (let n=0;n<2;n++) {
      const x=40+n*611;
      c.font='25px Georgia'; c.fillStyle=n?'#b6eed0':'#ecd2ac';
      c.fillText(buttons[n].textContent ?? '',x,279,588);
      c.drawImage(canvases[n],x,301,588,277);
      c.strokeStyle='#76907e'; c.strokeRect(x,301,588,277);
    }
    c.fillStyle='#788c7a'; c.fillRect(40,613,1200,1);
    c.font='25px Segoe UI, sans-serif'; c.fillStyle='#fff1d7'; c.fillText(note.result,40,672,1200);
    return { sheet, note };
  }
  save.addEventListener('click', async () => {
    const image=card();
    if (!image) { status.textContent='I drew a blank. Reload.'; return; }
    try {
      const reply=await downloadComparisonCanvas(image.sheet,image.note.file,[image.note.title,image.note.source,image.note.result].join('\n'));
      status.textContent=reply.ok?'Comparison image saved.':reply.message;
    } catch { status.textContent='No save. Try Save comparison image.'; }
  });
  return { element, names, draw, reveal, clearStatus: () => {status.textContent='';} };
}
