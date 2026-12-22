import * as React from 'react';
import { Platform, ScrollView, View, useWindowDimensions } from 'react-native';
import Animated, { FadeOut, useAnimatedStyle, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';
import { useUnistyles } from 'react-native-unistyles';

import {
    Glass, OrbitButton, OrbitChip, OrbitPressable, OrbitText, StatusGlyph, StatusRow, enterTiming, haptic, useReducedMotion,
} from '@/orbit';
import { usePanesStore } from '@/panes/panesStore';
import { collectLeaves } from '@/panes/paneTree';
import { sessionAllow } from '@/sync/ops';
import { consumeDecisionFocus } from '@/sync/decisionFocus';
import { useSession } from '@/sync/storage';
import { t } from '@/text';
import { getToolActivityLabel } from '@/utils/toolDisplay';

import { allAnswered, buildAnswers, parseQuestions, toggleSelection, type Selections, type TypedAnswers } from './answers';
import { QuestionForm } from './QuestionForm';
import { runPermissionVariant } from './decisionActions';
import { registerDecisionOwner } from './decisionOwnership';
import {
    DETAIL_MAX_LINES, allowAlwaysVariant, decisionKeyAction, detailExceedsLimit, permissionVariants,
    type DecisionAction, type PermissionVariant,
} from './decisionPolicy';
import { requestRaw } from './requestRaw';
import { usePendingDecision, type PendingRequest } from './useDecisionRequest';

const RECEIPT_MS = 1500;
const EXPANDED_LINES = 40;
const RISE = 8;

type ReceiptKind = 'allowed' | 'denied' | 'answered';

const VARIANT_LABEL: Record<PermissionVariant, () => string> = {
    allow: () => t('stage.decision.allow'),
    allowAlways: () => t('stage.decision.allowAlways'),
    allowAllEdits: () => t('stage.decision.allowAllEdits'),
    allowEverything: () => t('stage.decision.allowEverything'),
    deny: () => t('stage.decision.deny'),
};

function readFocusFacts(card: HTMLElement | null): { focusTarget: 'card' | 'composer' | 'body' | 'other'; composerEmpty: boolean } {
    if (typeof document === 'undefined') return { focusTarget: 'other', composerEmpty: false };
    const el = document.activeElement as HTMLElement | null;
    if (document.querySelector('[role="dialog"], [aria-modal="true"]')) return { focusTarget: 'other', composerEmpty: false };
    if (!el || el === document.body) return { focusTarget: 'body', composerEmpty: true };
    if (card && card.contains(el)) return { focusTarget: 'card', composerEmpty: true };
    const editable = el.tagName === 'TEXTAREA' || el.tagName === 'INPUT' || el.isContentEditable;
    if (editable && el.closest?.('[data-composer="1"]')) {
        const text = (el as HTMLInputElement).value ?? el.textContent ?? '';
        return { focusTarget: 'composer', composerEmpty: text.trim().length === 0 };
    }
    return { focusTarget: 'other', composerEmpty: false };
}

function PendingCard({ sessionId, request, count, codex, onDecided }: {
    sessionId: string;
    request: PendingRequest;
    count: number;
    codex: boolean;
    onDecided: (kind: ReceiptKind) => void;
}) {
    const { theme } = useUnistyles();
    const c = theme.orbit.colors;
    const s = theme.orbit.space;
    const reduced = useReducedMotion();
    const rootRef = React.useRef<View>(null);

    const isQuestion = request.tool === 'AskUserQuestion';
    const questions = React.useMemo(() => (isQuestion ? parseQuestions(request.arguments) : []), [isQuestion, request.arguments]);
    const [selections, setSelections] = React.useState<Selections>(new Map());
    const [texts, setTexts] = React.useState<TypedAnswers>(new Map());
    const answered = allAnswered(questions, selections, texts);
    const { height: windowHeight } = useWindowDimensions();

    const { raw, description, truncated } = React.useMemo(() => requestRaw(request.tool, request.arguments), [request]);
    const [expanded, setExpanded] = React.useState(false);
    const needsExpand = truncated || detailExceedsLimit(raw);
    const locked = truncated || (detailExceedsLimit(raw) && !expanded);

    const [busy, setBusy] = React.useState<PermissionVariant | 'answer' | null>(null);

    const progress = useSharedValue(reduced ? 1 : 0);
    const flash = useSharedValue(0);
    React.useEffect(() => { progress.value = withTiming(1, enterTiming()); }, []);
    React.useEffect(() => {
        if (!consumeDecisionFocus(sessionId)) return;
        flash.value = withSequence(
            withTiming(1, { duration: theme.orbit.motion.duration.tap }),
            withTiming(0, { duration: theme.orbit.motion.duration.tap }),
        );
        if (Platform.OS === 'web') {
            (rootRef.current as unknown as HTMLElement | null)?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
        }
    }, [sessionId, request.id]);
    const rise = useAnimatedStyle(() => ({
        opacity: progress.value,
        transform: [{ translateY: reduced ? 0 : (1 - progress.value) * RISE }],
    }));
    const flashStyle = useAnimatedStyle(() => ({ opacity: flash.value }));

    const decide = React.useCallback(async (variant: PermissionVariant) => {
        if (busy) return;
        setBusy(variant);
        try {
            await runPermissionVariant(variant, { sessionId, requestId: request.id, tool: request.tool, input: request.arguments, codex });
            onDecided(variant === 'deny' ? 'denied' : 'allowed');
        } catch (error) {
            console.error('Decision failed:', error);
            haptic('refuse');
        } finally {
            setBusy(null);
        }
    }, [busy, sessionId, request, codex, onDecided]);

    const sendingRef = React.useRef(false);
    const submitAnswer = React.useCallback(async () => {
        if (busy || !answered || sendingRef.current) return;
        sendingRef.current = true;
        setBusy('answer');
        try {
            await sessionAllow(sessionId, request.id, undefined, undefined, 'approved', { answers: buildAnswers(questions, selections, texts) });
            onDecided('answered');
        } catch (error) {
            console.error('Failed to submit answer:', error);
            haptic('refuse');
            sendingRef.current = false;
        } finally {
            setBusy(null);
        }
    }, [busy, answered, sessionId, request.id, questions, selections, texts, onDecided]);

    const isFocusedSession = usePanesStore((st) => {
        if (!st.root) return true;
        const leaves = collectLeaves(st.root);
        const focused = leaves.find((l) => l.id === st.focusedLeafId) ?? leaves[0];
        return focused?.sessionId === sessionId;
    });
    const alwaysVariant = isQuestion ? null : allowAlwaysVariant(request.tool, codex);
    const stateRef = React.useRef({ decide, submitAnswer, busy, locked, answered, alwaysVariant, isQuestion });
    stateRef.current = { decide, submitAnswer, busy, locked, answered, alwaysVariant, isQuestion };

    React.useEffect(() => {
        if (Platform.OS !== 'web' || !isFocusedSession || typeof window === 'undefined') return;
        const shownAt = Date.now();
        const onKey = (e: KeyboardEvent) => {
            if (e.isComposing) return;
            const target = e.target as HTMLElement | null;
            if (target && (target.tagName === 'BUTTON' || target.tagName === 'A')) return;
            const st = stateRef.current;
            const action: DecisionAction | null = decisionKeyAction({
                key: e.key, metaKey: e.metaKey, ctrlKey: e.ctrlKey, altKey: e.altKey, shiftKey: e.shiftKey, repeat: e.repeat,
                kind: st.isQuestion ? 'question' : 'permission',
                hasAllowAlways: !!st.alwaysVariant,
                questionAnswered: st.answered,
                detailCollapsedBeyondLimit: st.locked,
                busy: !!st.busy,
                defaultPrevented: e.defaultPrevented,
                visibleMs: Date.now() - shownAt,
                ...readFocusFacts(rootRef.current as unknown as HTMLElement | null),
            });
            if (!action) return;
            e.preventDefault();
            e.stopPropagation();
            if (action === 'answer') void st.submitAnswer();
            else if (action === 'allowAlways') { if (st.alwaysVariant) void st.decide(st.alwaysVariant); }
            else void st.decide(action);
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [isFocusedSession]);

    const variants = isQuestion ? [] : permissionVariants(request.tool, codex);
    const extras = variants.filter((v) => v !== 'allow' && v !== 'deny');
    const showKbd = Platform.OS === 'web';
    const mono = theme.orbit.type.mono;
    const sentence = isQuestion
        ? t('stage.decision.asks')
        : getToolActivityLabel({ name: request.tool, input: {}, description: null });

    return (
        <Animated.View ref={rootRef as never} exiting={FadeOut.duration(theme.orbit.motion.duration.move)} style={rise} testID="decision-card">
            <Glass radius="float" style={{ padding: s[4], gap: s[3] }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: s[3] }}>
                    <StatusRow state="needsYou" />
                    <OrbitText variant="label" tone="soft" numberOfLines={1}>
                        {isQuestion ? t('stage.decision.asks') : t('stage.decision.needsDecision')}{count > 1 ? ` · ${t('stage.decision.countOf', { n: 1, total: count })}` : ''}
                    </OrbitText>
                </View>

                {isQuestion ? null : <OrbitText variant="body" weight="semibold">{sentence}</OrbitText>}

                {isQuestion ? (
                    <ScrollView style={{ maxHeight: Math.round(windowHeight * 0.55) }} nestedScrollEnabled keyboardShouldPersistTaps="handled">
                        <QuestionForm
                            questions={questions}
                            selections={selections}
                            texts={texts}
                            disabled={!!busy}
                            onToggle={(qi, oi, multi) => {
                                setSelections((prev) => toggleSelection(prev, qi, oi, multi));
                                if (!multi) setTexts((prev) => { const next = new Map(prev); next.delete(qi); return next; });
                            }}
                            onType={(qi, value) => {
                                setTexts((prev) => new Map(prev).set(qi, value));
                                if (value.trim() && !questions[qi]?.multiSelect) {
                                    setSelections((prev) => { const next = new Map(prev); next.delete(qi); return next; });
                                }
                            }}
                            onSubmitText={() => { void submitAnswer(); }}
                        />
                    </ScrollView>
                ) : raw ? (
                    <View style={{ gap: s[1] }}>
                        <View style={{ backgroundColor: c.raised, borderRadius: theme.orbit.radius.control, padding: s[3] }}>
                            <ScrollView style={{ maxHeight: (expanded ? EXPANDED_LINES : DETAIL_MAX_LINES) * mono.lineHeight }} nestedScrollEnabled>
                                <OrbitText variant="mono" selectable>{raw}</OrbitText>
                            </ScrollView>
                        </View>
                        {needsExpand ? (
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: s[2] }}>
                                <OrbitButton
                                    variant="quiet"
                                    size="sm"
                                    label={expanded ? t('stage.decision.showLess') : t('stage.decision.showMore')}
                                    onPress={() => setExpanded((v) => !v)}
                                />
                                {locked && showKbd ? <OrbitText variant="micro" tone="faint">{t('stage.decision.expandToApprove')}</OrbitText> : null}
                            </View>
                        ) : null}
                    </View>
                ) : null}

                {description && !isQuestion ? <OrbitText variant="label" tone="soft">{description}</OrbitText> : null}

                <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', alignItems: 'center', gap: s[2] }}>
                    {isQuestion ? (
                        <OrbitButton
                            variant="primary"
                            label={t('stage.decision.answer')}
                            kbd={answered && showKbd ? '↵' : undefined}
                            loading={busy === 'answer'}
                            disabled={!answered || !!busy}
                            onPress={() => { void submitAnswer(); }}
                        />
                    ) : (
                        <>
                            <OrbitButton
                                variant="quiet"
                                label={VARIANT_LABEL.deny()}
                                kbd={showKbd ? '⎋' : undefined}
                                haptic="refuse"
                                loading={busy === 'deny'}
                                disabled={!!busy}
                                onPress={() => { void decide('deny'); }}
                            />
                            {extras.map((v) => (
                                <OrbitButton
                                    key={v}
                                    variant="secondary"
                                    label={VARIANT_LABEL[v]()}
                                    kbd={v === alwaysVariant && !locked && showKbd ? '⌘↵' : undefined}
                                    loading={busy === v}
                                    disabled={!!busy}
                                    onPress={() => { void decide(v); }}
                                />
                            ))}
                            <OrbitButton
                                variant="primary"
                                label={VARIANT_LABEL.allow()}
                                kbd={!locked && showKbd ? '↵' : undefined}
                                loading={busy === 'allow'}
                                disabled={!!busy}
                                onPress={() => { void decide('allow'); }}
                            />
                        </>
                    )}
                </View>

                <Animated.View
                    pointerEvents="none"
                    style={[{
                        position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
                        borderRadius: theme.orbit.radius.float, borderWidth: 1, borderColor: c.core,
                    }, flashStyle]}
                />
            </Glass>
        </Animated.View>
    );
}

function Receipt({ kind }: { kind: ReceiptKind }) {
    const { theme } = useUnistyles();
    const s = theme.orbit.space;
    const label = kind === 'allowed' ? t('stage.decision.allowed') : kind === 'denied' ? t('stage.decision.denied') : t('stage.decision.answered');
    return (
        <Animated.View exiting={FadeOut.duration(theme.orbit.motion.duration.move)} testID="decision-receipt">
            <Glass radius="float" style={{ paddingHorizontal: s[4], paddingVertical: s[3], flexDirection: 'row', alignItems: 'center', gap: s[2] }}>
                <StatusGlyph state="readyUnread" />
                <OrbitText variant="label" tone="ready" weight="semibold">{label}</OrbitText>
                <OrbitText variant="label" tone="faint">{`· ${t('stage.decision.justNow')}`}</OrbitText>
            </Glass>
        </Animated.View>
    );
}

export function DecisionCard({ sessionId }: { sessionId: string }) {
    const pending = usePendingDecision(sessionId);
    const session = useSession(sessionId);
    const [receipt, setReceipt] = React.useState<{ kind: ReceiptKind; id: string } | null>(null);

    React.useEffect(() => registerDecisionOwner(sessionId), [sessionId]);
    React.useEffect(() => { setReceipt(null); }, [sessionId]);
    React.useEffect(() => {
        if (!receipt) return;
        const timer = setTimeout(() => setReceipt(null), RECEIPT_MS);
        return () => clearTimeout(timer);
    }, [receipt]);

    const requestId = pending?.request.id ?? null;
    const onDecided = React.useCallback((kind: ReceiptKind) => {
        if (requestId) setReceipt({ kind, id: requestId });
    }, [requestId]);

    if (pending) {
        const codex = session?.metadata?.flavor === 'codex' || pending.request.tool.startsWith('Codex');
        return (
            <PendingCard
                key={pending.request.id}
                sessionId={sessionId}
                request={pending.request}
                count={pending.count}
                codex={codex}
                onDecided={onDecided}
            />
        );
    }
    return receipt ? <Receipt kind={receipt.kind} /> : null;
}
