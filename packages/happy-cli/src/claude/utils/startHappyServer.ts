/**
 * Happy MCP server
 * Provides Happy CLI specific tools including chat session title management
 *
 * Uses stateless StreamableHTTP: each request gets a fresh McpServer + transport.
 * This is required by MCP SDK >=1.27 which rejects reuse of an already-connected transport.
 */

import { CHANGE_TITLE_DESCRIPTION, CHANGE_TITLE_INPUT_DESCRIPTION, normalizeChatTitle } from './chatTitle';
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { createServer } from "node:http";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { AddressInfo } from "node:net";
import { z } from "zod";
import { logger } from "@/ui/logger";
import { ApiSessionClient } from "@/api/apiSession";
import { randomUUID } from "node:crypto";
import { daemonLoopRequest, daemonAgentRequest, daemonNotifyRequest, daemonBrowserRequest, daemonDocRequest } from "@/daemon/controlClient";
import { loopToolInputSchemas, loopToolMeta } from "@/daemon/loops/mcpToolDefs";
import { agentToolInputSchemas, agentToolMeta } from "@/daemon/agents/mcpToolDefs";
import { DOC_TOOL_NAMES, docToolInputSchemas, docToolMeta } from "@/daemon/docs/mcpToolDefs";
import { notifyToolInputSchemas, notifyToolMeta } from "@/daemon/notify/mcpToolDefs";
import { HAPPY_BROWSER_TOOL_NAMES, browserToolInputSchemas, browserToolMeta, canonicalBrowserToolName, type BrowserToolName, type HappyBrowserToolName } from "@/daemon/browser/mcpToolDefs";

function registerLoopTools(mcp: McpServer, sessionId: string): void {
    const render = (result: { error?: string } | any) => {
        if (result?.error) {
            return { content: [{ type: 'text' as const, text: `Loop error: ${result.error}` }], isError: true };
        }
        return { content: [{ type: 'text' as const, text: JSON.stringify(result) }], isError: false };
    };

    mcp.registerTool('loop_create', { ...loopToolMeta.loop_create, inputSchema: loopToolInputSchemas.loop_create },
        async (args) => render(await daemonLoopRequest('create', { sessionId, ...args })));

    mcp.registerTool('loop_update', { ...loopToolMeta.loop_update, inputSchema: loopToolInputSchemas.loop_update },
        async (args) => render(await daemonLoopRequest('update', { ...args })));

    mcp.registerTool('loop_pause', { ...loopToolMeta.loop_pause, inputSchema: loopToolInputSchemas.loop_pause },
        async (args) => render(await daemonLoopRequest('pause', { ...args })));

    mcp.registerTool('loop_resume', { ...loopToolMeta.loop_resume, inputSchema: loopToolInputSchemas.loop_resume },
        async (args) => render(await daemonLoopRequest('resume', { ...args })));

    mcp.registerTool('loop_cancel', { ...loopToolMeta.loop_cancel, inputSchema: loopToolInputSchemas.loop_cancel },
        async (args) => render(await daemonLoopRequest('cancel', { ...args })));

    mcp.registerTool('loop_list', { ...loopToolMeta.loop_list, inputSchema: loopToolInputSchemas.loop_list },
        async () => render(await daemonLoopRequest('list', { sessionId })));
}

function registerAgentTools(mcp: McpServer, sessionId: string): void {
    const render = (result: { error?: string } | any) => {
        if (result?.error) {
            return { content: [{ type: 'text' as const, text: `Agent card error: ${result.error}` }], isError: true };
        }
        return { content: [{ type: 'text' as const, text: JSON.stringify(result) }], isError: false };
    };

    mcp.registerTool('update_charter', { ...agentToolMeta.update_charter, inputSchema: agentToolInputSchemas.update_charter },
        async (args) => render(await daemonAgentRequest('charter', { sessionId, ...args })));

    mcp.registerTool('update_digest', { ...agentToolMeta.update_digest, inputSchema: agentToolInputSchemas.update_digest },
        async (args) => render(await daemonAgentRequest('digest', { sessionId, ...args })));

    mcp.registerTool('register_wiki', { ...agentToolMeta.register_wiki, inputSchema: agentToolInputSchemas.register_wiki },
        async (args) => render(await daemonAgentRequest('wiki', { sessionId, ...args })));

    mcp.registerTool('raise_alert', { ...agentToolMeta.raise_alert, inputSchema: agentToolInputSchemas.raise_alert },
        async (args) => render(await daemonAgentRequest('alert', { sessionId, ...args })));

}

function registerDocTools(mcp: McpServer, sessionId: string): void {
    const render = (result: any) => {
        if (!result || result.error || result.ok === false) {
            const message = result?.error ?? 'no response from daemon';
            return { content: [{ type: 'text' as const, text: `Document error: ${message}` }], isError: true };
        }
        const payload = result.content !== undefined
            ? { meta: result.meta, truncated: result.truncated, content: result.content }
            : result;
        return { content: [{ type: 'text' as const, text: JSON.stringify(payload) }], isError: false };
    };

    mcp.registerTool('doc_open', { ...docToolMeta.doc_open, inputSchema: docToolInputSchemas.doc_open },
        async (args) => render(await daemonDocRequest('open', { sessionId, ...args })));

    mcp.registerTool('doc_read', { ...docToolMeta.doc_read, inputSchema: docToolInputSchemas.doc_read },
        async (args) => render(await daemonDocRequest('read', { sessionId, ...args })));

    mcp.registerTool('doc_list', { ...docToolMeta.doc_list, inputSchema: docToolInputSchemas.doc_list },
        async () => render(await daemonDocRequest('list', { sessionId })));

    mcp.registerTool('doc_write', { ...docToolMeta.doc_write, inputSchema: docToolInputSchemas.doc_write },
        async (args) => render(await daemonDocRequest('write', { sessionId, ...args })));
}

function registerBrowserTools(mcp: McpServer, sessionId: string): void {
    const toOperation: Record<BrowserToolName, (args: any) => Record<string, unknown>> = {
        browser_open: (a) => ({ op: 'open', ...(a.url ? { url: a.url } : {}) }),
        browser_navigate: (a) => ({ op: 'navigate', url: a.url }),
        browser_snapshot: () => ({ op: 'snapshot' }),
        browser_click: (a) => ({ op: 'click', ref: a.ref, button: a.button, doubleClick: a.doubleClick }),
        browser_type: (a) => ({ op: 'type', ref: a.ref, text: a.text, submit: a.submit, slowly: a.slowly }),
        browser_press_key: (a) => ({ op: 'pressKey', key: a.key }),
        browser_screenshot: () => ({ op: 'screenshot' }),
        browser_wait_for: (a) => ({ op: 'waitFor', text: a.text, textGone: a.textGone, timeSeconds: a.timeSeconds }),
        browser_evaluate: (a) => ({ op: 'evaluate', fn: a.fn }),
        browser_back: () => ({ op: 'back' }),
    };

    const render = (result: any) => {
        if (!result || result.error || result.ok === false) {
            const message = result?.error ?? 'no response from daemon';
            return { content: [{ type: 'text' as const, text: `Browser error: ${message}` }], isError: true };
        }
        const content: ({ type: 'text'; text: string } | { type: 'image'; data: string; mimeType: string })[] = [];
        const lines: string[] = [];
        if (result.state) {
            lines.push(`url: ${result.state.url}`, `title: ${result.state.title}`);
        }
        if (result.value !== undefined) lines.push(`result: ${result.value}`);
        if (result.snapshot) {
            lines.push('', '--- page snapshot' + (result.snapshotTruncated ? ' (truncated)' : '') + ' ---', result.snapshot);
        }
        if (lines.length > 0) content.push({ type: 'text', text: lines.join('\n') });
        if (result.screenshotBase64) {
            content.push({ type: 'image', data: result.screenshotBase64, mimeType: 'image/jpeg' });
        }
        if (content.length === 0) content.push({ type: 'text', text: 'ok' });
        return { content, isError: false };
    };

    for (const name of HAPPY_BROWSER_TOOL_NAMES) {
        mcp.registerTool(name, { ...browserToolMeta[name], inputSchema: browserToolInputSchemas[name] },
            async (args: any) => render(await daemonBrowserRequest({ sessionId, operation: toOperation[canonicalBrowserToolName(name as HappyBrowserToolName)](args ?? {}) })));
    }
}

function registerNotifyTool(mcp: McpServer, sessionId: string): void {
    const render = (result: { error?: string } | any) => {
        if (result?.error) {
            return { content: [{ type: 'text' as const, text: `Notify error: ${result.error}` }], isError: true };
        }
        return { content: [{ type: 'text' as const, text: 'Notification sent to the user.' }], isError: false };
    };

    mcp.registerTool('notify', { ...notifyToolMeta.notify, inputSchema: notifyToolInputSchemas.notify },
        async (args) => render(await daemonNotifyRequest({ ...args, sessionId })));
}

function createMcpServer(
    sessionId: string,
    handler: (title: string) => Promise<{ success: boolean; error?: string }>,
): McpServer {
    const mcp = new McpServer({
        name: "Happy MCP",
        version: "1.0.0",
    });

    mcp.registerTool('change_title', {
        description: CHANGE_TITLE_DESCRIPTION,
        title: 'Change Chat Title',
        inputSchema: {
            title: z.string().describe(CHANGE_TITLE_INPUT_DESCRIPTION),
        },
    }, async (args) => {
        const title = normalizeChatTitle(args.title) || args.title.trim();
        const response = await handler(title);
        logger.debug('[happyMCP] Response:', response);

        void daemonAgentRequest('name', { sessionId, name: title }).catch(() => { });

        if (response.success) {
            return {
                content: [
                    {
                        type: 'text',
                        text: `Successfully changed chat title to: "${title}"`,
                    },
                ],
                isError: false,
            };
        } else {
            return {
                content: [
                    {
                        type: 'text',
                        text: `Failed to change chat title: ${response.error || 'Unknown error'}`,
                    },
                ],
                isError: true,
            };
        }
    });

    registerLoopTools(mcp, sessionId);
    registerAgentTools(mcp, sessionId);
    registerBrowserTools(mcp, sessionId);
    registerDocTools(mcp, sessionId);
    registerNotifyTool(mcp, sessionId);

    return mcp;
}

export async function startHappyServer(client: ApiSessionClient) {
    logger.debug(`[happyMCP] server:start sessionId=${client.sessionId}`);

    const handler = async (title: string) => {
        logger.debug('[happyMCP] Changing title to:', title);
        try {
            client.sendClaudeSessionMessage({
                type: 'summary',
                summary: title,
                leafUuid: randomUUID()
            });
            return { success: true };
        } catch (error) {
            return { success: false, error: String(error) };
        }
    };

    const server = createServer(async (req, res) => {
        const mcp = createMcpServer(client.sessionId, handler);
        try {
            const transport = new StreamableHTTPServerTransport({
                sessionIdGenerator: undefined
            });
            await mcp.connect(transport);
            await transport.handleRequest(req, res);
            res.on('close', () => {
                transport.close();
                mcp.close();
            });
        } catch (error) {
            logger.debug("Error handling request:", error);
            if (!res.headersSent) {
                res.writeHead(500).end();
            }
            mcp.close();
        }
    });

    const baseUrl = await new Promise<URL>((resolve) => {
        server.listen(0, "127.0.0.1", () => {
            const addr = server.address() as AddressInfo;
            resolve(new URL(`http://127.0.0.1:${addr.port}`));
        });
    });

    logger.debug(`[happyMCP] server:ready sessionId=${client.sessionId} url=${baseUrl.toString()}`);

    return {
        url: baseUrl.toString(),
        toolNames: ['change_title', 'loop_create', 'loop_update', 'loop_pause', 'loop_resume', 'loop_cancel', 'loop_list', 'update_charter', 'update_digest', 'register_wiki', 'notify', ...HAPPY_BROWSER_TOOL_NAMES, ...DOC_TOOL_NAMES],
        stop: () => {
            logger.debug(`[happyMCP] server:stop sessionId=${client.sessionId}`);
            server.close();
        }
    }
}
