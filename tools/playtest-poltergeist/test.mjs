import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {Client} from "@modelcontextprotocol/sdk/client/index.js";
import {StdioClientTransport} from "@modelcontextprotocol/sdk/client/stdio.js";

const root=fileURLToPath(new URL("../../",import.meta.url));
const journal="evidence/tidewire-touch-study-20261126/lark/gestures.json";
const client=new Client({name:"poltergeist-protocol-check",version:"1"});
const transport=new StdioClientTransport({command:process.execPath,args:[fileURLToPath(new URL("server.mjs",import.meta.url)),root]});
await client.connect(transport);
try {
  const advertised=(await client.listTools()).tools.map(t=>t.name).sort();
  assert.deepEqual(advertised,["compare_touch_runs","read_playtest_frame","review_touch_run"]);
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
  console.log(JSON.stringify({server:client.getServerVersion(),tools:advertised,journal,missStep:review.firstMiss.step,
    nextStep:review.nextInput.step,nextControl:review.nextInput.control,gesturesToAttachment:review.gesturesToRecovery,
    image:review.firstMiss.frame,imageSha256:hash,missingImageReported:true},null,2));
} finally {await client.close();}
