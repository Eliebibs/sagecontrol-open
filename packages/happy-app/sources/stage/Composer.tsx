import * as React from 'react';
import { View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useUnistyles } from 'react-native-unistyles';

import { Glass, OrbitIcon, OrbitIconButton, OrbitKbd, OrbitPressable, OrbitText } from '@/orbit';
import { t } from '@/text';
import type { getResumeCommandBlock } from '@/utils/sessionUtils';

export function AgentOffCard({ resumeCommandBlock }: {
    resumeCommandBlock: NonNullable<ReturnType<typeof getResumeCommandBlock>> | null;
}) {
    const { theme } = useUnistyles();
    const s = theme.orbit.space;
    const [copied, setCopied] = React.useState(false);
    return (
        <Glass radius="float" style={{ padding: s[4], gap: s[3] }} >
            <View style={{ gap: s[1] }}>
                <OrbitText variant="label" tone="soft">{t('session.inactiveArchived')}</OrbitText>
                {resumeCommandBlock ? <OrbitText variant="label" tone="faint">{t('session.resumeFromTerminal')}</OrbitText> : null}
            </View>
            {resumeCommandBlock ? (
                <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: s[2], backgroundColor: theme.orbit.colors.raised, borderRadius: theme.orbit.radius.control, padding: s[3] }}>
                    <View style={{ flex: 1 }}>
                        {resumeCommandBlock.lines.map((line, index) => (
                            <OrbitText key={`${line}-${index}`} variant="mono" selectable>{line}</OrbitText>
                        ))}
                    </View>
                    <OrbitIconButton
                        icon={copied ? 'check' : 'copy'}
                        size="sm"
                        accessibilityLabel={t('common.copy')}
                        onPress={async () => {
                            await Clipboard.setStringAsync(resumeCommandBlock.copyText);
                            setCopied(true);
                            setTimeout(() => setCopied(false), 2000);
                        }}
                    />
                </View>
            ) : null}
        </Glass>
    );
}

export function StashLine({ preview, onRestore }: { preview: string; onRestore: () => void }) {
    const { theme } = useUnistyles();
    return (
        <OrbitPressable
            onPress={onRestore}
            accessibilityLabel={t('session.stash.restore')}
            style={{ flexDirection: 'row', alignItems: 'center', gap: theme.orbit.space[2], paddingHorizontal: theme.orbit.space[3], minHeight: 24 }}
        >
            <OrbitIcon name="pin" size={theme.orbit.size.iconSmall} tone="soft" />
            <View style={{ flexShrink: 1 }}>
                <OrbitText variant="label" tone="soft" numberOfLines={1}>{preview}</OrbitText>
            </View>
            <OrbitKbd>⌃S</OrbitKbd>
        </OrbitPressable>
    );
}
