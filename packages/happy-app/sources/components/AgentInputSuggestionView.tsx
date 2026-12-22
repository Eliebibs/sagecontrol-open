import * as React from 'react';
import { View } from 'react-native';
import { useUnistyles } from 'react-native-unistyles';
import { OrbitIcon, OrbitText } from '@/orbit';
import { t } from '@/text';

function Row({ children }: { children: React.ReactNode }) {
    const { theme } = useUnistyles();
    return (
        <View style={{ height: 40, flexDirection: 'row', alignItems: 'center', gap: theme.orbit.space[2], paddingHorizontal: theme.orbit.space[3] }}>
            {children}
        </View>
    );
}

interface CommandSuggestionProps {
    command: string;
    description?: string;
}

export const CommandSuggestion = React.memo(({ command, description }: CommandSuggestionProps) => (
    <Row>
        <OrbitText variant="mono" weight="semibold">{`/${command}`}</OrbitText>
        {description ? (
            <View style={{ flex: 1, minWidth: 0 }}>
                <OrbitText variant="label" tone="soft" numberOfLines={1}>{description}</OrbitText>
            </View>
        ) : null}
    </Row>
));

interface FileMentionProps {
    fileName: string;
    filePath: string;
    fileType?: 'file' | 'folder';
}

export const FileMentionSuggestion = React.memo(({ fileName, filePath, fileType = 'file' }: FileMentionProps) => (
    <Row>
        <OrbitIcon name={fileType === 'folder' ? 'files' : 'doc'} size={16} tone="faint" />
        <View style={{ flex: 1, minWidth: 0 }}>
            <OrbitText variant="mono" tone="soft" numberOfLines={1}>{`${filePath}${fileName}`}</OrbitText>
        </View>
        <OrbitText variant="micro" tone="faint" uppercase>
            {fileType === 'folder' ? t('agentInput.suggestion.folderLabel') : t('agentInput.suggestion.fileLabel')}
        </OrbitText>
    </Row>
));
