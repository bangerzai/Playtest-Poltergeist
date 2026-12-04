import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {openAsBlob} from "node:fs";
import {readFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {Client} from "@modelcontextprotocol/sdk/client/index.js";
import {StdioClientTransport} from "@modelcontextprotocol/sdk/client/stdio.js";
import {readCaptureFile} from "./lib/readFile.js";

const root=fileURLToPath(new URL("../../",import.meta.url));
const journal="evidence/tidewire-touch-study-20261126/lark/gestures.json";
const samples="public/captures/";
const basis="From the camera and positions the game reported. A thing is called drawn only where the game also reported what covers it. This says what was drawn, not what the player noticed.";
const client=new Client({name:"poltergeist-protocol-check",version:"1"});
const transport=new StdioClientTransport({command:process.execPath,args:[fileURLToPath(new URL("server.mjs",import.meta.url)),root]});
await client.connect(transport);
try {
  const listed=(await client.listTools()).tools;
  const advertised=listed.map(t=>t.name).sort();
  assert.deepEqual(advertised,["capture_moment","compare_captures","compare_touch_runs","describe_capture",
    "read_capture_frame","read_playtest_frame","review_touch_run"]);
  const annotationsOf=name=>listed.find(t=>t.name===name).annotations;
  const journalAnnotations=annotationsOf("review_touch_run");
  for (const name of ["describe_capture","capture_moment","compare_captures","read_capture_frame"]) {
    assert.equal(annotationsOf(name)?.readOnlyHint,true,name+" is read-only");
    assert.deepEqual(annotationsOf(name),journalAnnotations,name+" shares the journal tools' annotations");
  }
  const invoke=(name,args)=>client.callTool({name,arguments:args});
  const review=JSON.parse((await invoke("review_touch_run",{journal})).content[0].text);
  assert.equal(review.firstMiss.step,11);assert.equal(review.firstMiss.screenMessage,"Missed · Lower the hook");
  assert.equal(review.nextInput.step,12);assert.equal(review.nextInput.control,"Lower");assert.equal(review.gesturesToRecovery,17);
  const image=(await invoke("read_playtest_frame",{journal,step:11})).content.find(c=>c.type==="image");
  assert.equal(image?.mimeType,"image/jpeg");
  const actual=Buffer.from(image.data,"base64");
  assert.deepEqual(actual,await readFile(new URL("../../"+review.firstMiss.frame,import.meta.url)));
  const hash=createHash("sha256").update(actual).digest("hex");
  const absent=JSON.parse((await invoke("read_playtest_frame",{journal,step:1})).content[0].text);
  assert.equal(absent.frame,null);
  assert.ok((await invoke("review_touch_run",{journal:"../gestures.json"})).isError);
  assert.ok((await invoke("compare_touch_runs",{recordings:[{arm:"revised",journal},{arm:"revised",journal}]})).isError);

  // Captures written by the Poltergeist recorder.
  const ok=async (name,args)=>{
    const res=await invoke(name,args);
    assert.ok(!res.isError,name+" failed: "+res.content?.[0]?.text);
    return res;
  };
  const json=async (name,args)=>JSON.parse((await ok(name,args)).content[0].text);
  const refusal=async (name,args)=>{
    const res=await invoke(name,args);
    assert.ok(res.isError,name+" should refuse "+JSON.stringify(args));
    return res.content[0].text;
  };
  const marksOf=d=>d.marks.map(m=>[m.label,m.occurrence]);
  const described={};
  for (const [file,version] of [["demo-a.poltergeist.json",1],["webgl-b.poltergeist.zip",2]]) {
    const d=await json("describe_capture",{capture:samples+file});
    assert.equal(d.version,version);
    assert.deepEqual(marksOf(d),[["takeoff",1],["landed",1]]);
    assert.deepEqual(d.tracks.map(t=>t.name),["player","landing"]);
    assert.equal(d.basis,basis);
    described[file]={version:d.version,marks:d.marks.map(m=>m.label),tracks:d.tracks.map(t=>t.name),
      frames:d.frames,inputs:d.inputs.total,summary:d.summary};
  }

  const landingAt=async file=>{
    const m=await json("capture_moment",{capture:samples+file,mark:"takeoff"});
    assert.equal(m.basis,basis);
    return m.things.find(th=>th.name==="landing");
  };
  const landingA=await landingAt("demo-a.poltergeist.json");
  const landingB=await landingAt("demo-b.poltergeist.json");
  assert.equal(landingA.state,"outside the view");
  assert.ok(landingA.sentence.includes("30 px below the screen"),landingA.sentence);
  assert.equal(landingB.state,"fully drawn");

  const compared=await json("compare_captures",{a:samples+"webgl-a.poltergeist.zip",b:samples+"webgl-b.poltergeist.zip",mark:"takeoff"});
  const pairLanding=compared.things.find(th=>th.name==="landing");
  assert.equal(pairLanding.a.state,"outside the view");
  assert.equal(pairLanding.b.state,"fully drawn");
  assert.equal(compared.match.sentence,"Both at 'takeoff': build A after 3.1 s, build B after 1.7 s.");
  assert.equal(compared.basis,basis);

  const v1=(await ok("read_capture_frame",{capture:samples+"demo-a.poltergeist.json",mark:"takeoff"})).content;
  const v1Info=JSON.parse(v1.find(c=>c.type==="text").text);
  const v1Image=v1.find(c=>c.type==="image");
  assert.equal(v1Image?.mimeType,"image/jpeg");
  assert.ok(v1Info.basis===basis);
  const stored=JSON.parse(await readFile(new URL("../../"+samples+"demo-a.poltergeist.json",import.meta.url),"utf8")).frames[v1Info.frame-1].image;
  const frameBytes=Buffer.from(v1Image.data,"base64");
  assert.deepEqual(frameBytes,Buffer.from(stored.slice(stored.indexOf(",")+1),"base64"));
  const v2=(await ok("read_capture_frame",{capture:samples+"webgl-a.poltergeist.zip",mark:"takeoff"})).content;
  assert.ok(!v2.some(c=>c.type==="image"));
  const v2Text=v2.map(c=>c.text).join("\n");
  assert.ok(v2Text.includes("?mode=judge&replay=capture"),v2Text);
  assert.ok(v2Text.includes(basis));
  const v2Info=JSON.parse(v2[0].text);

  const missing=await refusal("describe_capture",{capture:samples+"missing.poltergeist.json"});
  assert.ok(missing.includes(samples+"missing.poltergeist.json"),missing);
  const outside=await refusal("describe_capture",{capture:"../outside.poltergeist.json"});
  const expectedRefusal=await readCaptureFile(await openAsBlob(fileURLToPath(new URL("../../"+journal,import.meta.url))));
  assert.equal(expectedRefusal.ok,false);
  const notCapture=await refusal("describe_capture",{capture:journal});
  assert.equal(notCapture,expectedRefusal.message);
  const noMark=await refusal("capture_moment",{capture:samples+"demo-a.poltergeist.json",mark:"liftoff"});
  assert.ok(noMark.includes("'liftoff'")&&noMark.includes("'takeoff'"),noMark);

  console.log(JSON.stringify({server:client.getServerVersion(),tools:advertised,journal,missStep:review.firstMiss.step,
    nextStep:review.nextInput.step,nextControl:review.nextInput.control,gesturesToAttachment:review.gesturesToRecovery,
    image:review.firstMiss.frame,imageSha256:hash,missingImageReported:true,
    captures:{
      described,
      takeoff:{"demo-a":{state:landingA.state,sentence:landingA.sentence},"demo-b":{state:landingB.state,sentence:landingB.sentence}},
      compared:{a:compared.a.capture,b:compared.b.capture,match:compared.match.sentence,
        landing:{a:pairLanding.a.state,b:pairLanding.b.state}},
      frames:{"demo-a":{frame:v1Info.frame,of:v1Info.frames,mimeType:v1Image.mimeType,
        sha256:createHash("sha256").update(frameBytes).digest("hex"),equalsStoredFrame:true},
        "webgl-a":{frame:v2Info.frame,of:v2Info.frames,image:false,namesCaptureScreen:true}},
      refusals:{missing,outside,notCapture,noMark}
    }},null,2));
} finally {await client.close();}
