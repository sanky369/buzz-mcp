import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { startJobBroker } from "./jobBroker.js";
import { mutationTool, toolSchemas, ToolName, validateToolCall } from "./toolSchemas.js";
import { handlePlanningTool } from "./planningHandlers.js";

const broker = startJobBroker(Number(process.env.PREMIERE_BRIDGE_PORT ?? 48731));

const server = new McpServer({
  name: "premiere-pro-automation",
  version: "0.1.0"
});

function registerTool(name: ToolName, description: string) {
  server.tool(name, description, (toolSchemas[name] as any).shape, async (args: unknown) => {
    const parsedArgs = validateToolCall(name, args);
    if (!mutationTool(name)) {
      const result = await handlePlanningTool(name, parsedArgs);
      if (result.handled) {
        return {
          content: [
            {
              type: "text" as const,
              text: JSON.stringify({
                tool: name,
                status: "completed",
                result: result.payload
              }, null, 2)
            }
          ]
        };
      }
    }
    const job = broker.enqueue(name, parsedArgs);
    return {
      content: [
        {
          type: "text" as const,
          text: JSON.stringify({
            jobId: job.id,
            status: job.status,
            tool: job.tool,
            mutation: job.mutation,
            message: job.mutation
              ? "Queued for Premiere CEP execution."
              : "Queued as a planning/support job. External worker may complete this without mutating Premiere."
          }, null, 2)
        }
      ]
    };
  });
}

registerTool("transcribe_media", "Transcribe a local audio or video file into timestamped transcript segments for transcript-based editing.");
registerTool("analyze_transcript", "Analyze transcript segments and produce edit decisions for takes, repetitions, mistakes, silences, and narrative order.");
registerTool("assemble_a_roll", "Assemble a clean A-roll by keeping approved ranges and removing rejected ranges from a duplicated sequence.");
registerTool("remove_silence", "Remove silence ranges and optionally ripple-delete gaps from the target sequence.");
registerTool("reorder_clips", "Reorder timeline clips into a transcript-derived narrative order.");
registerTool("cleanup_artifacts", "Remove orphan audio fragments, micro-clips, redundant fragments, and flash frames.");
registerTool("generate_graphic_asset", "Create a generated graphic asset request for a timeline range.");
registerTool("search_stock_footage", "Search a stock footage provider for contextual B-roll candidates.");
registerTool("download_stock_footage", "Download a selected stock footage result and persist adjacent license metadata.");
registerTool("insert_b_roll", "Import and insert a B-roll or generated asset file over a timeline segment.");
registerTool("apply_effects", "Apply transitions, scale zooms, and other standard effects to clips.");
registerTool("create_review_marker", "Create a human-review marker on the target sequence.");
registerTool("get_timeline_snapshot", "Read the active Premiere sequence tracks, clip indexes, names, and timeline ranges.");

const transport = new StdioServerTransport();
await server.connect(transport);
