import { MMKV } from 'react-native-mmkv';

import { parsePaneNode, type PaneLeaf, type PaneNode } from './paneTree';

const mmkv = new MMKV();

const LAYOUT_KEY = 'sagecontrol-tabs-v2';
const LEGACY_LAYOUT_KEY = 'sagecontrol-panes-v1';

try {
    if (mmkv.getString(LEGACY_LAYOUT_KEY) !== undefined) mmkv.delete(LEGACY_LAYOUT_KEY);
} catch {
}

export interface PersistedTab {
    id: string;
    name: string | null;
    nameByUser: boolean;
    root: PaneNode;
    focusedLeafId: string | null;
    hiddenLeaves?: PersistedHiddenPane[];
}

export interface PersistedHiddenPane {
    leaf: PaneLeaf;
    restoreRoot: PaneNode;
    visibleRoot: PaneNode | null;
    hiddenAt: number;
}

export interface PersistedLayout {
    tabs: PersistedTab[];
    activeTabId: string | null;
    claimedSessionIds: string[];
    expandedTabIds: string[];
}

const MAX_PERSISTED_CLAIMS = 100;

function parseClaimedSessionIds(value: unknown): string[] {
    if (!Array.isArray(value)) return [];
    const ids = value.filter((id): id is string => typeof id === 'string' && id.length > 0);
    return [...new Set(ids)].slice(-MAX_PERSISTED_CLAIMS);
}

function parseTabIdList(value: unknown): string[] {
    if (!Array.isArray(value)) return [];
    const ids = value.filter((id): id is string => typeof id === 'string' && id.length > 0);
    return [...new Set(ids)];
}

function parseHiddenPanes(value: unknown): PersistedHiddenPane[] {
    if (!Array.isArray(value)) return [];
    const hidden: PersistedHiddenPane[] = [];
    for (const entry of value) {
        if (!entry || typeof entry !== 'object') continue;
        const h = entry as Record<string, unknown>;
        const leaf = parsePaneNode(h.leaf);
        const restoreRoot = parsePaneNode(h.restoreRoot);
        const visibleRoot = h.visibleRoot === null ? null : parsePaneNode(h.visibleRoot);
        if (!leaf || leaf.type !== 'leaf' || !restoreRoot) continue;
        hidden.push({
            leaf,
            restoreRoot,
            visibleRoot,
            hiddenAt: typeof h.hiddenAt === 'number' && Number.isFinite(h.hiddenAt) ? h.hiddenAt : 0,
        });
    }
    return hidden;
}

export function parsePersistedLayout(parsed: Record<string, unknown> | null | undefined): PersistedLayout | null {
    if (!parsed || typeof parsed !== 'object') return null;
    const rawTabs = Array.isArray(parsed.tabs) ? (parsed.tabs as unknown[]) : [];

    const tabs: PersistedTab[] = [];
    for (const entry of rawTabs) {
        if (!entry || typeof entry !== 'object') continue;
        const t = entry as Record<string, unknown>;
        const root = parsePaneNode(t.root);
        if (!root || typeof t.id !== 'string') continue;
        const userNamed = t.nameByUser === true;
        const tab: PersistedTab = {
            id: t.id,
            name: userNamed && typeof t.name === 'string' && t.name.trim() ? t.name : null,
            nameByUser: userNamed && typeof t.name === 'string' && !!t.name.trim(),
            root,
            focusedLeafId: typeof t.focusedLeafId === 'string' ? t.focusedLeafId : null,
        };
        if ('hiddenLeaves' in t) tab.hiddenLeaves = parseHiddenPanes(t.hiddenLeaves);
        tabs.push(tab);
    }
    if (tabs.length === 0) return null;

    const activeTabId = typeof parsed.activeTabId === 'string'
        && tabs.some((t) => t.id === parsed.activeTabId)
        ? (parsed.activeTabId as string)
        : tabs[0].id;

    return {
        tabs,
        activeTabId,
        claimedSessionIds: parseClaimedSessionIds(parsed.claimedSessionIds),
        expandedTabIds: parseTabIdList(parsed.expandedTabIds),
    };
}

export function loadPaneLayout(): PersistedLayout | null {
    try {
        const raw = mmkv.getString(LAYOUT_KEY);
        if (!raw) return null;
        return parsePersistedLayout(JSON.parse(raw) as Record<string, unknown>);
    } catch {
        try { mmkv.delete(LAYOUT_KEY); } catch {  }
        return null;
    }
}

type LayoutPublishHook = (layout: PersistedLayout | null) => void;
let publishHook: LayoutPublishHook | null = null;
export function setLayoutPublishHook(hook: LayoutPublishHook | null): void {
    publishHook = hook;
}

export function savePaneLayout(layout: PersistedLayout | null): void {
    const normalized: PersistedLayout | null = layout && layout.tabs.length > 0
        ? {
            ...layout,
            claimedSessionIds: parseClaimedSessionIds(layout.claimedSessionIds),
            expandedTabIds: parseTabIdList(layout.expandedTabIds),
        }
        : null;

    try {
        if (!normalized) mmkv.delete(LAYOUT_KEY);
        else mmkv.set(LAYOUT_KEY, JSON.stringify(normalized));
    } catch {
    }

    try { publishHook?.(normalized); } catch {  }
}

let deviceIdCache: string | null = null;
export function getDeviceId(): string {
    if (!deviceIdCache) {
        deviceIdCache = `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    }
    return deviceIdCache;
}

const SYNC_REV_KEY = 'sagecontrol-layout-rev';
export function getSyncRev(): number {
    try {
        const n = mmkv.getNumber(SYNC_REV_KEY);
        return typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : 0;
    } catch {
        return 0;
    }
}
export function setSyncRev(rev: number): void {
    try { mmkv.set(SYNC_REV_KEY, rev); } catch {  }
}

export function hasRunOnce(key: string): boolean {
    try {
        return mmkv.getBoolean(`sagecontrol-migration-${key}`) === true;
    } catch {
        return true;
    }
}

export function markRunOnce(key: string): void {
    try {
        mmkv.set(`sagecontrol-migration-${key}`, true);
    } catch {
    }
}
