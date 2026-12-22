import * as React from 'react';
import { View, Text, ScrollView } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';
import { AgentInput } from '@/components/AgentInput';
import { useImagePicker } from '@/hooks/useImagePicker';

export default function DevAttachmentsScreen() {
    const split = typeof window !== 'undefined' && window.location.search.includes('split=1');
    if (split) {
        return (
            <View style={styles.splitRow}>
                <View style={styles.splitHalf}><ComposerHarness label="left" /></View>
                <View style={styles.splitHalf}><ComposerHarness label="right" /></View>
            </View>
        );
    }
    return <ComposerHarness label="solo" />;
}

function ComposerHarness({ label }: { label: string }) {
    const {
        selectedImages,
        rejected,
        attachImages,
        removeImage,
        clearImages,
        addImages,
        rejectAttachments,
        dismissRejected,
    } = useImagePicker();
    const [sent, setSent] = React.useState<string[]>([]);

    const handleSend = React.useCallback(() => {
        setSent(prev => [
            ...prev,
            `${selectedImages.length} attachment(s): ${selectedImages.map(a => `${a.kind}:${a.name}`).join(', ') || 'none'}`,
        ]);
        clearImages();
    }, [selectedImages, clearImages]);

    return (
        <View style={styles.container}>
            <ScrollView style={styles.log} contentContainerStyle={styles.logContent}>
                <Text testID="attachment-count" style={styles.line}>
                    {`[${label}] attached=${selectedImages.length} rejected=${rejected.length}`}
                </Text>
                {selectedImages.map(a => (
                    <Text key={a.id} testID="attachment-row" style={styles.line}>
                        {`${a.kind} | ${a.name} | ${a.mimeType} | ${a.size}b | ${a.width}x${a.height}`}
                    </Text>
                ))}
                {rejected.map(r => (
                    <Text key={r.id} testID="rejected-row" style={styles.line}>
                        {`rejected | ${r.name} | ${r.reason}`}
                    </Text>
                ))}
                {sent.map((s, i) => (
                    <Text key={i} testID="sent-row" style={styles.line}>{`sent: ${s}`}</Text>
                ))}
            </ScrollView>
            <AgentInput
                placeholder="Drop a file here"
                initialValue=""
                onSend={handleSend}
                showStatusDetails={false}
                autocompletePrefixes={[]}
                autocompleteSuggestions={async () => []}
                selectedImages={selectedImages}
                onPickImages={attachImages}
                onRemoveImage={removeImage}
                onAddImages={addImages}
                rejectedAttachments={rejected}
                onRejectAttachments={rejectAttachments}
                onDismissRejected={dismissRejected}
            />
        </View>
    );
}

const styles = StyleSheet.create((theme) => ({
    container: {
        flex: 1,
        backgroundColor: theme.colors.surfaceBase,
        justifyContent: 'flex-end',
    },
    log: {
        flex: 1,
    },
    logContent: {
        padding: theme.spacing.lg,
        gap: theme.spacing.xs,
    },
    line: {
        color: theme.colors.text,
        fontSize: theme.typography.size.footnote,
        fontFamily: theme.typography.family.mono,
    },
    splitRow: {
        flex: 1,
        flexDirection: 'row',
    },
    splitHalf: {
        flex: 1,
        borderRightWidth: 1,
        borderColor: theme.colors.divider,
    },
}));
