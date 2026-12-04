import {readFile, realpath} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {McpServer} from "@modelcontextprotocol/sdk/server/mcp.js";
import {StdioServerTransport} from "@modelcontextprotocol/sdk/server/stdio.js";
import {z} from "zod";
import {findFrame, loadRun, reviewRun, reviewStudy} from "./journal.mjs";

const server = new McpServer({name:"playtest-poltergeist",version:"1.0.0"});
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

await server.connect(new StdioServerTransport());
