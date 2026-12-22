import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Settings } from '@anthropic-ai/claude-agent-sdk';
import { subscriptionEnvironmentPins } from './subscription-auth';

export function createSubscriptionSettings(
    settings: string | Settings | undefined,
    env: NodeJS.ProcessEnv = process.env,
    cwd: string = process.cwd(),
): Settings {
    let parsed: Settings = {};
    if (typeof settings === 'string') {
        const content = settings.trim().startsWith('{') ? settings : readFileSync(resolve(cwd, settings), 'utf8');
        const value: unknown = JSON.parse(content);
        if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Claude settings must be an object.');
        parsed = value as Settings;
    } else if (settings) {
        parsed = settings;
    }
    return { ...parsed, apiKeyHelper: '', env: { ...parsed.env, ...subscriptionEnvironmentPins(env) } };
}

export function pinSubscriptionSettingsArgs(args: string[], env: NodeJS.ProcessEnv, cwd: string): string[] {
    const result: string[] = [];
    let settings: string | undefined;
    for (let index = 0; index < args.length; index++) {
        const arg = args[index];
        if (arg === '--settings') {
            settings = args[++index];
            if (!settings) throw new Error('Missing Claude settings argument.');
        } else if (arg.startsWith('--settings=')) {
            settings = arg.slice('--settings='.length);
        } else {
            result.push(arg);
        }
    }
    result.push('--settings', JSON.stringify(createSubscriptionSettings(settings, env, cwd)));
    return result;
}
