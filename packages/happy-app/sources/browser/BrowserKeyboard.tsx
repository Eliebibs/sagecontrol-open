import * as React from 'react';
import { TextInput, View } from 'react-native';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';
import { BrowserAction } from './BrowserAction';
import type { BrowserPaneClient } from './browserClient';

export function BrowserKeyboard({ client }: { client: BrowserPaneClient }) {
    const { theme } = useUnistyles();
    const [text, setText] = React.useState('');
    const sendText = () => {
        if (!text || !client.connected) return;
        client.sendInput({ kind: 'key', type: 'char', text });
        setText('');
    };
    const press = (key: string) => {
        client.sendInput({ kind: 'key', type: 'keyDown', key });
        client.sendInput({ kind: 'key', type: 'keyUp', key });
    };
    return (
        <View style={styles.dock}>
            <View style={styles.row}>
                <TextInput style={styles.input} value={text} onChangeText={setText}
                    placeholder="Tap a page field, then type here"
                    placeholderTextColor={theme.colors.input.placeholder}
                    accessibilityLabel="Text for selected page field"
                    onSubmitEditing={sendText} returnKeyType="send" autoCapitalize="none" autoCorrect={false} />
                <BrowserAction icon="arrow-up" label="Send text to page" disabled={!text || !client.connected} onPress={sendText} />
                <BrowserAction icon="backspace-outline" label="Delete on page" onPress={() => press('Backspace')} />
                <BrowserAction icon="return-down-back" label="Enter on page" onPress={() => press('Enter')} />
            </View>
        </View>
    );
}

const styles = StyleSheet.create((theme) => ({
    dock: { padding: theme.spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.border, backgroundColor: theme.colors.surfaceHigh },
    row: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs },
    input: { flex: 1, minWidth: 0, height: theme.browser.controlSize, paddingHorizontal: theme.spacing.sm, borderRadius: theme.radius.md,
        color: theme.colors.text, backgroundColor: theme.colors.surface, fontSize: theme.typography.size.callout, fontFamily: theme.typography.family.sans },
}));
