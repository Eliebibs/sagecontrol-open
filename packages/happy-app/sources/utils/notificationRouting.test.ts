import { describe, expect, it } from 'vitest';
import {
    getSessionRouteFromNotificationData,
    getSessionRouteFromNotificationResponse,
    resolveNotificationRoute,
    resolveNotificationResponseRoute,
} from './notificationRouting';

describe('getSessionRouteFromNotificationData', () => {
    it('returns a session route when sessionId exists', () => {
        expect(getSessionRouteFromNotificationData({ sessionId: 'session-123' })).toBe('/session/session-123');
    });

    it('encodes session ids that contain spaces', () => {
        expect(getSessionRouteFromNotificationData({ sessionId: 'session 123' })).toBe('/session/session%20123');
    });

    it('returns null when sessionId is missing', () => {
        expect(getSessionRouteFromNotificationData({ kind: 'done' })).toBeNull();
    });

    it('returns null for empty session ids', () => {
        expect(getSessionRouteFromNotificationData({ sessionId: '   ' })).toBeNull();
    });

    it('uses a session url when present', () => {
        expect(getSessionRouteFromNotificationData({ url: '/session/session-123' })).toBe('/session/session-123');
    });
});

describe('getSessionRouteFromNotificationResponse', () => {
    it('reads the route from content data', () => {
        expect(getSessionRouteFromNotificationResponse({
            notification: {
                request: {
                    content: {
                        data: { sessionId: 'session-123' }
                    }
                }
            }
        })).toBe('/session/session-123');
    });

    it('returns null when content data is missing', () => {
        expect(getSessionRouteFromNotificationResponse({
            notification: {
                request: {
                    content: {}
                }
            }
        })).toBeNull();
    });
});

describe('resolveNotificationRoute', () => {
    const permission = { type: 'permission_request', sessionId: 's1', requestId: 'r1', tool: 'Bash', provider: 'claude' };

    it('allow action decides in place', () => {
        expect(resolveNotificationRoute('allow', permission)).toEqual({
            kind: 'decide', sessionId: 's1', requestId: 'r1', decision: 'allow', tool: 'Bash', provider: 'claude',
        });
    });

    it('deny action decides in place, also from a JSON string payload', () => {
        expect(resolveNotificationRoute('deny', JSON.stringify(permission))).toMatchObject({ kind: 'decide', decision: 'deny', requestId: 'r1' });
    });

    it('allow without a requestId falls back to open', () => {
        expect(resolveNotificationRoute('allow', { sessionId: 's1' })).toEqual({ kind: 'open', sessionId: 's1' });
    });

    it('default tap and open action open the agent', () => {
        expect(resolveNotificationRoute('default', permission)).toEqual({ kind: 'open', sessionId: 's1' });
        expect(resolveNotificationRoute('open', { type: 'ready', sessionId: 's 2' })).toEqual({ kind: 'open', sessionId: 's 2' });
    });

    it('returns null with no session', () => {
        expect(resolveNotificationRoute('allow', { requestId: 'r1' })).toBeNull();
        expect(resolveNotificationRoute('default', null)).toBeNull();
    });

    it('reads actionIdentifier from a full response', () => {
        expect(resolveNotificationResponseRoute({
            actionIdentifier: 'deny',
            notification: { request: { content: { data: permission } } },
        })).toMatchObject({ kind: 'decide', decision: 'deny' });
    });
});
