import * as React from 'react';
import { Platform, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';
import type { BrowserPasteContent } from '@slopus/happy-wire';
import { BrowserAction } from './BrowserAction';
import { checkedClipboard, clipboardFile, clipboardImage } from './clipboard-content';

export function BrowserPasteButton({ disabled, onPaste, onError }: {
    disabled: boolean; onPaste: (content: BrowserPasteContent | Promise<BrowserPasteContent>) => void; onError: (error: string) => void;
}) {
    const { theme } = useUnistyles();
    const fail = (error: unknown) => onError(error instanceof Error ? error.message : 'Could not read the clipboard.');
    const read = async (): Promise<BrowserPasteContent> => {
        try {
            if (Platform.OS === 'web') {
                if (!navigator.clipboard?.read) throw new Error('Select a page field, then use ⌘V or Ctrl+V to paste.');
                const items = await navigator.clipboard.read();
                for (const item of items) {
                    const type = item.types.find((value) => value.startsWith('image/'));
                    if (type) return clipboardFile(await item.getType(type));
                }
                const textItem = items.find((item) => item.types.includes('text/plain'));
                if (textItem) return checkedClipboard({ kind: 'text', text: await (await textItem.getType('text/plain')).text() });
            } else {
                const image = await Clipboard.getImageAsync({ format: 'png' });
                if (image) return clipboardImage(image.data);
                const text = await Clipboard.getStringAsync();
                if (text) return checkedClipboard({ kind: 'text', text });
            }
            throw new Error('The clipboard has no supported text or image.');
        } catch (error) {
            if (Platform.OS === 'web' && error instanceof Error && error.name === 'NotAllowedError') {
                throw new Error(navigator.maxTouchPoints > 0 ? 'Clipboard access was blocked. Allow clipboard access for this site, or use Paste in the SageControl phone app.' : 'Select a page field, then use ⌘V or Ctrl+V. Your browser blocked clipboard access.');
            }
            throw error;
        }
    };
    if (Platform.OS === 'ios' && Clipboard.isPasteButtonAvailable) {
        return <View pointerEvents={disabled ? 'none' : 'auto'} accessibilityState={{ disabled }}>
            <Clipboard.ClipboardPasteButton style={styles.native} displayMode="iconOnly" cornerStyle="small"
                accessibilityLabel="Paste into page" backgroundColor={theme.colors.surface} foregroundColor={disabled ? theme.colors.textFaint : theme.colors.textSecondary}
                acceptedContentTypes={['plain-text', 'image']} imageOptions={{ format: 'png' }}
                onPress={(event) => {
                    if (disabled) return;
                    try { onPaste(event.type === 'image' ? clipboardImage(event.data) : checkedClipboard({ kind: 'text', text: event.text })); }
                    catch (error) { fail(error); }
                }} />
        </View>;
    }
    return <BrowserAction icon="clipboard-outline" label="Paste into page" disabled={disabled} onPress={() => onPaste(read())} />;
}

const styles = StyleSheet.create((theme) => ({
    native: { width: theme.browser.controlSize, height: theme.browser.controlSize },
}));
