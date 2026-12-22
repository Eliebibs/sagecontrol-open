import * as React from 'react';
import { Text } from 'react-native';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';

import { decidePermission } from '@/sync/decide';
import { t } from '@/text';
import { PressableSurface } from './PressableSurface';
import { hapticsSuccess, hapticsWarning } from './haptics';

export interface PendingPermission {
    requestId: string;
    tool: string;
    toolInput?: unknown;
}

export interface PermissionTarget {
    sessionId: string;
    request: PendingPermission;
}

export function usePermissionDecision({ sessionId, request }: PermissionTarget) {
    const [loading, setLoading] = React.useState<'allow' | 'deny' | null>(null);
    const allow = React.useCallback(async () => {
        if (loading) return;
        setLoading('allow');
        hapticsSuccess();
        try {
            await decidePermission({ sessionId, requestId: request.requestId, decision: 'allow', tool: request.tool });
        } catch (error) {
            console.error('Failed to approve permission:', error);
        } finally {
            setLoading(null);
        }
    }, [sessionId, request, loading]);

    const deny = React.useCallback(async () => {
        if (loading) return;
        setLoading('deny');
        hapticsWarning();
        try {
            await decidePermission({ sessionId, requestId: request.requestId, decision: 'deny', tool: request.tool });
        } catch (error) {
            console.error('Failed to deny permission:', error);
        } finally {
            setLoading(null);
        }
    }, [sessionId, request, loading]);

    return { allow, deny, loading };
}

export function PermissionActions(target: PermissionTarget) {
    const { theme } = useUnistyles();
    const { allow, deny, loading } = usePermissionDecision(target);
    return (
        <>
            <PressableSurface
                onPress={allow}
                disabled={loading !== null}
                restColor={theme.colors.permissionButton.allow.background}
                hoverColor={theme.colors.permissionButton.allow.background}
                pressColor={theme.colors.permissionButton.allow.background}
                style={[styles.button, loading === 'allow' && styles.buttonLoading]}
                accessibilityRole="button"
                accessibilityLabel={t('inbox.allow')}
            >
                <Text style={styles.allowText}>{t('inbox.allow')}</Text>
            </PressableSurface>
            <PressableSurface
                onPress={deny}
                disabled={loading !== null}
                restColor={theme.colors.permissionButton.deny.background}
                hoverColor={theme.colors.permissionButton.deny.background}
                pressColor={theme.colors.permissionButton.deny.background}
                style={[styles.button, loading === 'deny' && styles.buttonLoading]}
                accessibilityRole="button"
                accessibilityLabel={t('inbox.deny')}
            >
                <Text style={styles.denyText}>{t('inbox.deny')}</Text>
            </PressableSurface>
        </>
    );
}

const styles = StyleSheet.create((theme) => ({
    button: {
        minWidth: theme.control.iconButton.touch * 2,
        height: theme.control.iconButton.lg,
        borderRadius: theme.radius.lg,
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: theme.spacing.lg,
        overflow: 'hidden',
    },
    buttonLoading: {
        opacity: 0.6,
    },
    allowText: {
        fontSize: theme.typography.size.small,
        fontFamily: theme.typography.family.sansSemibold,
        color: theme.colors.permissionButton.allow.text,
    },
    denyText: {
        fontSize: theme.typography.size.small,
        fontFamily: theme.typography.family.sansSemibold,
        color: theme.colors.permissionButton.deny.text,
    },
}));
