import * as Clipboard from 'expo-clipboard';
import * as React from 'react';
import { ScrollView, TextInput, View, useWindowDimensions } from 'react-native';
import { useUnistyles } from 'react-native-unistyles';
import { PressableSurface } from '@/components/PressableSurface';
import { Text } from '@/components/StyledText';
import { openExternalUrl } from '@/utils/openExternalUrl';
import { styles } from './login-styles';
import { useSubscriptionLogin } from './use-subscription-login';

const DIALOG_WIDTH = 600;

function Action({ label, onPress, disabled = false }: {
    label: string; onPress: () => void; disabled?: boolean;
}) {
    return <PressableSurface accessibilityRole="button" accessibilityLabel={label}
        accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={styles.button}>
        <Text style={styles.text}>{label}</Text>
    </PressableSurface>;
}

export function ClaudeSubscriptionLoginDialog({ sessionId, blockedSecret = false, onClose, onDismiss }: {
    sessionId: string;
    blockedSecret?: boolean;
    onClose: () => void;
    onDismiss?: () => void;
}) {
    const { theme } = useUnistyles();
    const { width, height } = useWindowDimensions();
    const { state, restart, complete, cancel } = useSubscriptionLogin(sessionId);
    const [callback, setCallback] = React.useState('');
    const [linkNotice, setLinkNotice] = React.useState<string | null>(null);
    const input = React.useRef<TextInput>(null);
    React.useEffect(() => () => onDismiss?.(), [onDismiss]);
    React.useEffect(() => {
        if (state.phase !== 'pending') {
            setCallback('');
            input.current?.clear();
        }
    }, [state.phase]);

    const clearCallback = () => { input.current?.clear(); setCallback(''); };
    const close = () => { clearCallback(); cancel(); onClose(); };
    const submit = () => {
        const code = callback;
        clearCallback();
        complete(code);
    };
    const openLogin = async () => {
        if (!state.url) return;
        try { await openExternalUrl(state.url); setLinkNotice(null); }
        catch { setLinkNotice('Could not open the browser. Copy the full link below instead.'); }
    };
    const copyLink = async () => {
        if (!state.url) return;
        try { await Clipboard.setStringAsync(state.url); setLinkNotice('Login link copied.'); }
        catch { setLinkNotice('Could not copy the link. Select the full link below to copy it.'); }
    };

    return <View style={[styles.dialog, {
        width: Math.min(DIALOG_WIDTH, width - theme.spacing.xxl),
        maxHeight: height - theme.spacing.xxxl,
    }]} accessibilityViewIsModal testID="claude-subscription-login">
        <View style={styles.header}>
            <Text accessibilityRole="header" style={styles.title}>Connect Claude subscription</Text>
            <Action label="Close sign-in" onPress={close} />
        </View>
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
            <Text style={styles.text}>Use your Claude subscription account. No API keys or pay-per-token fallback.</Text>
            {blockedSecret && <Text accessibilityRole="alert" style={styles.notice}>
                That sign-in code was removed from the composer before saving or sending it. Start a new login below, then paste the new code only in this sign-in form.
            </Text>}
            {state.phase === 'starting' && <Text accessibilityLiveRegion="polite" style={styles.muted}>Preparing a secure Claude login…</Text>}
            {state.url && <>
                <Text style={styles.text}>1. Open Claude and choose the subscription account to connect.</Text>
                <View style={styles.row}>
                    <Action label="Open Claude login" onPress={() => void openLogin()} />
                    <Action label="Copy full login link" onPress={() => void copyLink()} />
                </View>
                <Text selectable style={styles.url} accessibilityLabel="Full Claude login link">{state.url}</Text>
                {linkNotice && <Text accessibilityLiveRegion="polite" style={styles.muted}>{linkNotice}</Text>}
                <Text style={styles.text}>2. If Claude gives you a code, paste it here. Browser completion is also checked automatically.</Text>
                <TextInput ref={input} accessibilityLabel="Claude authorization code" testID="claude-authorization-code"
                    placeholder="Paste code or callback URL" placeholderTextColor={theme.colors.textSecondary}
                    value={callback} onChangeText={setCallback} secureTextEntry autoCapitalize="none" autoCorrect={false}
                    autoComplete="off" textContentType="none" importantForAutofill="no" spellCheck={false}
                    editable={state.phase === 'pending'} onSubmitEditing={submit} style={styles.input} />
                <Text style={styles.muted}>This code is sent securely to your host, outside the conversation. Sage Control manages the subscription tokens there.</Text>
                <Action label={state.phase === 'completing' ? 'Completing sign-in…' : 'Complete sign-in'}
                    disabled={state.phase !== 'pending' || !callback.trim()} onPress={submit} />
            </>}
            {state.phase === 'error' && <>
                <Text accessibilityRole="alert" style={styles.error}>{state.error}</Text>
                <Action label="Start a new login" onPress={() => { clearCallback(); setLinkNotice(null); restart(); }} />
            </>}
            {state.phase === 'success' && <>
                <Text accessibilityLiveRegion="polite" style={styles.heading}>Claude subscription connected</Text>
                <Text style={styles.text}>{state.routingStatus === 'extra_usage_enabled'
                    ? 'Account connected but excluded from routing. Turn off Extra usage in Claude billing settings, then try again.'
                    : state.routingStatus === 'usage_unverified'
                        ? 'Account connected. Waiting to verify subscription usage; paid fallback remains blocked.'
                        : 'Your next message can use eligible subscription accounts. Send your request again if it previously failed.'}</Text>
                <Text style={styles.muted}>Accounts are available only while subscription usage is verified and Extra usage is off.</Text>
                <View style={styles.row}>
                    <Action label="Back to chat" onPress={close} />
                    <Action label="Connect another subscription" onPress={() => { clearCallback(); setLinkNotice(null); restart(); }} />
                </View>
            </>}
        </ScrollView>
    </View>;
}
