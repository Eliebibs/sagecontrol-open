import React, { useEffect, useRef, useState } from 'react';
import {
    Animated,
    Easing,
    ScrollView,
    StyleSheet,
    Text,
    View,
    Platform,
    useWindowDimensions,
    type StyleProp,
    type TextStyle,
    type ViewStyle,
} from 'react-native';
import { sessionAllow, sessionDeny, sessionSetAgentModes } from '@/sync/ops';
import { decidePermission } from '@/sync/decide';
import { useUnistyles } from 'react-native-unistyles';
import { PressableSurface } from '@/components/PressableSurface';
import { hapticsLight } from '@/components/haptics';
import { storage } from '@/sync/storage';
import { t } from '@/text';
import { useIsTablet } from '@/utils/responsive';
import { useHasDecisionOwner } from '@/stage/decisionOwnership';
import { OrbitText, StatusGlyph } from '@/orbit';

interface PermissionActionButtonProps {
    label: string;
    loading: boolean;
    disabled: boolean;
    onPress: () => void;
    pulseHalfCycle: number;
    buttonStyle: StyleProp<ViewStyle>;
    contentStyle: StyleProp<ViewStyle>;
    textStyle: StyleProp<TextStyle>;
    ringStyle: StyleProp<ViewStyle>;
    ringColor: string;
    numberOfLines?: number;
}

const PermissionActionButton = React.memo(function PermissionActionButton({
    label,
    loading,
    disabled,
    onPress,
    pulseHalfCycle,
    buttonStyle,
    contentStyle,
    textStyle,
    ringStyle,
    ringColor,
    numberOfLines = 1,
}: PermissionActionButtonProps) {
    const pulse = useRef(new Animated.Value(0)).current;

    useEffect(() => {
        if (!loading) {
            pulse.stopAnimation();
            pulse.setValue(0);
            return;
        }

        pulse.setValue(0);
        const animation = Animated.loop(
            Animated.sequence([
                Animated.timing(pulse, {
                    toValue: 1,
                    duration: pulseHalfCycle,
                    easing: Easing.inOut(Easing.quad),
                    useNativeDriver: true,
                }),
                Animated.timing(pulse, {
                    toValue: 0,
                    duration: pulseHalfCycle,
                    easing: Easing.inOut(Easing.quad),
                    useNativeDriver: true,
                }),
            ]),
        );
        animation.start();

        return () => {
            animation.stop();
        };
    }, [loading, pulse, pulseHalfCycle]);

    const ringOpacity = pulse.interpolate({
        inputRange: [0, 1],
        outputRange: [0.18, 0.52],
    });

    return (
        <PressableSurface
            style={buttonStyle}
            onPress={onPress}
            disabled={disabled}
        >
            <View style={contentStyle}>
                <Text style={textStyle} numberOfLines={numberOfLines} ellipsizeMode="tail">
                    {label}
                </Text>
            </View>
            {loading ? (
                <Animated.View
                    pointerEvents="none"
                    style={[
                        ringStyle,
                        {
                            borderColor: ringColor,
                            opacity: ringOpacity,
                        },
                    ]}
                />
            ) : null}
        </PressableSurface>
    );
});

interface PermissionFooterProps {
    permission: {
        id: string;
        status: "pending" | "approved" | "denied" | "canceled";
        reason?: string;
        mode?: string;
        allowedTools?: string[];
        decision?: 'approved' | 'approved_for_session' | 'denied' | 'abort';
    };
    sessionId: string;
    toolName: string;
    toolInput?: any;
    metadata?: any;
}

export const PermissionFooter: React.FC<PermissionFooterProps> = ({ permission, sessionId, toolName, toolInput, metadata }) => {
    const { theme } = useUnistyles();
    const isTablet = useIsTablet();
    const { height: windowHeight } = useWindowDimensions();
    const [loadingButton, setLoadingButton] = useState<'allow' | 'deny' | 'abort' | null>(null);
    const [loadingAllEdits, setLoadingAllEdits] = useState(false);
    const [loadingBypass, setLoadingBypass] = useState(false);
    const [loadingForSession, setLoadingForSession] = useState(false);
    const cardOwns = useHasDecisionOwner(sessionId);
    const statusNow: string = permission.status;
    if (cardOwns || statusNow !== 'pending') {
        const gap = theme.orbit.space[2];
        const label = statusNow === 'pending'
            ? t('stage.decision.waitingBelow')
            : statusNow === 'approved'
                ? t('stage.decision.allowed')
                : statusNow === 'denied'
                    ? t('stage.decision.denied')
                    : null;
        if (!label) return null;
        return (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap, paddingHorizontal: theme.orbit.space[3], paddingVertical: theme.orbit.space[2] }}>
                <StatusGlyph state={statusNow === 'pending' ? 'needsYou' : statusNow === 'approved' ? 'readyUnread' : 'off'} />
                <OrbitText variant="label" tone={statusNow === 'pending' ? 'needsYou' : statusNow === 'approved' ? 'ready' : 'soft'}>{label}</OrbitText>
            </View>
        );
    }

    // Check if this is a Codex session - check both metadata.flavor and tool name prefix
    const isCodex = metadata?.flavor === 'codex' || toolName.startsWith('Codex');

    const handleApprove = async () => {
        if (permission.status !== 'pending' || loadingButton !== null || loadingAllEdits || loadingBypass || loadingForSession) return;

        setLoadingButton('allow');
        try {
            await decidePermission({ sessionId, requestId: permission.id, decision: 'allow', tool: toolName });
        } catch (error) {
            console.error('Failed to approve permission:', error);
        } finally {
            setLoadingButton(null);
        }
    };

    const handleApproveAllEdits = async () => {
        if (permission.status !== 'pending' || loadingButton !== null || loadingAllEdits || loadingBypass || loadingForSession) return;

        setLoadingAllEdits(true);
        try {
            await sessionAllow(sessionId, permission.id, 'acceptEdits');
            // Update the session permission mode to 'acceptEdits' for future permissions
            sessionSetAgentModes(sessionId, { permissionMode: 'acceptEdits' });
        } catch (error) {
            console.error('Failed to approve all edits:', error);
        } finally {
            setLoadingAllEdits(false);
        }
    };

    const handleBypassPermissions = async () => {
        if (permission.status !== 'pending' || loadingButton !== null || loadingAllEdits || loadingBypass || loadingForSession) return;

        setLoadingBypass(true);
        try {
            await sessionAllow(sessionId, permission.id, 'bypassPermissions');
            sessionSetAgentModes(sessionId, { permissionMode: 'bypassPermissions' });
        } catch (error) {
            console.error('Failed to bypass permissions:', error);
        } finally {
            setLoadingBypass(false);
        }
    };

    const handleApproveForSession = async () => {
        if (permission.status !== 'pending' || loadingButton !== null || loadingAllEdits || loadingBypass || loadingForSession || !toolName) return;

        setLoadingForSession(true);
        try {
            // Special handling for Bash tool - include exact command
            let toolIdentifier = toolName;
            if (toolName === 'Bash' && toolInput?.command) {
                const command = toolInput.command;
                toolIdentifier = `Bash(${command})`;
            }
            
            await sessionAllow(sessionId, permission.id, undefined, [toolIdentifier]);
        } catch (error) {
            console.error('Failed to approve for session:', error);
        } finally {
            setLoadingForSession(false);
        }
    };

    const handleDeny = async () => {
        if (permission.status !== 'pending' || loadingButton !== null || loadingAllEdits || loadingBypass || loadingForSession) return;

        setLoadingButton('deny');
        try {
            await decidePermission({ sessionId, requestId: permission.id, decision: 'deny', tool: toolName });
        } catch (error) {
            console.error('Failed to deny permission:', error);
        } finally {
            setLoadingButton(null);
        }
    };
    
    // Codex-specific handlers
    const handleCodexApprove = async () => {
        if (permission.status !== 'pending' || loadingButton !== null || loadingForSession) return;
        
        setLoadingButton('allow');
        try {
            await decidePermission({ sessionId, requestId: permission.id, decision: 'allow', tool: toolName, provider: 'codex' });
        } catch (error) {
            console.error('Failed to approve permission:', error);
        } finally {
            setLoadingButton(null);
        }
    };
    
    const handleCodexApproveForSession = async () => {
        if (permission.status !== 'pending' || loadingButton !== null || loadingForSession) return;
        
        setLoadingForSession(true);
        try {
            await sessionAllow(sessionId, permission.id, undefined, undefined, 'approved_for_session');
        } catch (error) {
            console.error('Failed to approve for session:', error);
        } finally {
            setLoadingForSession(false);
        }
    };
    
    const handleCodexAbort = async () => {
        if (permission.status !== 'pending' || loadingButton !== null || loadingForSession) return;
        
        setLoadingButton('abort');
        try {
            await decidePermission({ sessionId, requestId: permission.id, decision: 'deny', tool: toolName, provider: 'codex' });
        } catch (error) {
            console.error('Failed to abort permission:', error);
        } finally {
            setLoadingButton(null);
        }
    };

    const isApproved = permission.status === 'approved';
    const isDenied = permission.status === 'denied';
    const isPending = permission.status === 'pending';

    // Helper function to check if tool matches allowed pattern
    const isToolAllowed = (toolName: string, toolInput: any, allowedTools: string[] | undefined): boolean => {
        if (!allowedTools) return false;
        
        // Direct match for non-Bash tools
        if (allowedTools.includes(toolName)) return true;
        
        // For Bash, check exact command match
        if (toolName === 'Bash' && toolInput?.command) {
            const command = toolInput.command;
            return allowedTools.includes(`Bash(${command})`);
        }
        
        return false;
    };

    // Detect which button was used based on mode (for Claude) or decision (for Codex)
    const isApprovedViaAllow = isApproved && permission.mode !== 'acceptEdits' && permission.mode !== 'bypassPermissions' && !isToolAllowed(toolName, toolInput, permission.allowedTools);
    const isApprovedViaAllEdits = isApproved && permission.mode === 'acceptEdits';
    const isApprovedViaBypass = isApproved && permission.mode === 'bypassPermissions';
    const isApprovedForSession = isApproved && isToolAllowed(toolName, toolInput, permission.allowedTools);
    
    // Codex-specific status detection with fallback
    const isCodexApproved = isCodex && isApproved && (permission.decision === 'approved' || !permission.decision);
    const isCodexApprovedForSession = isCodex && isApproved && permission.decision === 'approved_for_session';
    const isCodexAborted = isCodex && isDenied && permission.decision === 'abort';

    const styles = StyleSheet.create({
        container: {
            paddingHorizontal: 6,
            paddingTop: 6,
            paddingBottom: 10,
            justifyContent: 'center',
        },
        optionsScroll: {
            maxHeight: Math.min(280, Math.round(windowHeight * 0.4)),
        },
        buttonContainer: {
            flexDirection: 'column',
            gap: theme.spacing.sm,
            alignItems: isTablet ? 'flex-end' : 'stretch',
        },
        button: {
            paddingHorizontal: theme.spacing.lg,
            paddingVertical: theme.spacing.sm,
            borderRadius: theme.radius.lg,
            backgroundColor: theme.colors.surfaceHigh,
            alignItems: 'center',
            justifyContent: 'center',
            minHeight: 44,
            maxWidth: '100%',
            borderWidth: 1,
            borderColor: theme.colors.border,
            flexShrink: 1,
            overflow: 'hidden',
            position: 'relative',
        },
        buttonAllow: {
            backgroundColor: theme.colors.permissionButton.allow.background,
            borderColor: theme.colors.permissionButton.allow.background,
        },
        buttonDeny: {
            backgroundColor: theme.colors.permissionButton.deny.background,
            borderColor: theme.colors.permissionButton.deny.background,
        },
        buttonAllowAll: {
            backgroundColor: theme.colors.permissionButton.allowAll.background,
            borderColor: theme.colors.permissionButton.allowAll.background,
        },
        buttonSelected: {
            backgroundColor: theme.colors.permissionButton.selected.background,
            borderColor: theme.colors.permissionButton.selected.border,
            opacity: 1,
        },
        buttonInactive: {
            backgroundColor: theme.colors.permissionButton.inactive.background,
            borderColor: theme.colors.permissionButton.inactive.border,
            opacity: 0.55,
        },
        buttonContent: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: theme.spacing.xs,
            minHeight: 18,
            minWidth: 0,
        },
        buttonRing: {
            ...StyleSheet.absoluteFillObject,
            top: -1,
            right: -1,
            bottom: -1,
            left: -1,
            borderRadius: theme.radius.lg,
            borderWidth: 2,
        },
        buttonLoading: {
            opacity: 1,
        },
        buttonText: {
            fontSize: theme.typography.size.callout,
            lineHeight: theme.typography.lineHeight.callout,
            letterSpacing: theme.typography.tracking.callout,
            fontFamily: theme.typography.family.sansMedium,
            color: theme.colors.text,
        },
        buttonTextAllow: {
            color: theme.colors.permissionButton.allow.text,
        },
        buttonTextDeny: {
            color: theme.colors.permissionButton.deny.text,
        },
        buttonTextAllowAll: {
            color: theme.colors.permissionButton.allowAll.text,
        },
        buttonTextSelected: {
            color: theme.colors.permissionButton.selected.text,
        },
        buttonForSession: {
            backgroundColor: theme.colors.surfaceHigh,
            borderColor: theme.colors.borderStrong,
        },
        buttonTextForSession: {
            color: theme.colors.text,
        },
    });

    const renderPermissionButton = ({
        label,
        loading,
        onPress,
        disabled,
        buttonStyle,
        textStyle,
        numberOfLines = 1,
    }: {
        label: string;
        loading: boolean;
        onPress: () => void;
        disabled: boolean;
        buttonStyle: StyleProp<ViewStyle>;
        textStyle: StyleProp<TextStyle>;
        numberOfLines?: number;
    }) => (
        <PermissionActionButton
            label={label}
            loading={loading && isPending}
            onPress={() => { hapticsLight(); onPress(); }}
            disabled={disabled}
            pulseHalfCycle={theme.motion.duration.workPulse / 2}
            buttonStyle={[
                buttonStyle,
                loading && isPending ? styles.buttonLoading : null,
            ]}
            contentStyle={styles.buttonContent}
            textStyle={textStyle}
            ringStyle={styles.buttonRing}
            ringColor={theme.colors.text}
            numberOfLines={numberOfLines}
        />
    );

    // Render Codex buttons if this is a Codex session
    if (isCodex) {
        return (
            <View style={styles.container}>
                <ScrollView
                    style={styles.optionsScroll}
                    contentContainerStyle={styles.buttonContainer}
                    nestedScrollEnabled
                    showsVerticalScrollIndicator={false}
                >
                    {renderPermissionButton({
                        label: t('common.yes'),
                        loading: loadingButton === 'allow',
                        onPress: handleCodexApprove,
                        disabled: !isPending || loadingButton !== null || loadingForSession,
                        buttonStyle: [
                            styles.button,
                            isPending && styles.buttonAllow,
                            isCodexApproved && styles.buttonSelected,
                            (isCodexAborted || isCodexApprovedForSession) && styles.buttonInactive
                        ],
                        textStyle: [
                            styles.buttonText,
                            isPending && styles.buttonTextAllow,
                            isCodexApproved && styles.buttonTextSelected
                        ],
                    })}

                    {renderPermissionButton({
                        label: t('codex.permissions.yesForSession'),
                        loading: loadingForSession,
                        onPress: handleCodexApproveForSession,
                        disabled: !isPending || loadingButton !== null || loadingForSession,
                        buttonStyle: [
                            styles.button,
                            isPending && styles.buttonForSession,
                            isCodexApprovedForSession && styles.buttonSelected,
                            (isCodexAborted || isCodexApproved) && styles.buttonInactive
                        ],
                        textStyle: [
                            styles.buttonText,
                            isPending && styles.buttonTextForSession,
                            isCodexApprovedForSession && styles.buttonTextSelected
                        ],
                        numberOfLines: 2,
                    })}

                    {renderPermissionButton({
                        label: t('codex.permissions.stopAndExplain'),
                        loading: loadingButton === 'abort',
                        onPress: handleCodexAbort,
                        disabled: !isPending || loadingButton !== null || loadingForSession,
                        buttonStyle: [
                            styles.button,
                            isPending && styles.buttonDeny,
                            isCodexAborted && styles.buttonSelected,
                            (isCodexApproved || isCodexApprovedForSession) && styles.buttonInactive
                        ],
                        textStyle: [
                            styles.buttonText,
                            isPending && styles.buttonTextDeny,
                            isCodexAborted && styles.buttonTextSelected
                        ],
                        numberOfLines: 2,
                    })}
                </ScrollView>
            </View>
        );
    }

    // Render Claude buttons (existing behavior)
    return (
        <View style={styles.container}>
            <ScrollView
                style={styles.optionsScroll}
                contentContainerStyle={styles.buttonContainer}
                nestedScrollEnabled
                showsVerticalScrollIndicator={false}
            >
                {renderPermissionButton({
                    label: t('common.yes'),
                    loading: loadingButton === 'allow',
                    onPress: handleApprove,
                    disabled: !isPending || loadingButton !== null || loadingAllEdits || loadingBypass || loadingForSession,
                    buttonStyle: [
                        styles.button,
                        isPending && styles.buttonAllow,
                        isApprovedViaAllow && styles.buttonSelected,
                        (isDenied || isApprovedViaAllEdits || isApprovedViaBypass || isApprovedForSession) && styles.buttonInactive
                    ],
                    textStyle: [
                        styles.buttonText,
                        isPending && styles.buttonTextAllow,
                        isApprovedViaAllow && styles.buttonTextSelected
                    ],
                })}

                {/* Allow All Edits button - only show for Edit and MultiEdit tools */}
                {(toolName === 'Edit' || toolName === 'MultiEdit' || toolName === 'Write' || toolName === 'NotebookEdit' || toolName === 'exit_plan_mode' || toolName === 'ExitPlanMode') && (
                    renderPermissionButton({
                        label: t('claude.permissions.yesAllowAllEdits'),
                        loading: loadingAllEdits,
                        onPress: handleApproveAllEdits,
                        disabled: !isPending || loadingButton !== null || loadingAllEdits || loadingBypass || loadingForSession,
                        buttonStyle: [
                            styles.button,
                            isPending && styles.buttonAllowAll,
                            isApprovedViaAllEdits && styles.buttonSelected,
                            (isDenied || isApprovedViaAllow || isApprovedViaBypass || isApprovedForSession) && styles.buttonInactive
                        ],
                        textStyle: [
                            styles.buttonText,
                            isPending && styles.buttonTextAllowAll,
                            isApprovedViaAllEdits && styles.buttonTextSelected
                        ],
                        numberOfLines: 2,
                    })
                )}

                {/* Bypass all permissions (yolo mode) - only show for ExitPlanMode */}
                {(toolName === 'exit_plan_mode' || toolName === 'ExitPlanMode') && (
                    renderPermissionButton({
                        label: t('claude.permissions.yesAllowEverything'),
                        loading: loadingBypass,
                        onPress: handleBypassPermissions,
                        disabled: !isPending || loadingButton !== null || loadingAllEdits || loadingBypass || loadingForSession,
                        buttonStyle: [
                            styles.button,
                            isPending && styles.buttonForSession,
                            isApprovedViaBypass && styles.buttonSelected,
                            (isDenied || isApprovedViaAllow || isApprovedViaAllEdits || isApprovedForSession) && styles.buttonInactive
                        ],
                        textStyle: [
                            styles.buttonText,
                            isPending && styles.buttonTextForSession,
                            isApprovedViaBypass && styles.buttonTextSelected
                        ],
                        numberOfLines: 2,
                    })
                )}

                {/* Allow for session button - only show for non-edit, non-exit-plan tools */}
                {toolName && toolName !== 'Edit' && toolName !== 'MultiEdit' && toolName !== 'Write' && toolName !== 'NotebookEdit' && toolName !== 'exit_plan_mode' && toolName !== 'ExitPlanMode' && (
                    renderPermissionButton({
                        label: t('claude.permissions.yesForTool'),
                        loading: loadingForSession,
                        onPress: handleApproveForSession,
                        disabled: !isPending || loadingButton !== null || loadingAllEdits || loadingBypass || loadingForSession,
                        buttonStyle: [
                            styles.button,
                            isPending && styles.buttonForSession,
                            isApprovedForSession && styles.buttonSelected,
                            (isDenied || isApprovedViaAllow || isApprovedViaAllEdits || isApprovedViaBypass) && styles.buttonInactive
                        ],
                        textStyle: [
                            styles.buttonText,
                            isPending && styles.buttonTextForSession,
                            isApprovedForSession && styles.buttonTextSelected
                        ],
                        numberOfLines: 2,
                    })
                )}

                {renderPermissionButton({
                    label: t('claude.permissions.noTellClaude'),
                    loading: loadingButton === 'deny',
                    onPress: handleDeny,
                    disabled: !isPending || loadingButton !== null || loadingAllEdits || loadingBypass || loadingForSession,
                    buttonStyle: [
                        styles.button,
                        isPending && styles.buttonDeny,
                        isDenied && styles.buttonSelected,
                        (isApproved) && styles.buttonInactive
                    ],
                    textStyle: [
                        styles.buttonText,
                        isPending && styles.buttonTextDeny,
                        isDenied && styles.buttonTextSelected
                    ],
                    numberOfLines: 2,
                })}
            </ScrollView>
        </View>
    );
};
