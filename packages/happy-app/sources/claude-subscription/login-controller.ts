export interface SubscriptionLoginRequest {
    action: 'start' | 'complete' | 'status' | 'cancel';
    flowId?: string;
    callback?: string;
}

export interface SubscriptionLoginResponse {
    ok: boolean;
    flowId?: string;
    url?: string;
    status?: 'pending' | 'success' | 'error' | 'cancelled';
    error?: string;
    routingStatus?: 'ready' | 'usage_unverified' | 'extra_usage_enabled';
}

export type SubscriptionLoginRPC = (request: SubscriptionLoginRequest) => Promise<SubscriptionLoginResponse>;
export type LoginState = {
    phase: 'starting' | 'pending' | 'completing' | 'success' | 'error';
    url?: string;
    error?: string;
    routingStatus?: SubscriptionLoginResponse['routingStatus'];
};

const POLL_INTERVAL_MS = 3_000;
const FLOW_TIMEOUT_MS = 10 * 60_000;
const REQUEST_TIMEOUT_MS = 30_000;
const FAILED = 'Claude sign-in could not be completed. Make sure this chat’s host and Agent LB are updated, then start a new login and try again.';
const UNREACHABLE = 'Could not reach this chat’s sign-in service. Make sure its host is online and updated, then try again.';
const EXPIRED = 'This login has expired. Start a new login to continue.';

export function isClaudeSubscriptionLoginUrl(value: string | undefined): value is string {
    if (!value) return false;
    try {
        const url = new URL(value);
        const consentPage = (url.hostname === 'claude.ai' && url.pathname === '/oauth/authorize')
            || (url.hostname === 'claude.com' && url.pathname === '/cai/oauth/authorize');
        const scope = url.searchParams.getAll('scope');
        const state = url.searchParams.getAll('state');
        const scopes = scope[0]?.split(/\s+/) ?? [];
        return url.protocol === 'https:' && consentPage && !url.username && !url.password && !url.port
            && scope.length === 1 && scopes.includes('user:inference') && !scopes.some((item) => item.startsWith('org:'))
            && state.length === 1 && !!state[0] && url.searchParams.get('code_challenge_method') === 'S256';
    } catch { return false; }
}

export class SubscriptionLoginController {
    private state: LoginState = { phase: 'starting' };
    private listeners = new Set<() => void>();
    private flowId: string | undefined;
    private operation = 0;
    private expiresAt = 0;
    private disposed = false;
    private timer: ReturnType<typeof setTimeout> | undefined;

    constructor(private readonly rpc: SubscriptionLoginRPC) {}

    getSnapshot = (): LoginState => this.state;
    subscribe = (listener: () => void): (() => void) => {
        this.listeners.add(listener);
        return () => { this.listeners.delete(listener); };
    };

    private update(state: LoginState): void {
        if (this.disposed) return;
        this.state = state;
        this.listeners.forEach((listener) => listener());
    }

    private clearPoll(): void {
        clearTimeout(this.timer);
        this.timer = undefined;
    }

    private cancelFlow(): void {
        const flowId = this.flowId;
        this.flowId = undefined;
        if (flowId) void this.request({ action: 'cancel', flowId }).catch(() => {});
    }

    private async request(request: SubscriptionLoginRequest): Promise<SubscriptionLoginResponse> {
        let timeout: ReturnType<typeof setTimeout> | undefined;
        try {
            return await Promise.race([
                this.rpc(request),
                new Promise<never>((_, reject) => {
                    timeout = setTimeout(() => reject(new Error('Sign-in request timed out')), REQUEST_TIMEOUT_MS);
                }),
            ]);
        } finally { clearTimeout(timeout); }
    }

    async start(): Promise<void> {
        if (this.disposed) return;
        this.clearPoll();
        this.cancelFlow();
        const operation = ++this.operation;
        this.expiresAt = Date.now() + FLOW_TIMEOUT_MS;
        this.update({ phase: 'starting' });
        try {
            const response = await this.request({ action: 'start' });
            if (this.disposed || operation !== this.operation) {
                if (response.flowId) void this.request({ action: 'cancel', flowId: response.flowId }).catch(() => {});
                return;
            }
            this.flowId = response.flowId;
            if (!response.ok || !response.flowId || !isClaudeSubscriptionLoginUrl(response.url)) {
                this.cancelFlow();
                this.update({ phase: 'error', error: FAILED });
                return;
            }
            this.update({ phase: 'pending', url: response.url });
            this.schedulePoll();
        } catch {
            if (!this.disposed && operation === this.operation) this.update({ phase: 'error', error: UNREACHABLE });
        }
    }

    async complete(callback: string): Promise<void> {
        if (this.disposed || this.state.phase !== 'pending' || !this.flowId || !callback.trim()) return;
        if (this.expireIfNeeded()) return;
        this.clearPoll();
        const operation = ++this.operation;
        this.update({ phase: 'completing', url: this.state.url });
        try {
            const response = await this.request({ action: 'complete', flowId: this.flowId, callback: callback.trim() });
            if (!this.disposed && operation === this.operation) this.accept(response);
        } catch {
            if (!this.disposed && operation === this.operation) this.fail(UNREACHABLE);
        }
    }

    private accept(response: SubscriptionLoginResponse): void {
        if (response.ok && response.status === 'success') {
            this.flowId = undefined;
            const routingStatus = response.routingStatus;
            this.update({ phase: 'success', ...(['ready', 'usage_unverified', 'extra_usage_enabled'].includes(routingStatus ?? '')
                ? { routingStatus } : {}) });
        } else if (response.ok && response.status === 'pending') {
            this.update({ phase: 'pending', url: this.state.url });
            this.schedulePoll();
        } else {
            this.fail(FAILED);
        }
    }

    private fail(error: string): void {
        this.clearPoll();
        this.cancelFlow();
        this.update({ phase: 'error', error });
    }

    private expireIfNeeded(): boolean {
        if (Date.now() < this.expiresAt) return false;
        this.fail(EXPIRED);
        return true;
    }

    private schedulePoll(): void {
        this.clearPoll();
        this.timer = setTimeout(() => void this.poll(), POLL_INTERVAL_MS);
    }

    private async poll(): Promise<void> {
        if (this.disposed || !this.flowId || this.state.phase !== 'pending' || this.expireIfNeeded()) return;
        const operation = this.operation;
        try {
            const response = await this.request({ action: 'status', flowId: this.flowId });
            if (!this.disposed && operation === this.operation) this.accept(response);
        } catch {
            if (!this.disposed && operation === this.operation) this.fail(UNREACHABLE);
        }
    }

    dispose(): void {
        if (this.disposed) return;
        this.disposed = true;
        this.operation++;
        this.clearPoll();
        this.cancelFlow();
        this.listeners.clear();
        this.state = { phase: 'starting' };
    }
}
