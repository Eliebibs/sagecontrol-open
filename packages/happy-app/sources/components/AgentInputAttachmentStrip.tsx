import * as React from 'react';
import { Platform, ScrollView, View } from 'react-native';
import Animated, {
    Easing,
    runOnJS,
    useAnimatedStyle,
    useReducedMotion,
    useSharedValue,
    withTiming,
} from 'react-native-reanimated';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';
import { OrbitIconButton, OrbitText } from '@/orbit';
import { FileIcon } from '@/components/FileIcon';
import type { AttachmentPreview, RejectedAttachment } from '@/sync/attachmentTypes';
import { MAX_ATTACHMENT_MB, MAX_ATTACHMENTS_PER_MESSAGE } from '@/sync/attachmentLimits';
import { thumbhashToDataUri } from '@/utils/thumbhash';
import { formatBytes } from '@/utils/formatBytes';
import { t } from '@/text';

const THUMB_SIZE = 56;
const FILE_CHIP_WIDTH = 168;
const isWeb = Platform.OS === 'web';

function CornerClose({ onPress, label, visible }: { onPress: () => void; label: string; visible: boolean }) {
    return (
        <View style={[styles.removeButton, isWeb && !visible ? styles.removeHidden : null]}>
            <OrbitIconButton icon="close" size="sm" haptic={false} accessibilityLabel={label} onPress={onPress} />
        </View>
    );
}

function useHover() {
    const [hovered, setHovered] = React.useState(false);
    const props = isWeb
        ? ({ onPointerEnter: () => setHovered(true), onPointerLeave: () => setHovered(false) } as object)
        : null;
    return { hovered, props };
}

interface AgentInputAttachmentStripProps {
    images: AttachmentPreview[];
    onRemove: (id: string) => void;
    rejected?: RejectedAttachment[];
    onDismissRejected?: (id: string) => void;
}

export function AgentInputAttachmentStrip({
    images,
    onRemove,
    rejected,
    onDismissRejected,
}: AgentInputAttachmentStripProps) {
    const { theme } = useUnistyles();
    const rejections = rejected ?? [];

    if (images.length === 0 && rejections.length === 0) return null;

    return (
        <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.strip}
            contentContainerStyle={styles.stripContent}
            keyboardShouldPersistTaps="always"
        >
            {images.map((attachment) => (
                <AttachmentChip
                    key={attachment.id}
                    attachment={attachment}
                    onRemove={onRemove}
                    theme={theme}
                />
            ))}
            {rejections.map((rejection) => (
                <RejectedChip
                    key={rejection.id}
                    rejection={rejection}
                    onDismiss={onDismissRejected}
                    theme={theme}
                />
            ))}
        </ScrollView>
    );
}

function useChipMotion(width: number) {
    const { theme } = useUnistyles();
    const reduced = useReducedMotion();
    const { duration, bezier } = theme.orbit.motion;
    const progress = useSharedValue(reduced ? 1 : 0);
    const leaving = useSharedValue(0);

    React.useEffect(() => {
        if (reduced) {
            progress.value = 1;
            return;
        }
        progress.value = withTiming(1, {
            duration: duration.move,
            easing: Easing.bezier(bezier.enter[0], bezier.enter[1], bezier.enter[2], bezier.enter[3]),
        });
    }, []);

    const leave = React.useCallback((done: () => void) => {
        if (reduced) {
            done();
            return;
        }
        leaving.value = withTiming(1, {
            duration: duration.tap,
            easing: Easing.bezier(bezier.exit[0], bezier.exit[1], bezier.exit[2], bezier.exit[3]),
        }, (finished) => {
            if (finished) runOnJS(done)();
        });
    }, [reduced, duration.tap, bezier.exit, leaving]);

    const animated = useAnimatedStyle(() => {
        const open = 1 - leaving.value;
        return {
            opacity: progress.value * open,
            width: width * open,
            transform: [{ scale: (0.92 + 0.08 * progress.value) - 0.06 * leaving.value }],
        };
    });

    return { animated, leave };
}

function AttachmentChip({
    attachment,
    onRemove,
    theme,
}: {
    attachment: AttachmentPreview;
    onRemove: (id: string) => void;
    theme: any;
}) {
    const isImage = attachment.kind === 'image';
    const { animated, leave } = useChipMotion(isImage ? THUMB_SIZE : FILE_CHIP_WIDTH);
    const remove = React.useCallback(() => {
        leave(() => onRemove(attachment.id));
    }, [leave, onRemove, attachment.id]);

    const { hovered, props: hoverProps } = useHover();

    return (
        <Animated.View style={[styles.chipOuter, animated]} {...hoverProps}>
            {isImage
                ? <ImageChipBody attachment={attachment} theme={theme} />
                : <FileChipBody attachment={attachment} theme={theme} />}
            <CornerClose
                onPress={remove}
                visible={hovered}
                label={t('imageUpload.removeAttachment', { name: attachment.name })}
            />
        </Animated.View>
    );
}

function ImageChipBody({ attachment, theme }: { attachment: AttachmentPreview; theme: any }) {
    const placeholder = React.useMemo(() => {
        if (!attachment.thumbhash) return undefined;
        const uri = thumbhashToDataUri(attachment.thumbhash);
        return uri ? { uri } : undefined;
    }, [attachment.thumbhash]);

    return (
        <View style={[styles.thumbContainer, { borderColor: theme.orbit.colors.hairline }]}>
            <Image
                source={{ uri: attachment.uri }}
                placeholder={placeholder}
                style={[{ width: THUMB_SIZE, height: THUMB_SIZE }, styles.thumb]}
                contentFit="cover"
                transition={150}
            />
        </View>
    );
}

function FileChipBody({ attachment, theme }: { attachment: AttachmentPreview; theme: any }) {
    const size = formatBytes(attachment.size);
    return (
        <View style={[
            styles.fileChip,
            { borderColor: theme.orbit.colors.hairline, backgroundColor: theme.orbit.colors.raised },
        ]}>
            <FileIcon fileName={attachment.name} size={theme.orbit.size.icon} />
            <View style={styles.fileChipText}>
                <OrbitText variant="label" weight="semibold" numberOfLines={1}>{attachment.name}</OrbitText>
                {size && <OrbitText variant="micro" tone="soft" numberOfLines={1}>{size}</OrbitText>}
            </View>
        </View>
    );
}

function RejectedChip({
    rejection,
    onDismiss,
    theme,
}: {
    rejection: RejectedAttachment;
    onDismiss?: (id: string) => void;
    theme: any;
}) {
    const { animated, leave } = useChipMotion(FILE_CHIP_WIDTH);
    const dismiss = React.useCallback(() => {
        if (!onDismiss) return;
        leave(() => onDismiss(rejection.id));
    }, [leave, onDismiss, rejection.id]);

    const { hovered, props: hoverProps } = useHover();
    const reason = rejection.reason === 'too-large'
        ? t('imageUpload.ruleMaxSize', { maxMb: MAX_ATTACHMENT_MB })
        : rejection.reason === 'limit-reached'
            ? t('imageUpload.ruleMaxCount', { max: MAX_ATTACHMENTS_PER_MESSAGE })
            : t('imageUpload.rejectedUnreadable');

    return (
        <Animated.View style={[styles.chipOuter, animated]} {...hoverProps}>
            <View style={[styles.fileChip, styles.rejectedChip, { borderColor: theme.orbit.colors.needsYou }]}>
                <Ionicons name="alert-circle-outline" size={theme.orbit.size.icon} color={theme.orbit.colors.needsYou} />
                <View style={styles.fileChipText}>
                    <OrbitText variant="label" weight="semibold" tone="soft" numberOfLines={1}>{rejection.name}</OrbitText>
                    <OrbitText variant="micro" tone="needsYou" numberOfLines={1}>{reason}</OrbitText>
                </View>
            </View>
            {onDismiss && (
                <CornerClose
                    onPress={dismiss}
                    visible={hovered}
                    label={t('imageUpload.dismissRejected', { name: rejection.name })}
                />
            )}
        </Animated.View>
    );
}

const styles = StyleSheet.create((theme) => ({
    strip: {
        marginBottom: theme.orbit.space[2],
        marginHorizontal: theme.orbit.space[2],
    },
    stripContent: {
        flexDirection: 'row',
        gap: theme.orbit.space[2],
        paddingHorizontal: theme.orbit.space[2],
        paddingTop: theme.orbit.space[2],
    },
    chipOuter: {
        height: THUMB_SIZE,
        position: 'relative',
    },
    thumbContainer: {
        width: THUMB_SIZE,
        height: THUMB_SIZE,
        borderRadius: theme.orbit.radius.control,
        borderWidth: 1,
        position: 'relative',
    },
    thumb: {
        borderRadius: theme.orbit.radius.control,
    },
    fileChip: {
        width: FILE_CHIP_WIDTH,
        height: THUMB_SIZE,
        borderRadius: theme.orbit.radius.control,
        borderWidth: 1,
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.orbit.space[2],
        paddingHorizontal: theme.orbit.space[3],
        overflow: 'hidden',
    },
    rejectedChip: {
        backgroundColor: 'transparent',
        borderStyle: 'dashed',
    },
    fileChipText: {
        flex: 1,
        gap: 2,
    },
    removeButton: {
        position: 'absolute',
        top: -theme.orbit.space[2],
        right: -theme.orbit.space[2],
        borderRadius: theme.orbit.radius.control,
        borderWidth: 1,
        borderColor: theme.orbit.colors.hairline,
        backgroundColor: theme.orbit.colors.raisedHigh,
        zIndex: 10,
    },
    removeHidden: {
        opacity: 0,
    },
}));
