/**
 * HTTP control server for daemon management
 * Provides endpoints for listing sessions, stopping sessions, and daemon shutdown
 */

import fastify, { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { serializerCompiler, validatorCompiler, ZodTypeProvider } from 'fastify-type-provider-zod';
import { logger } from '@/ui/logger';
import { Metadata } from '@/api/types';
import { decodeBase64 } from '@/api/encryption';
import { TrackedSession, SessionEncryptionData, SessionWebhookRejection } from './types';
import { SpawnSessionOptions, SpawnSessionResult } from '@/modules/common/registerCommonHandlers';
import type { LoopScheduler } from './loops/scheduler';
import type { AgentManager } from './agents/manager';
import { BrowserOpSchema, makeFileDocId } from '@slopus/happy-wire';
import type { BrowserService } from './browser/service';
import { docList, docRead, docWatch, docWrite } from './docs/docStore';
import { requestDocFocus } from './docs/docFocus';

export function startDaemonControlServer({
  getChildren,
  stopSession,
  respawnSession,
  spawnSession,
  requestShutdown,
  onHappySessionWebhook,
  loopScheduler,
  agentManager,
  browserService,
  notifyAllDevices,
}: {
  getChildren: () => TrackedSession[];
  stopSession: (sessionId: string) => boolean;
  respawnSession: (sessionId: string) => Promise<{ ok: boolean; error?: string }>;
  spawnSession: (options: SpawnSessionOptions) => Promise<SpawnSessionResult>;
  requestShutdown: () => void;
  onHappySessionWebhook: (
    sessionId: string,
    metadata: Metadata,
    encryption?: SessionEncryptionData,
  ) => SessionWebhookRejection | undefined;
  loopScheduler: LoopScheduler;
  agentManager: AgentManager;
  browserService: BrowserService;
  notifyAllDevices: (title: string, body: string, sessionId?: string) => void;
}): Promise<{ port: number; stop: () => Promise<void> }> {
  return new Promise((resolve) => {
    const app = fastify({
      logger: false // We use our own logger
    });

    // Set up Zod type provider
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    const typed = app.withTypeProvider<ZodTypeProvider>();

    // Session reports itself after creation
    typed.post('/session-started', {
      schema: {
        body: z.object({
          sessionId: z.string(),
          metadata: z.any(),
          encryption: z.object({
            encryptionKey: z.string(),
            encryptionVariant: z.enum(['legacy', 'dataKey']),
            seq: z.number(),
            metadataVersion: z.number(),
            agentStateVersion: z.number(),
          }).optional()
        }),
        response: {
          200: z.union([
            z.object({ status: z.literal('ok') }),
            z.object({
              status: z.literal('rejected'),
              reason: z.literal('session-already-owned'),
              ownerPid: z.number(),
              ownerStartToken: z.string(),
            }),
          ])
        }
      }
    }, async (request) => {
      const { sessionId, metadata, encryption } = request.body;

      logger.debug(`[CONTROL SERVER] Session started: ${sessionId}`);

      let encryptionData: SessionEncryptionData | undefined;
      if (encryption) {
        encryptionData = {
          encryptionKey: decodeBase64(encryption.encryptionKey),
          encryptionVariant: encryption.encryptionVariant,
          seq: encryption.seq,
          metadataVersion: encryption.metadataVersion,
          agentStateVersion: encryption.agentStateVersion,
        };
      }

      const rejection = onHappySessionWebhook(sessionId, metadata, encryptionData);
      if (rejection) {
        logger.debug(`[CONTROL SERVER] Rejected ${sessionId}: owned by PID ${rejection.ownerPid}`);
        return { status: 'rejected' as const, ...rejection };
      }

      return { status: 'ok' as const };
    });

    // List all tracked sessions
    typed.post('/list', {
      schema: {
        response: {
          200: z.object({
            children: z.array(z.object({
              startedBy: z.string(),
              happySessionId: z.string(),
              pid: z.number()
            }))
          })
        }
      }
    }, async () => {
      const children = getChildren();
      logger.debug(`[CONTROL SERVER] Listing ${children.length} sessions`);
      return { 
        children: children
          .filter(child => child.happySessionId !== undefined)
          .map(child => ({
            startedBy: child.startedBy,
            happySessionId: child.happySessionId!,
            pid: child.pid
          }))
      }
    });

    // Stop specific session
    typed.post('/stop-session', {
      schema: {
        body: z.object({
          sessionId: z.string()
        }),
        response: {
          200: z.object({
            success: z.boolean()
          })
        }
      }
    }, async (request) => {
      const { sessionId } = request.body;

      logger.debug(`[CONTROL SERVER] Stop session request: ${sessionId}`);
      const success = stopSession(sessionId);
      return { success };
    });

    typed.post('/respawn-session', {
      schema: {
        body: z.object({ sessionId: z.string() }),
        response: { 200: z.object({ ok: z.boolean(), error: z.string().optional() }) },
      },
    }, async (request) => {
      const { sessionId } = request.body;
      logger.debug(`[CONTROL SERVER] Respawn session request: ${sessionId}`);
      return respawnSession(sessionId);
    });

    // Spawn new session
    typed.post('/spawn-session', {
      schema: {
        body: z.object({
          directory: z.string(),
          sessionId: z.string().optional(),
          agent: z.enum(['claude', 'codex', 'gemini', 'openclaw', 'agy', 'kimi']).optional(),
          permissionMode: z.string().optional(),
          modelMode: z.string().optional(),
          effortLevel: z.string().optional(),
          environmentVariables: z.record(z.string(), z.string()).optional(),
          resumeClaudeSessionId: z.string().optional(),
          parentSessionId: z.string().optional(),
          machineId: z.string().optional(),
        }),
        response: {
          200: z.object({
            success: z.boolean(),
            sessionId: z.string().optional(),
            approvedNewDirectoryCreation: z.boolean().optional()
          }),
          409: z.object({
            success: z.boolean(),
            requiresUserApproval: z.boolean().optional(),
            actionRequired: z.string().optional(),
            directory: z.string().optional()
          }),
          500: z.object({
            success: z.boolean(),
            error: z.string().optional()
          })
        }
      }
    }, async (request, reply) => {
      const { directory, sessionId, agent, permissionMode, modelMode, effortLevel, environmentVariables, resumeClaudeSessionId, parentSessionId, machineId } = request.body;

      logger.debug(`[CONTROL SERVER] Spawn session request: dir=${directory}, sessionId=${sessionId || 'new'}, agent=${agent || 'default'}`);
      const result = await spawnSession({ directory, sessionId, agent, permissionMode, modelMode, effortLevel, environmentVariables, resumeClaudeSessionId, parentSessionId, machineId });

      switch (result.type) {
        case 'success':
          // Check if sessionId exists, if not return error
          if (!result.sessionId) {
            reply.code(500);
            return {
              success: false,
              error: 'Failed to spawn session: no session ID returned'
            };
          }
          return {
            success: true,
            sessionId: result.sessionId,
            approvedNewDirectoryCreation: true
          };
        
        case 'requestToApproveDirectoryCreation':
          reply.code(409); // Conflict - user input needed
          return { 
            success: false,
            requiresUserApproval: true,
            actionRequired: 'CREATE_DIRECTORY',
            directory: result.directory
          };
        
        case 'error':
          reply.code(500);
          return { 
            success: false,
            error: result.errorMessage
          };
      }
    });

    const scheduleSchema = z.any();

    typed.post('/loop-create', {
      schema: {
        body: z.object({
          sessionId: z.string(),
          name: z.string(),
          prompt: z.string(),
          schedule: scheduleSchema,
          maxFires: z.number(),
          createdBy: z.enum(['agent', 'user', 'voice']).optional(),
        }),
      },
    }, async (request) => {
      try {
        const loop = loopScheduler.create(request.body);
        return { loop };
      } catch (error) {
        return { error: error instanceof Error ? error.message : String(error) };
      }
    });

    typed.post('/loop-update', {
      schema: {
        body: z.object({
          id: z.string(),
          prompt: z.string().optional(),
          schedule: scheduleSchema.optional(),
          maxFires: z.number().optional(),
        }),
      },
    }, async (request) => {
      try {
        const { id, ...patch } = request.body;
        const loop = loopScheduler.updateLoop(id, patch);
        return { loop };
      } catch (error) {
        return { error: error instanceof Error ? error.message : String(error) };
      }
    });

    const idBody = { body: z.object({ id: z.string() }) };
    typed.post('/loop-pause', { schema: idBody }, async (request) => {
      try { return { loop: loopScheduler.pause(request.body.id) }; }
      catch (error) { return { error: error instanceof Error ? error.message : String(error) }; }
    });
    typed.post('/loop-resume', { schema: idBody }, async (request) => {
      try { return { loop: loopScheduler.resume(request.body.id) }; }
      catch (error) { return { error: error instanceof Error ? error.message : String(error) }; }
    });
    typed.post('/loop-cancel', { schema: idBody }, async (request) => {
      try { return { loop: loopScheduler.cancel(request.body.id) }; }
      catch (error) { return { error: error instanceof Error ? error.message : String(error) }; }
    });

    typed.post('/loop-list', {
      schema: { body: z.object({ sessionId: z.string() }) },
    }, async (request) => {
      return { loops: loopScheduler.list(request.body.sessionId) };
    });

    typed.post('/agent-charter', {
      schema: { body: z.object({ sessionId: z.string(), charter: z.string() }) },
    }, async (request) => {
      const res = agentManager.updateCharter(request.body.sessionId, request.body.charter);
      return res.ok ? { card: res.card } : { error: res.error };
    });

    typed.post('/agent-digest', {
      schema: { body: z.object({ sessionId: z.string(), digest: z.string() }) },
    }, async (request) => {
      const res = agentManager.updateDigest(request.body.sessionId, request.body.digest);
      return res.ok ? { card: res.card } : { error: res.error };
    });

    typed.post('/agent-wiki', {
      schema: { body: z.object({ sessionId: z.string(), path: z.string() }) },
    }, async (request) => {
      const res = agentManager.registerWiki(request.body.sessionId, request.body.path);
      return res.ok ? { card: res.card } : { error: res.error };
    });

    typed.post('/agent-name', {
      schema: { body: z.object({ sessionId: z.string(), name: z.string() }) },
    }, async (request) => {
      const res = agentManager.updateName(request.body.sessionId, request.body.name);
      return res.ok ? { card: res.card } : { error: res.error };
    });

    typed.post('/agent-alert', {
      schema: {
        body: z.object({
          sessionId: z.string(),
          title: z.string(),
          body: z.string().optional(),
          severity: z.enum(['info', 'warning', 'critical']).optional(),
        }),
      },
    }, async (request) => {
      const { sessionId, title, body, severity } = request.body;
      const res = agentManager.raiseAlert(sessionId, { title, body: body ?? '', severity });
      if (res.ok && (severity ?? 'info') === 'critical') {
        notifyAllDevices(title.slice(0, 120), (body ?? '').slice(0, 300), sessionId);
      }
      return res.ok ? { alertId: res.alertId, card: res.card } : { error: res.error };
    });

    typed.post('/agent-model-mode', {
      schema: { body: z.object({ sessionId: z.string(), modelMode: z.string() }) },
    }, async (request) => {
      agentManager.setModelMode(request.body.sessionId, request.body.modelMode);
      return { ok: true };
    });

    typed.post('/doc-list', {
      schema: { body: z.object({ sessionId: z.string() }) },
    }, async (request) => {
      const resolved = agentManager.projectRootForSession(request.body.sessionId);
      return resolved.ok ? docList(resolved.root) : { ok: false, error: resolved.error };
    });

    typed.post('/doc-read', {
      schema: { body: z.object({ sessionId: z.string(), docId: z.string() }) },
    }, async (request) => {
      const resolved = agentManager.projectRootForSession(request.body.sessionId);
      return resolved.ok ? docRead(resolved.root, request.body.docId) : { ok: false, error: resolved.error };
    });

    typed.post('/doc-open', {
      schema: {
        body: z.object({
          sessionId: z.string(),
          docId: z.string().optional(),
          path: z.string().optional(),
          title: z.string().optional(),
          content: z.string().optional(),
        }),
      },
    }, async (request) => {
      const { sessionId, docId, path, title, content } = request.body;
      const resolved = agentManager.projectRootForSession(sessionId);
      if (!resolved.ok) return { ok: false, error: resolved.error };

      let targetId = docId;
      if (!targetId && typeof content === 'string') {
        const written = docWrite({ title, content });
        if (!written.ok || !written.meta) return written;
        targetId = written.meta.id;
      }
      if (!targetId && typeof path === 'string') targetId = makeFileDocId(path);
      if (!targetId) return { ok: false, error: 'one of docId, path, or content is required' };

      const read = docRead(resolved.root, targetId);
      if (!read.ok || !read.meta) return { ok: false, error: read.error ?? 'document not found' };
      requestDocFocus(sessionId, read.meta);
      return { ok: true, meta: read.meta };
    });

    typed.post('/doc-watch', {
      schema: {
        body: z.object({
          sessionId: z.string(),
          docId: z.string(),
          revision: z.string().optional(),
        }),
      },
    }, async (request) => {
      const { sessionId, docId, revision } = request.body;
      const resolved = agentManager.projectRootForSession(sessionId);
      if (!resolved.ok) return { ok: false, error: resolved.error };
      return await docWatch(resolved.root, docId, revision, sessionId);
    });

    typed.post('/doc-write', {
      schema: {
        body: z.object({
          sessionId: z.string(),
          docId: z.string().optional(),
          title: z.string().optional(),
          content: z.string(),
        }),
      },
    }, async (request) => {
      const { sessionId, docId, title, content } = request.body;
      const resolved = agentManager.projectRootForSession(sessionId);
      if (!resolved.ok) return { ok: false, error: resolved.error };
      return docWrite({ docId, title, content });
    });

    typed.post('/browser-op', {
      schema: {
        body: z.object({
          sessionId: z.string(),
          operation: z.any(),
        }),
      },
    }, async (request) => {
      const parsed = BrowserOpSchema.safeParse(request.body.operation);
      if (!parsed.success) {
        return { ok: false, error: `invalid operation: ${parsed.error.issues[0]?.message ?? 'malformed'}` };
      }
      return browserService.dispatchForSession(request.body.sessionId, parsed.data);
    });

    typed.post('/notify', {
      schema: {
        body: z.object({
          title: z.string().min(1).max(200),
          body: z.string().min(1).max(500),
          sessionId: z.string().optional(),
        }),
        response: {
          200: z.object({ ok: z.literal(true) })
        }
      }
    }, async (request) => {
      const { title, body, sessionId } = request.body;
      logger.debug(`[CONTROL SERVER] notify: "${title}"`);
      notifyAllDevices(title, body, sessionId);
      return { ok: true as const };
    });

    // Stop daemon
    typed.post('/stop', {
      schema: {
        response: {
          200: z.object({
            status: z.string()
          })
        }
      }
    }, async () => {
      logger.debug('[CONTROL SERVER] Stop daemon request received');

      // Give time for response to arrive
      setTimeout(() => {
        logger.debug('[CONTROL SERVER] Triggering daemon shutdown');
        requestShutdown();
      }, 50);

      return { status: 'stopping' };
    });

    app.listen({ port: 0, host: '127.0.0.1' }, (err, address) => {
      if (err) {
        logger.debug('[CONTROL SERVER] Failed to start:', err);
        throw err;
      }

      const port = parseInt(address.split(':').pop()!);
      logger.debug(`[CONTROL SERVER] Started on port ${port}`);

      resolve({
        port,
        stop: async () => {
          logger.debug('[CONTROL SERVER] Stopping server');
          await app.close();
          logger.debug('[CONTROL SERVER] Server stopped');
        }
      });
    });
  });
}
