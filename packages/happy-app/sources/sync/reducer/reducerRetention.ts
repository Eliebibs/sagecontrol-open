import type { Message } from '../typesMessage';
import type { NormalizedMessage } from '../typesRaw';
import type { ReducerState } from './reducer';

const MAX_BUFFERED_ORPHAN_MESSAGES = 500;
const MAX_TRACER_RELATIONSHIPS = 1_000;

function collectMessageIds(messages: Message[]): Set<string> {
    const ids = new Set<string>();
    const pending = [...messages];

    while (pending.length > 0) {
        const message = pending.pop()!;
        ids.add(message.id);
        if (message.kind === 'tool-call') {
            pending.push(...message.children);
        }
    }

    return ids;
}

function pruneMapByValue(map: Map<string, string>, retainedIds: Set<string>): void {
    for (const [key, value] of map) {
        if (!retainedIds.has(value)) {
            map.delete(key);
        }
    }
}

function trimOldestMapEntries(map: Map<string, string>, maximumSize: number): void {
    const entriesToRemove = map.size - maximumSize;
    if (entriesToRemove <= 0) return;

    let removed = 0;
    for (const key of map.keys()) {
        map.delete(key);
        removed++;
        if (removed === entriesToRemove) return;
    }
}

function pruneMessageIdMap(
    map: Map<string, string>,
    retainedInternalIds: Set<string>,
    retainedSourceIds: Set<string>,
): void {
    for (const [sourceId, targetId] of map) {
        if (
            !retainedInternalIds.has(targetId)
            && !retainedSourceIds.has(sourceId)
            && !retainedSourceIds.has(targetId)
        ) {
            map.delete(sourceId);
        }
    }
}

function pruneTracerOrphans(orphanMessages: Map<string, NormalizedMessage[]>): void {
    const newest = [...orphanMessages.entries()]
        .flatMap(([parentId, messages]) => messages.map((message) => ({ parentId, message })))
        .sort((left, right) => right.message.createdAt - left.message.createdAt)
        .slice(0, MAX_BUFFERED_ORPHAN_MESSAGES);

    orphanMessages.clear();
    for (const { parentId, message } of newest) {
        const siblings = orphanMessages.get(parentId) ?? [];
        siblings.push(message);
        orphanMessages.set(parentId, siblings);
    }
}

export function pruneReducerState(state: ReducerState, retainedMessages: Message[]): void {
    const retainedInternalIds = collectMessageIds(retainedMessages);

    for (const [id, message] of state.messages) {
        const isPending = message.tool?.state === 'running'
            || message.tool?.permission?.status === 'pending';
        if (isPending) {
            retainedInternalIds.add(id);
        }
    }

    for (const [permissionId, permission] of state.permissions) {
        if (permission.status === 'pending') {
            const messageId = state.toolIdToMessageId.get(permissionId);
            if (messageId) retainedInternalIds.add(messageId);
        }
    }

    const retainedSourceIds = new Set<string>();
    for (const [id, message] of state.messages) {
        if (!retainedInternalIds.has(id)) {
            state.messages.delete(id);
            continue;
        }
        if (message.realID) retainedSourceIds.add(message.realID);
    }

    for (const [sidechainId, messages] of state.sidechains) {
        const retained = messages.filter((message) => retainedInternalIds.has(message.id));
        if (retained.length === 0) {
            state.sidechains.delete(sidechainId);
        } else if (retained.length !== messages.length) {
            state.sidechains.set(sidechainId, retained);
        }
    }

    pruneMapByValue(state.toolIdToMessageId, retainedInternalIds);
    pruneMapByValue(state.sidechainToolIdToMessageId, retainedInternalIds);
    pruneMessageIdMap(state.localIds, retainedInternalIds, retainedSourceIds);
    pruneMessageIdMap(state.messageIds, retainedInternalIds, retainedSourceIds);

    for (const [permissionId, permission] of state.permissions) {
        if (permission.status !== 'pending' && !state.toolIdToMessageId.has(permissionId)) {
            state.permissions.delete(permissionId);
        }
    }

    const tracer = state.tracerState;
    for (const id of tracer.processedIds) {
        if (!retainedSourceIds.has(id)) tracer.processedIds.delete(id);
    }
    for (const [messageId] of tracer.taskTools) {
        if (!retainedSourceIds.has(messageId)) tracer.taskTools.delete(messageId);
    }
    pruneMapByValue(tracer.promptToTaskId, retainedSourceIds);
    pruneMapByValue(tracer.uuidToSidechainId, retainedSourceIds);
    pruneMapByValue(tracer.toolCallToMessageId, retainedSourceIds);
    trimOldestMapEntries(tracer.uuidToSidechainId, MAX_TRACER_RELATIONSHIPS);
    trimOldestMapEntries(tracer.toolCallToMessageId, MAX_TRACER_RELATIONSHIPS);
    pruneTracerOrphans(tracer.orphanMessages);
}
