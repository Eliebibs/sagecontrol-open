export type SplitDirection = 'row' | 'column';

export interface PaneLaunch {
    permissionMode?: string;
    modelMode?: string;
    effortLevel?: string;
    modesPatch?: { permissionMode?: string | null; modelMode?: string | null; effortLevel?: string | null };
    prompt?: string;
    attachments?: unknown[];
    approvedNewDirectoryCreation?: boolean;
}

export interface PanePending {
    state: 'spawning' | 'error';
    machineId: string;
    directory: string;
    agent?: string;
    launch?: PaneLaunch;
    message?: string;
}

export interface PaneLeaf {
    type: 'leaf';
    id: string;
    kind?: 'session' | 'browser' | 'doc';
    sessionId: string;
    machineId?: string;
    docId?: string;
    pending?: PanePending;
}

export function isBrowserLeaf(leaf: PaneLeaf): boolean {
    return leaf.kind === 'browser';
}

export function isDocLeaf(leaf: PaneLeaf): boolean {
    return leaf.kind === 'doc';
}

export interface PaneSplit {
    type: 'split';
    id: string;
    direction: SplitDirection;
    children: PaneNode[];
    sizes: number[];
}

export type PaneNode = PaneLeaf | PaneSplit;

export const MIN_PANE_FRACTION = 0.12;

export function isLeaf(node: PaneNode): node is PaneLeaf {
    return node.type === 'leaf';
}

export function collectLeaves(node: PaneNode | null): PaneLeaf[] {
    if (!node) return [];
    if (isLeaf(node)) return [node];
    return node.children.flatMap(collectLeaves);
}

export function findLeaf(node: PaneNode | null, leafId: string): PaneLeaf | null {
    return collectLeaves(node).find((l) => l.id === leafId) ?? null;
}

export function countLeaves(node: PaneNode | null): number {
    return collectLeaves(node).length;
}

export function findSplit(node: PaneNode | null, splitId: string): PaneSplit | null {
    if (!node || isLeaf(node)) return null;
    if (node.id === splitId) return node;
    for (const child of node.children) {
        const found = findSplit(child, splitId);
        if (found) return found;
    }
    return null;
}

function normalize(sizes: number[]): number[] {
    const safe = sizes.map((s) => (Number.isFinite(s) && s > 0 ? s : 0));
    const total = safe.reduce((a, b) => a + b, 0);
    if (total <= 0) return safe.map(() => 1 / (safe.length || 1));
    return safe.map((s) => s / total);
}

export function splitLeaf(
    node: PaneNode,
    leafId: string,
    direction: SplitDirection,
    newLeaf: PaneLeaf,
    splitId: string,
): PaneNode {
    if (isLeaf(node)) {
        if (node.id !== leafId) return node;
        return {
            type: 'split',
            id: splitId,
            direction,
            children: [node, newLeaf],
            sizes: [0.5, 0.5],
        };
    }

    let changed = false;
    const children = node.children.map((child) => {
        const next = splitLeaf(child, leafId, direction, newLeaf, splitId);
        if (next !== child) changed = true;
        return next;
    });

    return changed ? { ...node, children } : node;
}

export function removeLeaf(node: PaneNode, leafId: string): PaneNode | null {
    if (isLeaf(node)) {
        return node.id === leafId ? null : node;
    }

    let changed = false;
    const children: PaneNode[] = [];
    const sizes: number[] = [];

    node.children.forEach((child, index) => {
        const next = removeLeaf(child, leafId);
        if (next !== child) changed = true;
        if (next) {
            children.push(next);
            sizes.push(node.sizes[index] ?? 1 / node.children.length);
        }
    });

    if (!changed) return node;
    if (children.length === 0) return null;
    if (children.length === 1) return children[0];
    return { ...node, children, sizes: normalize(sizes) };
}

export function setLeafSession(node: PaneNode, leafId: string, sessionId: string): PaneNode {
    if (isLeaf(node)) {
        if (node.id !== leafId || node.sessionId === sessionId) return node;
        return { ...node, sessionId };
    }

    let changed = false;
    const children = node.children.map((child) => {
        const next = setLeafSession(child, leafId, sessionId);
        if (next !== child) changed = true;
        return next;
    });

    return changed ? { ...node, children } : node;
}

export function setLeafDoc(node: PaneNode, leafId: string, docId: string): PaneNode {
    if (isLeaf(node)) {
        if (node.id !== leafId || node.docId === docId) return node;
        return { ...node, kind: 'doc', docId };
    }

    let changed = false;
    const children = node.children.map((child) => {
        const next = setLeafDoc(child, leafId, docId);
        if (next !== child) changed = true;
        return next;
    });

    return changed ? { ...node, children } : node;
}

export function setLeafPending(
    node: PaneNode,
    leafId: string,
    pending: PanePending | undefined,
): PaneNode {
    if (isLeaf(node)) {
        if (node.id !== leafId) return node;
        if (!pending) {
            if (!node.pending) return node;
            const { pending: _drop, ...rest } = node;
            return rest;
        }
        return { ...node, pending };
    }

    let changed = false;
    const children = node.children.map((child) => {
        const next = setLeafPending(child, leafId, pending);
        if (next !== child) changed = true;
        return next;
    });

    return changed ? { ...node, children } : node;
}

export function resolvePendingLeaf(node: PaneNode, leafId: string, sessionId: string): PaneNode {
    if (isLeaf(node)) {
        if (node.id !== leafId) return node;
        return { type: 'leaf', id: node.id, sessionId };
    }

    let changed = false;
    const children = node.children.map((child) => {
        const next = resolvePendingLeaf(child, leafId, sessionId);
        if (next !== child) changed = true;
        return next;
    });

    return changed ? { ...node, children } : node;
}

export function stripPendingLeaves(node: PaneNode | null): PaneNode | null {
    if (!node) return null;
    if (isLeaf(node)) return node.pending ? null : node;

    const children: PaneNode[] = [];
    const sizes: number[] = [];
    node.children.forEach((child, index) => {
        const next = stripPendingLeaves(child);
        if (next) {
            children.push(next);
            sizes.push(node.sizes[index] ?? 1 / node.children.length);
        }
    });

    if (children.length === 0) return null;
    if (children.length === 1) return children[0];
    return { ...node, children, sizes: normalize(sizes) };
}

export function resizeSplit(
    node: PaneNode,
    splitId: string,
    index: number,
    delta: number,
    base?: number[],
): PaneNode {
    if (isLeaf(node)) return node;

    if (node.id === splitId) {
        const from = base && base.length === node.children.length ? base : node.sizes;
        if (index < 0 || index + 1 >= from.length) return node;

        const pair = from[index] + from[index + 1];
        const first = Math.min(
            Math.max(from[index] + delta, MIN_PANE_FRACTION),
            pair - MIN_PANE_FRACTION,
        );
        if (!Number.isFinite(first)) return node;

        const sizes = [...from];
        sizes[index] = first;
        sizes[index + 1] = pair - first;
        return { ...node, sizes };
    }

    let changed = false;
    const children = node.children.map((child) => {
        const next = resizeSplit(child, splitId, index, delta, base);
        if (next !== child) changed = true;
        return next;
    });

    return changed ? { ...node, children } : node;
}

export function neighbourLeafId(node: PaneNode, leafId: string): string | null {
    const leaves = collectLeaves(node);
    const index = leaves.findIndex((l) => l.id === leafId);
    if (index === -1) return null;
    const neighbour = leaves[index + 1] ?? leaves[index - 1];
    return neighbour?.id ?? null;
}

export function parsePaneNode(value: unknown): PaneNode | null {
    if (!value || typeof value !== 'object') return null;
    const node = value as Record<string, unknown>;

    if (node.type === 'leaf') {
        if (typeof node.id !== 'string') return null;
        if (node.kind === 'browser') {
            return typeof node.machineId === 'string' && node.machineId
                ? { type: 'leaf', id: node.id, kind: 'browser', sessionId: '', machineId: node.machineId }
                : null;
        }
        if (node.kind === 'doc') {
            if (typeof node.sessionId !== 'string' || !node.sessionId) return null;
            return {
                type: 'leaf',
                id: node.id,
                kind: 'doc',
                sessionId: node.sessionId,
                ...(typeof node.docId === 'string' && node.docId ? { docId: node.docId } : {}),
            };
        }
        return typeof node.sessionId === 'string' && node.sessionId
            ? { type: 'leaf', id: node.id, sessionId: node.sessionId }
            : null;
    }

    if (node.type !== 'split') return null;
    if (typeof node.id !== 'string') return null;
    if (node.direction !== 'row' && node.direction !== 'column') return null;
    if (!Array.isArray(node.children) || node.children.length < 2) return null;

    const children = node.children.map(parsePaneNode);
    if (children.some((c) => c === null)) return null;

    const rawSizes = Array.isArray(node.sizes) ? (node.sizes as unknown[]) : [];
    const sizes = children.map((_, i) => {
        const s = rawSizes[i];
        return typeof s === 'number' && Number.isFinite(s) && s > 0 ? s : 1 / children.length;
    });

    return {
        type: 'split',
        id: node.id,
        direction: node.direction,
        children: children as PaneNode[],
        sizes: normalize(sizes),
    };
}

export function pruneMissingSessions(
    node: PaneNode,
    sessionExists: (sessionId: string) => boolean,
): PaneNode | null {
    if (isLeaf(node)) {
        if (node.pending) return node;
        if (isBrowserLeaf(node)) return node;
        return sessionExists(node.sessionId) ? node : null;
    }

    const children: PaneNode[] = [];
    const sizes: number[] = [];
    node.children.forEach((child, index) => {
        const next = pruneMissingSessions(child, sessionExists);
        if (next) {
            children.push(next);
            sizes.push(node.sizes[index] ?? 1 / node.children.length);
        }
    });

    if (children.length === 0) return null;
    if (children.length === 1) return children[0];
    return { ...node, children, sizes: normalize(sizes) };
}

export function maxIdSuffix(node: PaneNode | null): number {
    if (!node) return 0;
    const own = Number(node.id.split('-').pop());
    const mine = Number.isFinite(own) ? own : 0;
    if (isLeaf(node)) return mine;
    return Math.max(mine, ...node.children.map(maxIdSuffix));
}

export type DropZone = 'left' | 'right' | 'top' | 'bottom' | 'center';

export function swapLeaves(node: PaneNode, aId: string, bId: string): PaneNode {
    const a = findLeaf(node, aId);
    const b = findLeaf(node, bId);
    if (!a || !b || aId === bId) return node;

    const map = (n: PaneNode): PaneNode => {
        if (isLeaf(n)) {
            if (n.id === aId) return { ...b, id: n.id };
            if (n.id === bId) return { ...a, id: n.id };
            return n;
        }
        let changed = false;
        const children = n.children.map((c) => {
            const next = map(c);
            if (next !== c) changed = true;
            return next;
        });
        return changed ? { ...n, children } : n;
    };
    return map(node);
}

export function moveLeaf(
    node: PaneNode,
    sourceId: string,
    targetId: string,
    zone: DropZone,
    splitId: string,
): PaneNode {
    if (sourceId === targetId) return node;
    const source = findLeaf(node, sourceId);
    const target = findLeaf(node, targetId);
    if (!source || !target) return node;

    if (zone === 'center') return swapLeaves(node, sourceId, targetId);

    const without = removeLeaf(node, sourceId);
    if (!without) return node;

    const direction: SplitDirection = zone === 'left' || zone === 'right' ? 'row' : 'column';
    const moved: PaneLeaf = { ...source };
    const grown = splitLeaf(without, targetId, direction, moved, splitId);
    if (grown === without) return node;

    if (zone === 'left' || zone === 'top') {
        const flip = (n: PaneNode): PaneNode => {
            if (isLeaf(n)) return n;
            if (n.id === splitId && n.children.length === 2) {
                return { ...n, children: [n.children[1], n.children[0]], sizes: [n.sizes[1], n.sizes[0]] };
            }
            let changed = false;
            const children = n.children.map((c) => {
                const next = flip(c);
                if (next !== c) changed = true;
                return next;
            });
            return changed ? { ...n, children } : n;
        };
        return flip(grown);
    }
    return grown;
}
