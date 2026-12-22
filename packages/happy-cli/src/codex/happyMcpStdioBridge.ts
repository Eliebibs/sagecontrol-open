/**
 * Happy MCP STDIO Bridge
 *
 * Minimal STDIO MCP server exposing a single tool `change_title`.
 * On invocation it forwards the tool call to an existing Happy HTTP MCP server
 * using the StreamableHTTPClientTransport.
 *
 * Configure the target HTTP MCP URL via env var `HAPPY_HTTP_MCP_URL` or
 * via CLI flag `--url <http://127.0.0.1:PORT>`.
 *
 * Note: This process must not print to stdout as it would break MCP STDIO.
 */

import { CHANGE_TITLE_DESCRIPTION, CHANGE_TITLE_INPUT_DESCRIPTION } from '@/claude/utils/chatTitle';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { z } from 'zod';
import { loopToolInputSchemas, loopToolMeta, LOOP_TOOL_NAMES } from '@/daemon/loops/mcpToolDefs';
import { agentToolInputSchemas, agentToolMeta, AGENT_TOOL_NAMES } from '@/daemon/agents/mcpToolDefs';
import { notifyToolInputSchemas, notifyToolMeta, NOTIFY_TOOL_NAMES } from '@/daemon/notify/mcpToolDefs';
import { HAPPY_BROWSER_TOOL_NAMES, browserToolInputSchemas, browserToolMeta, canonicalBrowserToolName, type HappyBrowserToolName } from '@/daemon/browser/mcpToolDefs';
import { DOC_TOOL_NAMES, docToolInputSchemas, docToolMeta } from '@/daemon/docs/mcpToolDefs';

function parseArgs(argv: string[]): { url: string | null } {
  let url: string | null = null;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--url' && i + 1 < argv.length) {
      url = argv[i + 1];
      i++;
    }
  }
  return { url };
}

async function main() {
  // Resolve target HTTP MCP URL
  const { url: urlFromArgs } = parseArgs(process.argv.slice(2));
  const baseUrl = urlFromArgs || process.env.HAPPY_HTTP_MCP_URL || '';

  if (!baseUrl) {
    // Write to stderr; never stdout.
    process.stderr.write(
      '[happy-mcp] Missing target URL. Set HAPPY_HTTP_MCP_URL or pass --url <http://127.0.0.1:PORT>\n'
    );
    process.exit(2);
  }

  let httpClient: Client | null = null;

  async function ensureHttpClient(): Promise<Client> {
    if (httpClient) return httpClient;
    const client = new Client(
      { name: 'happy-stdio-bridge', version: '1.0.0' },
      { capabilities: {} }
    );

    const transport = new StreamableHTTPClientTransport(new URL(baseUrl));
    await client.connect(transport);
    httpClient = client;
    return client;
  }

  // Create STDIO MCP server
  const server = new McpServer({
    name: 'Happy MCP Bridge',
    version: '1.0.0',
  });

  // Register the single tool and forward to HTTP MCP
  server.registerTool(
    'change_title',
    {
      description: CHANGE_TITLE_DESCRIPTION,
      title: 'Change Chat Title',
      inputSchema: {
        title: z.string().describe(CHANGE_TITLE_INPUT_DESCRIPTION),
      },
    },
    async (args) => {
      try {
        const client = await ensureHttpClient();
        const response = await client.callTool({ name: 'change_title', arguments: args });
        // Pass-through response from HTTP server
        return response as any;
      } catch (error) {
        return {
          content: [
            { type: 'text', text: `Failed to change chat title: ${error instanceof Error ? error.message : String(error)}` },
          ],
          isError: true,
        };
      }
    }
  );

  for (const name of LOOP_TOOL_NAMES) {
    server.registerTool(
      name,
      { ...loopToolMeta[name], inputSchema: loopToolInputSchemas[name] },
      async (args: Record<string, unknown>) => {
        try {
          const client = await ensureHttpClient();
          const response = await client.callTool({ name, arguments: args });
          return response as any;
        } catch (error) {
          return {
            content: [
              { type: 'text', text: `Loop tool ${name} failed: ${error instanceof Error ? error.message : String(error)}` },
            ],
            isError: true,
          };
        }
      },
    );
  }

  for (const name of AGENT_TOOL_NAMES) {
    server.registerTool(
      name,
      { ...agentToolMeta[name], inputSchema: agentToolInputSchemas[name] },
      async (args: Record<string, unknown>) => {
        try {
          const client = await ensureHttpClient();
          const response = await client.callTool({ name, arguments: args });
          return response as any;
        } catch (error) {
          return {
            content: [
              { type: 'text', text: `Agent tool ${name} failed: ${error instanceof Error ? error.message : String(error)}` },
            ],
            isError: true,
          };
        }
      },
    );
  }

  for (const name of DOC_TOOL_NAMES) {
    server.registerTool(
      name,
      { ...docToolMeta[name], inputSchema: docToolInputSchemas[name] },
      async (args: Record<string, unknown>) => {
        try {
          const client = await ensureHttpClient();
          const response = await client.callTool({ name, arguments: args });
          return response as any;
        } catch (error) {
          return {
            content: [
              { type: 'text', text: `Document tool ${name} failed: ${error instanceof Error ? error.message : String(error)}` },
            ],
            isError: true,
          };
        }
      },
    );
  }

  for (const name of NOTIFY_TOOL_NAMES) {
    server.registerTool(
      name,
      { ...notifyToolMeta[name], inputSchema: notifyToolInputSchemas[name] },
      async (args: Record<string, unknown>) => {
        try {
          const client = await ensureHttpClient();
          const response = await client.callTool({ name, arguments: args });
          return response as any;
        } catch (error) {
          return {
            content: [
              { type: 'text', text: `Notify tool ${name} failed: ${error instanceof Error ? error.message : String(error)}` },
            ],
            isError: true,
          };
        }
      },
    );
  }

  for (const name of HAPPY_BROWSER_TOOL_NAMES) {
    server.registerTool(
      name,
      { ...browserToolMeta[name], inputSchema: browserToolInputSchemas[name] },
      async (args: Record<string, unknown>) => {
        try {
          const client = await ensureHttpClient();
          const response = await client.callTool({ name: canonicalBrowserToolName(name as HappyBrowserToolName), arguments: args });
          return response as any;
        } catch (error) {
          return {
            content: [
              { type: 'text', text: `Browser tool ${name} failed: ${error instanceof Error ? error.message : String(error)}` },
            ],
            isError: true,
          };
        }
      },
    );
  }

  // Start STDIO transport
  const stdio = new StdioServerTransport();
  await server.connect(stdio);
}

// Start and surface fatal errors to stderr only
main().catch((err) => {
  try {
    process.stderr.write(`[happy-mcp] Fatal: ${err instanceof Error ? err.message : String(err)}\n`);
  } finally {
    process.exit(1);
  }
});
