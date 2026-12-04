import cedar from '../../evidence/lantern-persona-20261126/Cedar/recording.json';
import finch from '../../evidence/lantern-persona-20261126/Finch/recording.json';
import juniper from '../../evidence/lantern-persona-20261126/Juniper/recording.json';
import linden from '../../evidence/lantern-persona-20261126/Linden/recording.json';
import robin from '../../evidence/lantern-persona-20261126/Robin/recording.json';
import willow from '../../evidence/lantern-persona-20261126/Willow/recording.json';
import { H, W, type Frame } from './model';
import { drawPlan, drawPlayer } from './render';
import { measureSightlines, middle, type Interval, type SignEdit, type Sightlines } from './sightlines';
import { recordingPicker, replayTransport } from '../ui/replayDesk';
import { inspectionLens } from '../ui/inspectionLens';

const walks = { Cedar:cedar, Finch:finch, Juniper:juniper, Linden:linden, Robin:robin, Willow:willow };
type Name = keyof typeof walks;
const names = Object.keys(walks) as Name[];
const editName = {remounted:'Moved sign',paired:'Repeated sign'};
interface Row { name: Name; spans: Sightlines }
interface Finding { name: Name; window: Interval; title: string; text: string }
const measured = new Map<SignEdit, Row[]>();
function measure(edit: SignEdit): Row[] {
  let rows=measured.get(edit);
  if (!rows) {
    rows=names.map(name=>({name,spans:measureSightlines(walks[name].frames,edit)}));
    measured.set(edit,rows);
  }
  return rows;
}
function seconds(name: Name, frames: number): string { return (frames/walks[name].hz).toFixed(2)+' s'; }
function facts(edit: SignEdit, rows: Row[]): Finding[] {
  const findings: Finding[]=[];
  const moved=measure('remounted');
  const atRisk=[...moved].sort((a,b)=>(b.spans.original.count-b.spans.edited.count)-(a.spans.original.count-a.spans.edited.count))[0];
  const row=rows.find(r=>r.name===atRisk.name)!;
  if (atRisk.spans.original.count>atRisk.spans.edited.count) {
    const name=row.name, s=row.spans;
    const loses=s.edited.count<s.original.count;
    const duration=seconds(name,loses ? s.original.count-s.edited.count : s.original.count);
    findings.push({name,window:loses?s.lost:s.original,title:name+(loses?' loses ':' keeps ')+duration,
      text:loses?'Longest clear look drops from '+seconds(name,s.original.count)+' to '+seconds(name,s.edited.count)+'.':
        'The original sightline stays clear for '+duration+'.'});
  }
  const best=[...rows].sort((a,b)=>b.spans.restored.count-a.spans.restored.count)[0];
  if (best.spans.restored.count>0) findings.push({name:best.name,window:best.spans.restored,
    title:best.name+' gains '+seconds(best.name,best.spans.restored.count),
    text:'A whole sign is visible during '+seconds(best.name,best.spans.restored.count)+' of the pillar blackout.'});
  if (!findings.length) findings.push(rowFinding(rows[0],edit));
  return findings;
}
function rowFinding(row: Row, edit: SignEdit): Finding {
  const s=row.spans;
  const span=[s.restored,s.lost,s.gained,s.original,s.edited].find(v=>v.count>0)??{first:0,last:0,count:1};
  const text='Longest clear look: '+seconds(row.name,s.original.count)+' with the original, '+seconds(row.name,s.edited.count)+' with the '+editName[edit].toLowerCase()+'.';
  return {name:row.name,window:span,title:row.name+'’s recorded walk',text};
}
function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls='', text=''): HTMLElementTagNameMap[K] {
  const node=document.createElement(tag); node.className=cls; node.textContent=text; return node;
}
function button(id:string,text:string,fn:()=>void): HTMLButtonElement {
  const b=el('button','',text); b.id=id; b.type='button'; b.addEventListener('click',fn); return b;
}
function canvas(label:string) {
  const node=el('canvas'); node.width=W; node.height=H; node.setAttribute('role','img'); node.setAttribute('aria-label',label);
  return node;
}

export function createWalkStudy(params: URLSearchParams, saved: {value:string;label:string}[], chooseRecording: (value: string)=>void) {
  const screen=el('section','replay-desk walk-study'); screen.id='la-walk-study';
  const head=el('div','replay-heading');
  const copy=el('div'); copy.append(el('h2','','The Midnight Archive'),el('p','','Change the exit sign. See which playtesters gain or lose sight of it.'));
  head.append(copy,recordingPicker('study-recording','study',saved,chooseRecording));
  const edits=el('div','study-edits'); edits.setAttribute('role','group'); edits.setAttribute('aria-label','Choose a sign edit');
  const move=button('study-edit-remounted','Move the sign',()=>selectEdit('remounted'));
  const repeat=button('study-edit-paired','Repeat the sign',()=>selectEdit('paired'));
  edits.append(el('span','study-label','Level edit'), move, repeat, el('span','study-population','6 blind AI playtests'));
  // The moments row sits directly under the timeline (.kiro/steering/replay-screens.md).
  const choices=el('div','replay-actions'); choices.id='study-findings'; choices.setAttribute('aria-label','Findings on the recorded walks');
  const clock=el('div');
  const stage=el('div','study-stage');
  const route=el('figure','replay-figure study-route');
  const routeTitle=el('figcaption'); const map=canvas('Sheet ghost retracing the selected recorded walk'); map.id='study-map';
  route.append(routeTitle,map);
  const original=canvas('Original sign placement at the selected frame'), edited=canvas('Edited sign placement at the same frame');
  original.id='study-original'; edited.id='study-edited';
  const ctx=(c: HTMLCanvasElement)=>c.getContext('2d',{willReadFrequently:true});
  const mapCtx=ctx(map), originalCtx=ctx(original), editedCtx=ctx(edited);
  let edit: SignEdit=params.get('edit')==='repeat'?'paired':'remounted';
  let rows: Row[]=[], highlights: Finding[]=[], selected: Finding;
  let transport: ReturnType<typeof replayTransport> | undefined;
  let currentTick=0;
  let shownOnce=false;
  const lens=inspectionLens('study-lens',['Original sign','Moved sign'],()=>{
    const onInterval=currentTick>=selected.window.first&&currentTick<=selected.window.last;
    const note=onInterval?selected.text:'Inspecting frame '+currentTick+' of this recorded walk.';
    return {title:selected.name+' · '+editName[edit],result:note,
      source:'Midnight Archive · blind AI playtest · played '+(walks[selected.name].layout==='original'?'original':'moved')+' sign · frame '+currentTick+' at 30 Hz',
      file:'poltergeist-'+selected.name.toLowerCase()+'-'+edit+'-t'+currentTick+'.png'};
  });
  const factText=el('p','study-reading'); factText.setAttribute('aria-live','polite');
  stage.append(route,lens.element);
  const all=el('details','replay-details study-all'); const detailsSummary=el('summary','','All six walks'); const table=el('table');
  const frameDetails=el('details','replay-details'); const originals=el('div','replay-views');
  for(const [label,view] of [['Original placement',original],['Edited placement',edited]] as const) {
    const fig=el('figure','replay-figure'); fig.append(el('figcaption','',label),view); originals.append(fig);
  }
  frameDetails.append(el('summary','','Full views at this frame'),originals);
  all.append(detailsSummary,table);
  screen.append(head,edits,clock,choices,stage,factText,all,frameDetails);

  function draw(tick:number) {
    const walk=walks[selected.name], f:Frame=walk.frames[tick]; currentTick=tick;
    if(mapCtx) drawPlan(mapCtx,f,'original',walk.frames);
    if(originalCtx) drawPlayer(originalCtx,f,'original');
    if(editedCtx) drawPlayer(editedCtx,f,edit);
    if(originalCtx&&editedCtx) lens.draw([original,edited],{x:324,y:17,w:280,h:132});
    routeTitle.textContent=selected.name+'’s ghost · frame '+tick;
  }
  function inspect(finding:Finding,animate:boolean) {
    const same=selected?.name===finding.name;
    const walk=walks[finding.name];
    const target=middle(finding.window);
    const start=animate?(same&&transport?transport.tick:Math.min(walk.frames.length-1,target+88)):target;
    transport?.dispose(); selected=finding;
    factText.textContent=finding.text+'  ·  '+finding.name+' played the '+(walk.layout==='original'?'original':'moved')+' sign layout.';
    lens.clearStatus();
    transport=replayTransport('study',walk.frames.length-1,walk.hz,start,[{tick:target,label:finding.title}],draw);
    clock.replaceChildren(transport.element);
    for(const b of choices.querySelectorAll<HTMLButtonElement>('button')) {
      b.setAttribute('aria-pressed',String(b.dataset.person===finding.name));
      b.classList.toggle('at-moment',b.dataset.person===finding.name);
    }
    transport.refresh();
    if(animate) transport.follow(target,lens.reveal);
  }
  function selectEdit(next:SignEdit, initial?:Name) {
    const prior=selected?.name;
    edit=next; rows=measure(next); highlights=facts(next,rows);
    move.setAttribute('aria-pressed',String(next==='remounted')); repeat.setAttribute('aria-pressed',String(next==='paired'));
    lens.names(['Original sign',editName[next]]);
    choices.replaceChildren();
    for(const f of highlights) {
      const b=button('study-find-'+f.name.toLowerCase(),f.title,()=>inspect(f,true)); b.dataset.person=f.name; b.className='replay-mark';
      choices.append(b);
    }
    table.replaceChildren();
    const header=table.createTHead().insertRow();
    for (const label of ['Walk','Original clear look','Edited clear look','Clear during blackout']) {
      const th=el('th','',label);th.scope='col';header.append(th);
    }
    const body=table.createTBody();
    for(const row of rows) {
      const tr=body.insertRow();
      tr.insertCell().append(button('study-walk-'+row.name.toLowerCase(),row.name,()=>inspect(rowFinding(row,next),true)));
      for(const s of [row.spans.original,row.spans.edited,row.spans.restored]) tr.insertCell().textContent=seconds(row.name,s.count);
    }
    const first=highlights.find(h=>h.name===(initial??prior))??(initial?rowFinding(rows.find(r=>r.name===initial)!,next):highlights[0]);
    inspect(first,shownOnce); shownOnce=true;
  }
  const requested=names.find(n=>n.toLowerCase()===params.get('walk')?.toLowerCase());
  selectEdit(edit,requested);
  return {screen,dispose:()=>transport?.dispose()};
}
