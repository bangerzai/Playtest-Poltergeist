import assert from 'node:assert/strict';
import { copyFile, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import puppeteer from 'puppeteer-core';

const base = process.env.POLTERGEIST_URL || 'http://127.0.0.1:4173/';
const out = resolve(process.argv[2] || 'evidence/lantern-demo/decision-pass');
await mkdir(out,{recursive:true});
const temp = await mkdtemp(join(tmpdir(),'poltergeist-capture-'));
const browser = await puppeteer.launch({executablePath:process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
try {
  const page = await browser.newPage(), errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.setViewport({width:1440,height:900});
  await page.goto(base+'?mode=judge');
  await page.select('#belfry-recording','tidewire');
  await page.waitForSelector('#capture-step-035');
  const active = step => page.waitForFunction(n=>document.querySelector('.capture-pair > .replay-actions + [role=status]')?.textContent.startsWith('Step '+n),{},step);
  await active('035');
  const cdp=await page.createCDPSession();
  await cdp.send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:temp});
  await page.screenshot({path:join(out,'tidewire-tap.jpg'),type:'jpeg',quality:93});
  for(const n of ['034','036','035']) { await page.click('#capture-step-'+n); await active(n); }
  await page.click('#capture-lens-save');
  await page.waitForFunction(()=>document.querySelector('#capture-lens output')?.textContent.includes('saved'));
  const filename='poltergeist-tidewire-touch-035.png';
  let bytes;
  for(let i=0;i<40;i++){
    try {bytes=await readFile(join(temp,filename)); break;} catch {await new Promise(done=>setTimeout(done,100));}
  }
  assert(bytes?.includes(Buffer.from('tEXt')));
  await copyFile(join(temp,filename),join(out,filename));
  await page.click('.replay-record');
  const inputs=await page.$$('input[type=file]');
  assert.equal(inputs.length,2);
  await inputs[0].uploadFile(resolve('public/cases/tidewire/old-035.jpg'));
  await inputs[1].uploadFile(join(out,'tidewire-tap.jpg'));
  await page.waitForFunction(()=>document.querySelector('.capture-pair [role=status]')?.textContent.includes('same width and height in pixels'));
  await inputs[1].uploadFile(resolve('public/cases/tidewire/new-035.jpg'));
  await page.waitForSelector('#capture-lens:not([hidden])');
  const frame = await page.$('.capture-full');
  const hash=()=>page.$eval('#capture-lens canvas',c=>c.toDataURL());
  const original=await hash();
  await frame.focus(); await page.keyboard.press('ArrowRight'); assert.notEqual(await hash(),original);
  await page.type('.capture-note input','The revised button explains the missed hook.');
  await page.click('#capture-lens-save');
  await page.waitForFunction(()=>document.querySelector('#capture-lens output')?.textContent.includes('saved'));
  assert.deepEqual(errors,[]);
  const asset=await page.$eval('script[type=module]',s=>new URL(s.src).pathname.split('/').pop());
  await writeFile(join(out,'external-capture-browser.json'),JSON.stringify({asset,browser:await browser.version(),steps:['034','035','036'],sampleDownload:filename,importedLocalScreenshots:true,matchedDimensionsChecked:true,keyboardPan:true,errors},null,2)+'\n');
  console.log(asset,filename,'verified');
} finally { await browser.close(); }
