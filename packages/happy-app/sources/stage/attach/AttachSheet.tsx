import * as React from 'react';
import { Platform, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useUnistyles } from 'react-native-unistyles';
import { Glass, OrbitPopover, OrbitPressable, OrbitSheet, OrbitText, haptic, useToneColor } from '@/orbit';
import { MAX_ATTACHMENT_MB, MAX_ATTACHMENTS_PER_MESSAGE } from '@/sync/attachmentLimits';
import { t } from '@/text';
import type { TileAvailability, TileId } from './attachRules';
import { attachSheetStore, type AttachSheetRequest } from './attachSheetStore';

const NATIVE_PICKER_DELAY_MS = 320;

const TILES: { id: TileId; icon: React.ComponentProps<typeof Ionicons>['name']; label: () => string }[] = [
    { id: 'photos', icon: 'images-outline', label: () => t('imageUpload.tilePhotos') },
    { id: 'camera', icon: 'camera-outline', label: () => t('imageUpload.tileCamera') },
    { id: 'files', icon: 'document-attach-outline', label: () => t('imageUpload.tileFiles') },
];

function reasonText(availability: TileAvailability): string | null {
    if (availability.enabled) return null;
    return availability.reason === 'images-only'
        ? t('imageUpload.filesImagesOnly')
        : t('imageUpload.ruleMaxCount', { max: MAX_ATTACHMENTS_PER_MESSAGE });
}

function Tile({ icon, label, availability, onPress }: {
    icon: React.ComponentProps<typeof Ionicons>['name'];
    label: string;
    availability: TileAvailability;
    onPress: () => void;
}) {
    const { theme } = useUnistyles();
    const tone = useToneColor();
    const enabled = availability.enabled;
    return (
        <OrbitPressable
            onPress={enabled ? onPress : () => haptic('refuse')}
            haptic={enabled ? 'selection' : false}
            accessibilityLabel={label}
            style={{ flex: 1, opacity: enabled ? 1 : 0.4 }}
        >
            <Glass radius="card" style={{ alignItems: 'center', justifyContent: 'center', gap: theme.orbit.space[2], paddingVertical: theme.orbit.space[4] }}>
                <Ionicons name={icon} size={24} color={tone(enabled ? 'ink' : 'faint')} />
                <OrbitText variant="label" weight="semibold" tone={enabled ? 'ink' : 'faint'}>{label}</OrbitText>
            </Glass>
        </OrbitPressable>
    );
}

export function AttachSheetBody({ request, onChoose }: {
    request: AttachSheetRequest;
    onChoose: (tile: TileId) => void;
}) {
    const { theme } = useUnistyles();
    const { availability, remaining } = request;
    const full = remaining <= 0;
    const unavailable = TILES.map((tile) => availability[tile.id]).find((a) => !a.enabled);
    const notice = unavailable ? reasonText(unavailable) : null;
    const hint = `${t('imageUpload.ruleMaxCount', { max: MAX_ATTACHMENTS_PER_MESSAGE })} · ${t('imageUpload.ruleMaxSize', { maxMb: MAX_ATTACHMENT_MB })}`;
    const tiles = Platform.OS === 'web' ? TILES.filter((tile) => tile.id !== 'camera') : TILES;

    return (
        <View style={{ gap: theme.orbit.space[3], ...(Platform.OS === 'web' ? { minWidth: 280, padding: theme.orbit.space[2] } : null) }}>
            <View style={{ flexDirection: 'row', gap: theme.orbit.space[2] }}>
                {tiles.map((tile) => (
                    <Tile
                        key={tile.id}
                        icon={tile.icon}
                        label={tile.label()}
                        availability={availability[tile.id]}
                        onPress={() => onChoose(tile.id)}
                    />
                ))}
            </View>
            <OrbitText variant="micro" tone={notice ? 'needsYou' : 'faint'}>
                {full ? t('imageUpload.ruleMaxCount', { max: MAX_ATTACHMENTS_PER_MESSAGE }) : (notice ?? hint)}
            </OrbitText>
        </View>
    );
}

export function AttachSheetHost({ anchor }: { anchor: React.RefObject<View | null> }) {
    const request = React.useSyncExternalStore(attachSheetStore.subscribe, attachSheetStore.get, attachSheetStore.get);
    const { width } = useWindowDimensions();
    const mine = request && request.anchor === anchor ? request : null;
    const last = React.useRef<AttachSheetRequest | null>(null);
    if (mine) last.current = mine;

    const close = React.useCallback(() => attachSheetStore.close(), []);
    const choose = React.useCallback((tile: TileId) => {
        const run = mine?.onChoose;
        attachSheetStore.close();
        if (!run) return;
        if (Platform.OS === 'web') run(tile);
        else setTimeout(() => run(tile), NATIVE_PICKER_DELAY_MS);
    }, [mine]);

    const shown = last.current;
    const desktop = Platform.OS === 'web' && width >= 800;
    const body = shown ? <AttachSheetBody request={shown} onChoose={choose} /> : null;

    if (desktop) {
        return (
            <OrbitPopover anchor={anchor} visible={!!mine} onClose={close} placement="top-start">
                {body}
            </OrbitPopover>
        );
    }
    return (
        <OrbitSheet visible={!!mine} onClose={close} title={t('imageUpload.sheetTitle')}>
            {body}
        </OrbitSheet>
    );
}
