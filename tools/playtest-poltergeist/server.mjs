import {readFile, realpath} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {McpServer} from "@modelcontextprotocol/sdk/server/mcp.js";
import {StdioServerTransport} from "@modelcontextprotocol/sdk/server/stdio.js";
import {z} from "zod";
import {findFrame, loadRun, reviewRun, reviewStudy} from "./journal.mjs";
import {captureFrame, captureMoment, compareCaptures, describeCaptureFile, loadCapture} from "./captures.mjs";

const server = new McpServer({name:"playtest-poltergeist",version:"1.1.0"});
// Workspace MCP starts in the game. A Power starts in its installed package.
async function recordingRoot() {
  const location = process.argv[2];
  if (location !== "--client-root") return realpath(location ?? process.cwd());
  if (process.env.PLAYTEST_WORKSPACE && process.env.PLAYTEST_WORKSPACE !== "${PLAYTEST_WORKSPACE}") {
    return realpath(process.env.PLAYTEST_WORKSPACE);
  }
  if (server.server.getClientCapabilities()?.roots) {
    const {roots} = await server.server.listRoots();
    const local = roots.filter(root => root.uri.startsWith("file:"));
    if (local.length === 1) return realpath(fileURLToPath(local[0].uri));
  }
  throw new Error("Set PLAYTEST_WORKSPACE to the game workspace before launching a client that does not advertise a single local MCP root.");
}
const journal = z.string().min(1).describe("Path from the game workspace to a recording's gestures.json");
const windowGestures = z.number().int().min(1).max(200).default(8);
const annotations = {readOnlyHint:true, destructiveHint:false, idempotentHint:true, openWorldHint:false};

function result(value) { return {content:[{type:"text",text:JSON.stringify(value,null,2)}]}; }

server.registerTool("review_touch_run",{
  description:"Find the first eligible missed hook, the next deliberate gesture, and the first later attachment in one TideWire recording. Returns exact journal steps, recorded messages, intentions and available screenshot paths.",
  inputSchema:{journal,windowGestures},annotations,
},async ({journal,windowGestures})=>result(await reviewRun(await recordingRoot(),journal,windowGestures)));

server.registerTool("read_playtest_frame",{
  description:"Return the saved game screen for a journal step as an actual image. A missing image is reported explicitly. Use this to check what was visible.",
  inputSchema:{journal,step:z.number().int().nonnegative()},annotations,
},async ({journal,step})=>{
  const root=await recordingRoot();
  const run=await loadRun(root,journal);
  if (!run.rows.some(r=>r.step===step)) throw new Error("That step is absent from the journal.");
  const frame=await findFrame(root,run.name,step);
  if (!frame) return result({journal:run.name,step,frame:null,message:"No screenshot was retained for this step."});
  return {content:[{type:"text",text:JSON.stringify({journal:run.name,step,frame:frame.name})},
    {type:"image",mimeType:frame.mimeType,data:(await readFile(frame.file)).toString("base64")}]};
});

server.registerTool("compare_touch_runs",{
  description:"Compute first-miss recovery from the source gestures for each supplied recording and group the observed counts by build. Waits are not gestures. Supply the build label from the study assignment.",
  inputSchema:{recordings:z.array(z.object({arm:z.string().min(1).max(80),journal})).min(1).max(64),windowGestures},annotations,
},async ({recordings,windowGestures})=>result(await reviewStudy(await recordingRoot(),recordings,windowGestures)));

const capture = z.string().min(1).describe("Path from the game workspace to a .poltergeist.json or .poltergeist.zip capture");
const mark = z.string().min(1).max(200).optional().describe("Mark label the game recorded, such as takeoff");
const occurrence = z.number().int().min(1).max(100000).optional().describe("Which occurrence of that mark label, counting from 1 (default 1)");
const t = z.number().nonnegative().optional().describe("Time in milliseconds from the start of the capture, instead of a mark");

server.registerTool("describe_capture",{
  description:"Summarise one Poltergeist capture (.poltergeist.json or .poltergeist.zip): game, build, format version, start time, length, picture size, frames and rate, input counts by kind, every mark with its occurrence, every tracked thing, whether a camera was reported, and the world unit.",
  inputSchema:{capture},annotations,
},async ({capture})=>{
  const loaded=await loadCapture(await recordingRoot(),capture);
  return result(describeCaptureFile(loaded.name,loaded.capture));
});

server.registerTool("capture_moment",{
  description:"State what was drawn at one moment of a capture, given a mark label (with occurrence) or a time in milliseconds: the frame on screen, inputs within half a second, the reported camera, and for each tracked thing its state word, the app's sentence and when it next becomes fully drawn. Says what was drawn, not what the player noticed.",
  inputSchema:{capture,mark,occurrence,t},annotations,
},async ({capture,mark,occurrence,t})=>{
  const loaded=await loadCapture(await recordingRoot(),capture);
  return result(captureMoment(loaded.name,loaded.capture,{mark,occurrence,t}));
});

server.registerTool("compare_captures",{
  description:"Match the same mark in two captures the way the capture screen does and give each tracked thing's state and sentence for build A and build B side by side, with 'not reported' where a build never tracked that name.",
  inputSchema:{a:capture,b:capture,mark:z.string().min(1).max(200).describe("Mark label the game recorded, such as takeoff"),occurrence},annotations,
},async ({a,b,mark,occurrence})=>{
  const root=await recordingRoot();
  const first=await loadCapture(root,a);
  const second=await loadCapture(root,b);
  return result(compareCaptures(first,second,{mark,occurrence}));
});

server.registerTool("read_capture_frame",{
  description:"Return the picture on screen at one moment of a capture. A version 1 capture returns the JPEG as an image with its frame number and time. A version 2 capture keeps pictures inside its video, so this returns the frame number and time and points to the capture screen.",
  inputSchema:{capture,mark,occurrence,t},annotations,
},async ({capture,mark,occurrence,t})=>{
  const loaded=await loadCapture(await recordingRoot(),capture);
  const {info,image}=captureFrame(loaded.name,loaded.capture,{mark,occurrence,t});
  if (!image) return result(info);
  return {content:[{type:"text",text:JSON.stringify(info)},{type:"image",mimeType:image.mimeType,data:image.data}]};
});

await server.connect(new StdioServerTransport());
