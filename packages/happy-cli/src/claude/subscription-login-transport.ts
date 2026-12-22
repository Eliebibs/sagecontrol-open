import { request as httpRequest } from 'node:http';
import { resolveAgentLbUrl } from './subscription-auth';

const MAX_RESPONSE_BYTES = 64 * 1024;
const REQUEST_TIMEOUT_MS = 20_000;

export class SubscriptionLoginError extends Error {}

export function subscriptionLoginRequest(path: string, body?: unknown, env: NodeJS.ProcessEnv = process.env): Promise<unknown> {
    if (!/^\/(subscription\/policy|api\/oauth\/(start|manual-callback|cancel|status\?flowId=[A-Za-z0-9_-]+))$/.test(path)) {
        throw new SubscriptionLoginError('Unsupported subscription login request.');
    }
    const url = new URL(path, resolveAgentLbUrl(env));
    return new Promise((resolve, reject) => {
        const payload = body === undefined ? undefined : JSON.stringify(body);
        const request = httpRequest(url, {
            method: payload === undefined ? 'GET' : 'POST',
            headers: payload === undefined ? {} : {
                'Content-Type': 'application/json',
                'Content-Length': Buffer.byteLength(payload),
            },
        }, response => {
            if (response.statusCode !== 200) {
                response.resume();
                reject(new SubscriptionLoginError(response.statusCode === 404
                    ? 'This host needs the subscription login update for Agent LB.'
                    : 'Agent LB could not complete subscription login. Check its local dashboard and try again.'));
                return;
            }
            let size = 0;
            const chunks: Buffer[] = [];
            response.on('data', (chunk: Buffer) => {
                size += chunk.length;
                if (size > MAX_RESPONSE_BYTES) request.destroy(new Error('Response too large'));
                else chunks.push(chunk);
            });
            response.on('error', () => reject(new SubscriptionLoginError('Subscription login connection was interrupted.')));
            response.on('end', () => {
                try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
                catch { reject(new SubscriptionLoginError('Agent LB returned an invalid login response.')); }
            });
        });
        const timeout = setTimeout(() => request.destroy(new Error('Timeout')), REQUEST_TIMEOUT_MS);
        request.on('close', () => clearTimeout(timeout));
        request.on('error', () => reject(new SubscriptionLoginError('Cannot reach Agent LB on this host. Subscription login needs the local router.')));
        request.end(payload);
    });
}
