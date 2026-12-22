import * as React from 'react';
import { useRenderCount } from '@/dev/renderCount';
import { ActivityIndicator, Keyboard, Platform, StyleSheet as RNStyleSheet, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useUnistyles } from 'react-native-unistyles';
import { AgentInputAttachmentStrip } from './AgentInputAttachmentStrip';
import { AttachSheetHost } from '@/stage/attach/AttachSheet';
import type { AttachmentPreview, RejectedAttachment } from '@/sync/attachmentTypes';
import type { AttachmentRejectionReason } from '@/sync/attachmentLimits';
import { generateThumbhash } from '@/utils/thumbhash';
import { getFilesFromClipboard, getFilesFromDrop, fileToAttachmentPreview } from '@/utils/pasteFiles.web';
import { MultiTextInput, KeyPressEvent } from './MultiTextInput';
import { PermissionMode, ModelMode } from './PermissionModeSelector';
import { EffortLevel } from './modelModeOptions';
import { hapticsLight, hapticsError } from './haptics';
import { resolveAgentInputPrimaryAction, shouldOfferStopBesideSend } from './agentInputPrimaryAction';
import { Shaker, ShakeInstance } from './Shaker';
import { useActiveWord } from './autocomplete/useActiveWord';
import { useActiveSuggestions } from './autocomplete/useActiveSuggestions';
import { AgentInputAutocomplete } from './AgentInputAutocomplete';
import { TextInputState, MultiTextInputHandle } from './MultiTextInput';
import { applySuggestion } from './autocomplete/applySuggestion';
import { useSetting, useSession } from '@/sync/storage';
import { hackMode, hackModes } from '@/sync/modeHacks';
import { t } from '@/text';
import { Metadata } from '@/sync/storageTypes';
import { isRunningOnMac } from '@/utils/platform';
import { isRigMetadata } from '@/sync/rig';
import { Glass, OrbitIconButton, OrbitIcon, OrbitPressable, OrbitText, haptic, useReducedMotion, useToneColor } from '@/orbit';
import { useDictation } from '@/stage/dictation/useDictation';
import { DictationButton } from '@/stage/dictation/DictationButton';
import { DictationPanel } from '@/stage/dictation/DictationPanel';
import { panelHeight, panelPhase } from '@/stage/dictation/panelState';
import { useLastKeyboardHeight } from '@/stage/dictation/useKeyboardHeight';
import { getDeviceType } from '@/utils/responsive';
import { ModeChip } from '@/stage/ModeChip';

interface AgentInputProps {
    // `initialValue` seeds the uncontrolled textarea once; keystrokes never
    // round-trip back into it via React, which is what keeps fast typing/
    // deletion crisp. The parent reads the live text via the imperative ref.
    initialValue: string;
    placeholder: string;
    // Fires on every keystroke so the parent can sync derived state (drafts,
    // hasText) — typically wrapped in startTransition / debounce by the caller.
    onChangeText?: (text: string) => void;
    sessionId?: string;
    onSend: (text: string) => void;
    sendIcon?: React.ReactNode;
    onMicPress?: () => void;
    isMicActive?: boolean;
    permissionMode?: PermissionMode | null;
    availableModes?: PermissionMode[];
    onPermissionModeChange?: (mode: PermissionMode) => void;
    modelMode?: ModelMode | null;
    availableModels?: ModelMode[];
    onModelModeChange?: (mode: ModelMode) => void;
    effortLevel?: EffortLevel | null;
    availableEffortLevels?: EffortLevel[];
    onEffortLevelChange?: (level: EffortLevel) => void;
    metadata?: Metadata | null;
    onAbort?: () => void | Promise<void>;
    showAbortButton?: boolean;
    connectionStatus?: {
        text: string;
        color: string;
        dotColor: string;
        isPulsing?: boolean;
        cliStatus?: {
            claude: boolean | null;
            codex: boolean | null;
            gemini?: boolean | null;
        };
    };
    autocompletePrefixes: string[];
    autocompleteSuggestions: (query: string) => Promise<{ key: string, text: string, component: React.ElementType }[]>;
    usageData?: {
        inputTokens: number;
        outputTokens: number;
        cacheCreation: number;
        cacheRead: number;
        contextSize: number;
        contextWindow?: number;
    };
    alwaysShowContextSize?: boolean;
    showSessionStatusInfoInSettings?: boolean;
    /** Hide the auxiliary connection/mode row while reading older messages. */
    showStatusDetails?: boolean;
    sessionStatusGitBranch?: string | null;
    sessionStatusModelLabel?: string | null;
    sessionStatusEffortLabel?: string | null;
    onFileViewerPress?: () => void;
    onStashToggle?: () => boolean;
    agentType?: 'claude' | 'codex' | 'gemini' | 'openclaw' | 'agy';
    onAgentClick?: () => void;
    machineName?: string | null;
    onMachineClick?: () => void;
    currentPath?: string | null;
    onPathClick?: () => void;
    blockSend?: boolean;
    isSendDisabled?: boolean;
    isSending?: boolean;
    minHeight?: number;
    zenMode?: boolean;
    permissionShownInHeader?: boolean;
    toolbarAccessory?: React.ReactNode;
    selectedImages?: AttachmentPreview[];
    onPickImages?: (anchor?: React.RefObject<View | null>) => void;
    onRemoveImage?: (id: string) => void;
    onAddImages?: (previews: Omit<AttachmentPreview, 'id'>[]) => void;
    rejectedAttachments?: RejectedAttachment[];
    onDismissRejected?: (id: string) => void;
    onRejectAttachments?: (items: { name: string; reason: AttachmentRejectionReason }[]) => void;

    provider?: { label: string; options: { key: string; name: string }[]; onChange?: (key: string) => void } | null;
}

const DRAG_IDLE_MS = 140;

export const COMPOSER_NARROW_WIDTH = 520;
export const COMPOSER_FIELD_MIN_WIDTH = 160;
const COMPOSER_CHIP_MIN_WIDTH = 200;

type DropClaimant = { readonly current: unknown };
const dropClaimants = new Set<DropClaimant>();

function distanceToElement(ref: DropClaimant, x: number, y: number): number | null {
    const node = ref.current as { getBoundingClientRect?: () => DOMRect } | null;
    if (!node || typeof node.getBoundingClientRect !== 'function') return null;
    const rect = node.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) return null;
    const dx = Math.max(rect.left - x, 0, x - rect.right);
    const dy = Math.max(rect.top - y, 0, y - rect.bottom);
    return Math.sqrt(dx * dx + dy * dy);
}

function winsDropClaim(ref: DropClaimant, x: number, y: number): boolean {
    let best: { ref: DropClaimant; distance: number } | null = null;
    for (const claimant of dropClaimants) {
        const distance = distanceToElement(claimant, x, y);
        if (distance === null) continue;
        if (!best || distance < best.distance) best = { ref: claimant, distance };
    }
    return best === null || best.ref === ref;
}

export const AgentInput = React.memo(React.forwardRef<MultiTextInputHandle, AgentInputProps>((props, ref) => {
    useRenderCount('AgentInput');
    const { theme } = useUnistyles();
    const screenWidth = useWindowDimensions().width;
    // The compact action row is deliberately limited to the narrow native
    // layout. Desktop web, Mac Catalyst, and tablet-width canvases retain the
    // existing composer affordances rather than inheriting it.
    const compactMobileComposer = Platform.OS !== 'web' && !isRunningOnMac() && screenWidth <= 700;
    const isSendBlocked = props.blockSend ?? false;
    const [composerWidth, setComposerWidth] = React.useState(0);
    const narrow = composerWidth > 0 && composerWidth < COMPOSER_NARROW_WIDTH;
    const stacked = compactMobileComposer || narrow;

    // `hasText` drives only the send-button appearance/enabled state. It's
    // updated via startTransition from the keystroke handler so a busy reducer
    // never blocks the next character from landing in the textarea.
    const [hasText, setHasText] = React.useState(() => props.initialValue.trim().length > 0);

    const [inputFocused, setInputFocused] = React.useState(false);
    const focusHandlers = Platform.OS === 'web' ? {
        onFocus: () => setInputFocused(true),
        onBlur: () => setInputFocused(false),
    } : null;

    const onStashToggleRef = React.useRef(props.onStashToggle);
    onStashToggleRef.current = props.onStashToggle;
    const inputFocusedRef = React.useRef(false);
    inputFocusedRef.current = inputFocused;
    React.useEffect(() => {
        if (Platform.OS !== 'web' || typeof window === 'undefined') return;
        const onKeyDown = (e: KeyboardEvent) => {
            if (!inputFocusedRef.current) return;
            if (!e.ctrlKey || e.metaKey || e.altKey) return;
            if (e.key !== 's' && e.key !== 'S') return;
            const handled = onStashToggleRef.current?.() ?? false;
            if (handled) {
                e.preventDefault();
                e.stopPropagation();
            }
        };
        window.addEventListener('keydown', onKeyDown, true);
        return () => window.removeEventListener('keydown', onKeyDown, true);
    }, []);
    React.useEffect(() => {
        if (Platform.OS !== 'web' || typeof window === 'undefined') return;
        const onKeyDown = (e: KeyboardEvent) => {
            if (!inputFocusedRef.current) return;
            if (!e.altKey || e.metaKey || e.ctrlKey || e.code !== 'Space') return;
            e.preventDefault();
            e.stopPropagation();
            dictationRef.current.toggle();
        };
        window.addEventListener('keydown', onKeyDown, true);
        return () => window.removeEventListener('keydown', onKeyDown, true);
    }, []);
    const hasImages = (props.selectedImages?.length ?? 0) > 0;
    const hasComposerContent = hasText || hasImages;

    // Check if this is a Codex, Gemini, or OpenClaw session
    // Use metadata.flavor for existing sessions, agentType prop for new sessions
    const isRig = isRigMetadata(props.metadata);
    const isCodex = !isRig && (props.metadata?.flavor === 'codex' || props.agentType === 'codex');
    const isGemini = props.metadata?.flavor === 'gemini' || props.agentType === 'gemini';
    const isOpenClaw = props.metadata?.flavor === 'openclaw' || props.agentType === 'openclaw';
    const displayPermissionMode = React.useMemo(() => (
        props.permissionMode ? hackMode(props.permissionMode) : null
    ), [props.permissionMode]);
    const permissionModeKey = displayPermissionMode?.key ?? 'default';
    const availableModes = React.useMemo(() => (
        hackModes(props.availableModes ?? [])
    ), [props.availableModes]);
    const availableModels = props.availableModels ?? [];
    const availableEffortLevels = props.availableEffortLevels ?? [];
    const isSandboxEnabled = React.useMemo(() => {
        const sandbox = props.metadata?.sandbox as unknown;
        if (!sandbox) {
            return false;
        }
        if (typeof sandbox === 'object' && sandbox !== null && 'enabled' in sandbox) {
            return Boolean((sandbox as { enabled?: unknown }).enabled);
        }
        return true;
    }, [props.metadata?.sandbox]);
    const isSandboxedYoloMode = isSandboxEnabled && (
        permissionModeKey === 'bypassPermissions' || permissionModeKey === 'yolo'
    );

    const withSandboxSuffix = React.useCallback((label: string, modeKey?: string) => {
        if (!isSandboxEnabled) {
            return label;
        }
        if (modeKey === 'bypassPermissions' || modeKey === 'yolo') {
            return `${label} (sandboxed)`;
        }
        return label;
    }, [isSandboxEnabled]);

    const agentInputEnterToSend = useSetting('agentInputEnterToSend');

    // Abort button state
    const [isAborting, setIsAborting] = React.useState(false);
    const [stopRequested, setStopRequested] = React.useState(false);
    const [dragActive, setDragActive] = React.useState(false);
    const dropClaimRef = React.useRef<View | null>(null);
    const shakerRef = React.useRef<ShakeInstance>(null);
    const escArmedAtRef = React.useRef<number | null>(null);
    const sendBlockShakerRef = React.useRef<ShakeInstance>(null);
    const inputRef = React.useRef<MultiTextInputHandle>(null);
    const sessionThinking = useSession(props.sessionId ?? '')?.thinking === true;
    const dictation = useDictation(inputRef);
    const dictationRef = React.useRef(dictation);
    dictationRef.current = dictation;
    const dictationPhone = Platform.OS !== 'web' && getDeviceType() === 'phone';
    const lastKeyboardHeight = useLastKeyboardHeight();
    const dictationPhase = panelPhase(dictation.state, dictation.failure);
    const onMicPress = React.useCallback(() => {
        if (dictationPhone && dictationRef.current.state === 'idle') Keyboard.dismiss();
        dictationRef.current.toggle();
    }, [dictationPhone]);
    const onPanelKeyboard = React.useCallback(() => {
        dictationRef.current.stop();
        dictationRef.current.dismissFailure();
        inputRef.current?.focus();
    }, []);
    const canPressSendButton = hasComposerContent && !props.isSending && !props.isSendDisabled;

    // A local acknowledgement avoids leaving Stop visible forever when the
    // session-status update arrives after the abort RPC has completed. The next
    // agent turn, or the eventual idle update, makes Stop eligible again.
    React.useEffect(() => {
        if (!props.showAbortButton) {
            setStopRequested(false);
        }
    }, [props.showAbortButton]);

    // Forward ref to the MultiTextInput
    React.useImperativeHandle(ref, () => ({
        getText: () => inputRef.current?.getText() ?? '',
        setTextAndSelection: (text, selection) => inputRef.current?.setTextAndSelection(text, selection),
        focus: () => inputRef.current?.focus(),
        blur: () => inputRef.current?.blur(),
    }), []);

    const onAddImagesProp = props.onAddImages;
    const onRejectAttachmentsProp = props.onRejectAttachments;
    React.useEffect(() => {
        if (Platform.OS !== 'web' || !onAddImagesProp) return;
        dropClaimants.add(dropClaimRef);

        const handlePaste = async (e: ClipboardEvent) => {
            // Only handle pastes targeted at a focused text-editable element.
            // The listener is attached to document, so without this guard a
            // paste in the URL bar, another modal, or any focused-elsewhere
            // input would steal images intended for somewhere else.
            const active = document.activeElement;
            const isEditableTarget = active instanceof HTMLInputElement
                || active instanceof HTMLTextAreaElement
                || (active instanceof HTMLElement && active.isContentEditable);
            if (!isEditableTarget) return;

            const root = dropClaimRef.current as { contains?: (n: Node) => boolean } | null;
            if (root && typeof root.contains === 'function' && !root.contains(active)) return;

            const files = getFilesFromClipboard(e);
            if (!files.length) return;
            e.preventDefault();
            await ingest(files);
        };

        const ingest = async (files: File[]) => {
            const built = await Promise.all(
                files.map(async (f) => ({ file: f, preview: await fileToPreview(f) })),
            );
            const previews = built.filter(b => b.preview).map(b => b.preview!);
            const unreadable = built.filter(b => !b.preview)
                .map(b => ({ name: b.file.name || 'file', reason: 'unreadable' as const }));
            if (unreadable.length && onRejectAttachmentsProp) onRejectAttachmentsProp(unreadable);
            if (previews.length) onAddImagesProp(previews);
        };

        const fileToPreview = (file: File) => fileToAttachmentPreview(file, generateThumbhash);

        // dragover must call preventDefault for drop to fire; we gate on
        // `types.includes('Files')` so we don't hijack drag-text/HTML in the
        // rest of the app.
        const isFileDrag = (e: DragEvent) => {
            const types = e.dataTransfer?.types;
            if (!types) return false;
            // DataTransferItemList vs DOMStringList — both expose .includes-ish.
            for (let i = 0; i < types.length; i++) {
                if (types[i] === 'Files') return true;
            }
            return false;
        };

        let idleTimer: ReturnType<typeof setTimeout> | null = null;
        const clearIdle = () => { if (idleTimer) { clearTimeout(idleTimer); idleTimer = null; } };
        const markDragActive = () => {
            setDragActive(true);
            clearIdle();
            idleTimer = setTimeout(() => setDragActive(false), DRAG_IDLE_MS);
        };
        const endDrag = () => { clearIdle(); setDragActive(false); };

        const handleDragOver = (e: DragEvent) => {
            if (!isFileDrag(e)) return;
            e.preventDefault();
            if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
            if (!winsDropClaim(dropClaimRef, e.clientX, e.clientY)) {
                endDrag();
                return;
            }
            markDragActive();
        };

        const handleDrop = async (e: DragEvent) => {
            if (!isFileDrag(e)) return;
            e.preventDefault();
            endDrag();
            if (!winsDropClaim(dropClaimRef, e.clientX, e.clientY)) return;
            const { files, directories } = getFilesFromDrop(e);
            if (directories.length && onRejectAttachmentsProp) {
                onRejectAttachmentsProp(directories.map(name => ({ name, reason: 'unreadable' as const })));
            }
            if (files.length) { await ingest(files); return; }
            if (directories.length) return;
            console.warn('[drop] a file drag delivered no readable files', { types: Array.from(e.dataTransfer?.types ?? []), items: e.dataTransfer?.items?.length ?? 0 });
            onRejectAttachmentsProp?.([{ name: 'dropped file', reason: 'unreadable' as const }]);
        };

        document.addEventListener('paste', handlePaste as any);
        document.addEventListener('dragover', handleDragOver);
        document.addEventListener('drop', handleDrop);
        document.addEventListener('dragend', endDrag);
        window.addEventListener('blur', endDrag);
        return () => {
            clearIdle();
            dropClaimants.delete(dropClaimRef);
            document.removeEventListener('paste', handlePaste as any);
            document.removeEventListener('dragover', handleDragOver);
            document.removeEventListener('drop', handleDrop);
            document.removeEventListener('dragend', endDrag);
            window.removeEventListener('blur', endDrag);
        };
    }, [onAddImagesProp, onRejectAttachmentsProp]);

    // Autocomplete state — text + selection. Updated via startTransition so
    // typing renders the character immediately and the autocomplete pipeline
    // catches up on the next idle frame instead of blocking input.
    const [inputState, setInputState] = React.useState<TextInputState>(() => ({
        text: props.initialValue,
        selection: { start: props.initialValue.length, end: props.initialValue.length }
    }));

    const onChangeTextProp = props.onChangeText;
    const handleTextChange = React.useCallback((text: string) => {
        React.startTransition(() => {
            setHasText(text.trim().length > 0);
        });
        onChangeTextProp?.(text);
    }, [onChangeTextProp]);

    const handleInputStateChange = React.useCallback((newState: TextInputState) => {
        React.startTransition(() => {
            setInputState(newState);
        });
    }, []);

    // Use the tracked selection from inputState
    const activeWord = useActiveWord(inputState.text, inputState.selection, props.autocompletePrefixes);
    // Using default options: clampSelection=true, autoSelectFirst=true, wrapAround=true
    // To customize: useActiveSuggestions(activeWord, props.autocompleteSuggestions, { clampSelection: false, wrapAround: false })
    const [suggestions, selected, moveUp, moveDown] = useActiveSuggestions(activeWord, props.autocompleteSuggestions, { clampSelection: true, wrapAround: true });

    // Debug logging
    // React.useEffect(() => {
    //     console.log('🔍 Autocomplete Debug:', JSON.stringify({
    //         value: props.value,
    //         inputState,
    //         activeWord,
    //         suggestionsCount: suggestions.length,
    //         selected,
    //         prefixes: props.autocompletePrefixes
    //     }, null, 2));
    // }, [props.value, inputState, activeWord, suggestions.length, selected]);

    // Handle suggestion selection
    const handleSuggestionSelect = React.useCallback((index: number) => {
        if (!suggestions[index] || !inputRef.current) return;

        const suggestion = suggestions[index];

        // Apply the suggestion
        const result = applySuggestion(
            inputState.text,
            inputState.selection,
            suggestion.text,
            props.autocompletePrefixes,
            true // add space after
        );

        // Use imperative API to set text and selection
        inputRef.current.setTextAndSelection(result.text, {
            start: result.cursorPosition,
            end: result.cursorPosition
        });

        // console.log('Selected suggestion:', suggestion.text);

        // Small haptic feedback
        hapticsLight();
    }, [suggestions, inputState, props.autocompletePrefixes]);

    // Handle abort button press
    const handleAbortPress = React.useCallback(async () => {
        if (!props.onAbort) return;

        setStopRequested(true);
        setIsAborting(true);
        const startTime = Date.now();

        try {
            await props.onAbort?.();

            // Ensure minimum 300ms loading time
            const elapsed = Date.now() - startTime;
            if (elapsed < 300) {
                await new Promise(resolve => setTimeout(resolve, 300 - elapsed));
            }
        } catch (error) {
            // Shake on error
            setStopRequested(false);
            shakerRef.current?.shake();
            console.error('Abort RPC call failed:', error);
        } finally {
            setIsAborting(false);
        }
    }, [props.onAbort]);

    const handleBlockedSendAttempt = React.useCallback(() => {
        if (!isSendBlocked || !hasText || props.isSending) return;
        hapticsError();
        sendBlockShakerRef.current?.shake();
    }, [hasText, isSendBlocked, props.isSending]);

    const handleSendPress = React.useCallback(() => {
        if (isSendBlocked) {
            handleBlockedSendAttempt();
            return;
        }
        if (props.isSendDisabled || props.isSending) return;

        hapticsLight();
        dictationRef.current.stop({ flush: false });
        // Live read avoids stalling behind the transitioned `hasText`.
        const liveText = inputRef.current?.getText() ?? '';
        if (liveText.trim().length > 0 || hasImages) {
            setStopRequested(false);
            props.onSend(liveText);
        }
    }, [handleBlockedSendAttempt, hasImages, isSendBlocked, props.isSendDisabled, props.isSending, props.onSend]);

    // Handle keyboard navigation
    const handleKeyPress = React.useCallback((event: KeyPressEvent): boolean => {
        // Handle autocomplete navigation first
        if (suggestions.length > 0) {
            if (event.key === 'ArrowUp') {
                moveUp();
                return true;
            } else if (event.key === 'ArrowDown') {
                moveDown();
                return true;
            } else if ((event.key === 'Enter' || (event.key === 'Tab' && !event.shiftKey))) {
                // Both Enter and Tab select the current suggestion
                // If none selected (selected === -1), select the first one
                const indexToSelect = selected >= 0 ? selected : 0;
                handleSuggestionSelect(indexToSelect);
                return true;
            } else if (event.key === 'Escape') {
                // Clear suggestions by collapsing selection (triggers activeWord to clear)
                if (inputRef.current) {
                    const cursorPos = inputState.selection.start;
                    inputRef.current.setTextAndSelection(inputState.text, {
                        start: cursorPos,
                        end: cursorPos
                    });
                }
                return true;
            }
        }

        if (event.key === 'Escape' && props.showAbortButton && props.onAbort && !isAborting) {
            const now = Date.now();
            if (escArmedAtRef.current && now - escArmedAtRef.current < 1500) {
                escArmedAtRef.current = null;
                haptic('refuse');
                handleAbortPress();
            } else {
                escArmedAtRef.current = now;
                sendBlockShakerRef.current?.shake?.();
            }
            return true;
        }

        if (event.key === 's' && event.ctrlKey && props.onStashToggle) {
            return props.onStashToggle();
        }

        // Original key handling
        if (Platform.OS === 'web') {
            // On mobile web (touch devices), Enter should insert a newline since
            // there's no Shift key available. Users send via the send button instead.
            // Use pointer:coarse media query instead of ontouchstart/maxTouchPoints
            // to avoid false positives on Windows touch-screen laptops with keyboards.
            const isTouchDevice = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;
            if (agentInputEnterToSend && event.key === 'Enter' && !event.shiftKey && !isTouchDevice) {
                // Read live text from the textarea — `hasText` is debounced via
                // startTransition and would lag behind a quick type-then-Enter.
                const liveText = inputRef.current?.getText() ?? '';
                if (liveText.trim()) {
                    if (isSendBlocked) {
                        handleBlockedSendAttempt();
                    } else if (!props.isSendDisabled) {
                        dictationRef.current.stop({ flush: false });
                        props.onSend(liveText);
                    }
                    return true; // Key was handled
                }
            }
            // Handle Shift+Tab for permission mode switching
            if (event.key === 'Tab' && event.shiftKey && props.onPermissionModeChange && availableModes.length > 0) {
                const currentIndex = availableModes.findIndex((mode) => mode.key === permissionModeKey);
                const nextIndex = ((currentIndex >= 0 ? currentIndex : 0) + 1) % availableModes.length;
                props.onPermissionModeChange(availableModes[nextIndex]);
                hapticsLight();
                return true; // Key was handled, prevent default tab behavior
            }

        }
        return false; // Key was not handled
    }, [suggestions, moveUp, moveDown, selected, handleSuggestionSelect, props.showAbortButton, props.onAbort, isAborting, handleAbortPress, agentInputEnterToSend, props.onSend, props.onPermissionModeChange, availableModes, permissionModeKey, isSendBlocked, handleBlockedSendAttempt, props.isSendDisabled]);

    const c = theme.orbit.colors;
    const s = theme.orbit.space;
    const sendFade = useSharedValue(hasComposerContent ? 1 : 0);
    React.useEffect(() => {
        sendFade.value = withTiming(hasComposerContent ? 1 : 0, { duration: theme.orbit.motion.duration.tap });
    }, [hasComposerContent]);
    const sendFadeStyle = useAnimatedStyle(() => ({ opacity: sendFade.value }));
    const softColor = useToneColor()('soft');

    const permissionTitle = isCodex
        ? t('agentInput.codexPermissionMode.title')
        : isGemini
            ? t('agentInput.geminiPermissionMode.title')
            : t('agentInput.permissionMode.title');

    const attachAnchorRef = React.useRef<View>(null);
    const attachButton = props.onPickImages ? (
        <View ref={attachAnchorRef} collapsable={false}>
            <OrbitIconButton
                icon="attach"
                active={hasImages}
                accessibilityLabel={t('stage.composer.attach')}
                onPress={() => props.onPickImages?.(attachAnchorRef)}
            />
            <AttachSheetHost anchor={attachAnchorRef} />
        </View>
    ) : null;

    const modeChip = props.zenMode ? null : (
        <ModeChip
            modelMode={props.modelMode}
            availableModels={availableModels}
            onModelChange={props.onModelModeChange}
            permissionMode={displayPermissionMode}
            availableModes={availableModes}
            onPermissionChange={props.onPermissionModeChange}
            permissionName={(mode) => withSandboxSuffix(mode.name, mode.key)}
            permissionTitle={permissionTitle}
            effortLevel={props.effortLevel}
            availableEfforts={availableEffortLevels}
            onEffortChange={props.onEffortLevelChange}
            provider={props.provider}
            contextSize={props.usageData?.contextSize}
            contextWindow={props.usageData?.contextWindow}
            compact={stacked}
        />
    );

    const micButton = (
        <DictationButton
            active={dictation.active}
            disabled={!!props.isSendDisabled && !dictation.active}
            accessibilityLabel={dictation.active ? t('stage.composer.dictateStop') : t('stage.composer.dictate')}
            onPress={onMicPress}
        />
    );

    const stopVisible = !!props.showAbortButton && !stopRequested && (!props.sessionId || sessionThinking);
    const canAbort = !!props.onAbort;
    const primaryAction = resolveAgentInputPrimaryAction({
        hasComposerContent,
        isSendBlocked,
        isSendDisabled: !!props.isSendDisabled,
        showAbortButton: stopVisible,
        canAbort,
    });
    const offerStopBesideSend = shouldOfferStopBesideSend({
        hasComposerContent,
        showAbortButton: stopVisible,
        canAbort,
    });

    const stopButton = isAborting ? (
        <View style={{ width: 32, height: 32, alignItems: 'center', justifyContent: 'center' }}>
            <ActivityIndicator size="small" color={c.danger} />
        </View>
    ) : (
        <OrbitIconButton
            icon="stop"
            tone="danger"
            haptic="refuse"
            accessibilityLabel={t('stage.composer.stopAgent')}
            onPress={() => { void handleAbortPress(); }}
        />
    );

    const sendButton = (
        <Animated.View style={sendFadeStyle} pointerEvents={hasComposerContent ? 'auto' : 'none'}>
            {props.isSending ? (
                <View style={{ width: 32, height: 32, alignItems: 'center', justifyContent: 'center' }}>
                    <ActivityIndicator size="small" color={c.core} />
                </View>
            ) : isSendBlocked ? (
                <OrbitIconButtonLock onPress={handleSendPress} label={t('stage.composer.sendBlocked')} color={softColor} />
            ) : (
                <OrbitIconButton
                    icon="send"
                    tone="core"
                    haptic="confirm"
                    disabled={!canPressSendButton}
                    accessibilityLabel={t('stage.composer.send')}
                    onPress={handleSendPress}
                />
            )}
        </Animated.View>
    );

    const primarySlot = primaryAction === 'stop' ? stopButton : (
        <>
            {offerStopBesideSend ? stopButton : null}
            {sendButton}
        </>
    );

    const field = (
        <View style={{ flex: 1, minWidth: stacked ? 0 : COMPOSER_FIELD_MIN_WIDTH, minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: s[2] }}>
            <View style={{ flex: 1, minWidth: 0, justifyContent: 'center' }}>
                <MultiTextInput
                    ref={inputRef}
                    defaultValue={props.initialValue}
                    paddingTop={s[2]}
                    paddingBottom={s[2]}
                    onChangeText={handleTextChange}
                    placeholder={dictation.active ? t('stage.composer.listening') : stacked ? t('stage.composer.placeholderShort') : props.placeholder}
                    onKeyPress={handleKeyPress}
                    onStateChange={handleInputStateChange}
                    maxHeight={6 * 22 + 2 * s[2]}
                />
            </View>
        </View>
    );

    return (
        <View
            ref={dropClaimRef}
            {...(Platform.OS === 'web' ? ({ dataSet: { composer: '1' } } as object) : null)}
            style={{ width: '100%', alignItems: 'center', paddingHorizontal: Platform.OS === 'web' ? 0 : s[2] }}
        >
            <View
                style={{ width: '100%', maxWidth: theme.orbit.size.stageMaxWidth, position: 'relative' }}
                onLayout={(e) => setComposerWidth(Math.round(e.nativeEvent.layout.width))}
            >
                {suggestions.length > 0 && (
                    <View style={{ position: 'absolute', left: 0, right: 0, bottom: '100%', paddingBottom: s[2], zIndex: 50 }}>
                        <AgentInputAutocomplete
                            suggestions={suggestions.map(sg => {
                                const Component = sg.component;
                                return <Component key={sg.key} />;
                            })}
                            selectedIndex={selected}
                            onSelect={handleSuggestionSelect}
                            itemHeight={AUTOCOMPLETE_ITEM_HEIGHT}
                        />
                    </View>
                )}

                <Shaker ref={sendBlockShakerRef}>
                    <Glass radius="float" style={{ borderColor: inputFocused ? c.core : c.glassBorder }}>
                        <View {...(focusHandlers as object | null)}>
                            <AgentInputAttachmentStrip
                                images={props.selectedImages ?? []}
                                onRemove={props.onRemoveImage ?? (() => {})}
                                rejected={props.rejectedAttachments}
                                onDismissRejected={props.onDismissRejected}
                            />
                            {dictation.error ? (
                                <View style={{ paddingHorizontal: s[3], paddingTop: s[2] }}>
                                    <OrbitText variant="label" tone="danger" numberOfLines={1}>{dictation.error}</OrbitText>
                                </View>
                            ) : null}
                            {stacked ? (
                                <View style={{ paddingHorizontal: s[3], paddingTop: s[1], paddingBottom: s[1], gap: s[1] }}>
                                    {field}
                                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: s[1] }}>
                                        {attachButton}
                                        <View style={{ flex: 1 }} />
                                        {composerWidth > 0 && composerWidth < COMPOSER_CHIP_MIN_WIDTH ? null : <View style={{ flexShrink: 1, minWidth: 0 }}>{modeChip}</View>}
                                        {micButton}
                                        {primarySlot}
                                    </View>
                                </View>
                            ) : (
                                <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: s[1], paddingHorizontal: s[2], paddingVertical: s[1] }}>
                                    {attachButton}
                                    {field}
                                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: s[1], height: 36 }}>
                                        {modeChip}
                                        {micButton}
                                        {primarySlot}
                                    </View>
                                </View>
                            )}
                        </View>
                        <ComposerDropZone active={dragActive} />
                    </Glass>
                </Shaker>
                <DictationPanel
                    phase={dictationPhase}
                    message={dictation.failure}
                    height={panelHeight(dictationPhone, lastKeyboardHeight)}
                    phone={dictationPhone}
                    onStop={() => dictationRef.current.stop()}
                    onKeyboard={onPanelKeyboard}
                    onDone={dictation.dismissFailure}
                />
            </View>
        </View>
    );
}));

const AUTOCOMPLETE_ITEM_HEIGHT = 40;

function OrbitIconButtonLock({ onPress, label, color }: { onPress: () => void; label: string; color: string }) {
    const { theme } = useUnistyles();
    return (
        <OrbitPressable
            onPress={onPress}
            haptic="refuse"
            hover
            hoverColor={theme.orbit.colors.raised}
            accessibilityLabel={label}
            style={{ width: 32, height: 32, alignItems: 'center', justifyContent: 'center', borderRadius: theme.orbit.radius.control }}
        >
            <Ionicons name="lock-closed-outline" size={theme.orbit.size.icon} color={color} />
        </OrbitPressable>
    );
}

const ComposerDropZone = React.memo(({ active }: { active: boolean }) => {
    const { theme } = useUnistyles();
    const reduced = useReducedMotion();
    const progress = useSharedValue(0);
    const [mounted, setMounted] = React.useState(active);

    React.useEffect(() => {
        if (active) setMounted(true);
        if (reduced) {
            progress.value = active ? 1 : 0;
            setMounted(active);
            return;
        }
        progress.value = withTiming(active ? 1 : 0, { duration: theme.orbit.motion.duration.tap }, (finished) => {
            if (finished && !active) runOnJS(setMounted)(false);
        });
    }, [active, reduced]);

    const animated = useAnimatedStyle(() => ({ opacity: progress.value }));

    if (!mounted) return null;

    const c = theme.orbit.colors;
    return (
        <Animated.View
            pointerEvents="none"
            style={[RNStyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', backgroundColor: c.glassStrong }, animated]}
        >
            <View
                style={{
                    position: 'absolute', top: theme.orbit.space[1], left: theme.orbit.space[1], right: theme.orbit.space[1], bottom: theme.orbit.space[1],
                    borderRadius: theme.orbit.radius.card, borderWidth: 1, borderStyle: 'dashed', borderColor: c.core,
                }}
            />
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.orbit.space[2] }}>
                <OrbitIcon name="attach" tone="core" />
                <OrbitText variant="body" weight="semibold" tone="core">{t('imageUpload.dropToAttach')}</OrbitText>
            </View>
        </Animated.View>
    );
});
