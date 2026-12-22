import * as React from 'react';
import { View, Image } from 'react-native';
import { useUnistyles } from 'react-native-unistyles';
import { Glass } from '@/orbit/Glass';
import { OrbitText } from '@/orbit/Text';
import { OrbitField } from '@/orbit/Field';
import { OrbitButton } from '@/orbit/Button';
import { t } from '@/text';
import { submitAndToast } from './feedbackController';
import type { FeedbackStateBundle } from './feedbackState';

interface FeedbackSheetProps {
    screenshot: string | null;
    state: FeedbackStateBundle;
    onClose?: () => void;
}

export function FeedbackSheet({ screenshot, state, onClose }: FeedbackSheetProps) {
    const [notes, setNotes] = React.useState('');
    const [busy, setBusy] = React.useState(false);

    const handleSubmit = React.useCallback(async () => {
        if (busy) return;
        setBusy(true);
        onClose?.();
        await submitAndToast({
            notes: notes.trim(),
            screenshot,
            state,
            createdAt: Date.now(),
        });
    }, [busy, notes, screenshot, state, onClose]);

    const { theme } = useUnistyles();
    const o = theme.orbit;
    return (
        <View
            style={{ width: 440, maxWidth: '92%' }}
            {...({ dataSet: { feedbackSheet: 'open' } } as any)}
        >
            <Glass radius="sheet">
                <View style={{ padding: o.space[4], gap: o.space[3] }}>
                    <View style={{ gap: o.space[1] }}>
                        <OrbitText variant="head" weight="semibold">{t('feedbackSheet.title')}</OrbitText>
                        <OrbitText variant="label" tone="soft">{t('feedbackSheet.subtitle')}</OrbitText>
                    </View>

                    <View
                        style={{
                            borderRadius: o.radius.control,
                            borderWidth: 1,
                            borderColor: o.colors.hairline,
                            backgroundColor: o.colors.space,
                            overflow: 'hidden',
                            aspectRatio: 16 / 10,
                            alignItems: 'center',
                            justifyContent: 'center',
                        }}
                    >
                        {screenshot ? (
                            <Image
                                source={{ uri: screenshot }}
                                style={{ width: '100%', height: '100%' }}
                                resizeMode="contain"
                                {...({ dataSet: { feedbackPreview: 'ready' } } as any)}
                            />
                        ) : (
                            <OrbitText variant="label" tone="faint">{t('feedbackSheet.noScreenshot')}</OrbitText>
                        )}
                    </View>

                    <OrbitField
                        multiline
                        autoFocus
                        placeholder={t('feedbackSheet.placeholder')}
                        value={notes}
                        onChangeText={setNotes}
                        accessibilityLabel={t('feedbackSheet.notesLabel')}
                    />

                    <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: o.space[2] }}>
                        <OrbitButton variant="quiet" label={t('common.cancel')} onPress={onClose} accessibilityLabel={t('feedbackSheet.cancelLabel')} />
                        <View {...({ dataSet: { feedbackSubmit: 'true' } } as any)}>
                            <OrbitButton
                                variant="primary"
                                label={t('feedbackSheet.send')}
                                loading={busy}
                                onPress={handleSubmit}
                                accessibilityLabel={t('feedbackSheet.submitLabel')}
                            />
                        </View>
                    </View>
                </View>
            </Glass>
        </View>
    );
}
