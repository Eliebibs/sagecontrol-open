import * as React from 'react';
import { Platform, ScrollView, View } from 'react-native';
import { useUnistyles } from 'react-native-unistyles';

import { OrbitIcon, OrbitPopover, OrbitPressable, OrbitSegmented, OrbitSheet, OrbitText } from '@/orbit';
import type { EffortLevel, ModelMode, PermissionMode } from '@/components/modelModeOptions';
import { t } from '@/text';

import { MenuItem, MenuSection } from './Menu';
import { modeChipLabel, modelShortLabel, showContextRing, PERMISSION_SHORT_KEYS } from './modeChipLabel';

const PERMISSION_DOT_TOKEN: Record<string, string> = {
    default: 'default',
    plan: 'plan',
    acceptEdits: 'acceptEdits',
    bypassPermissions: 'bypass',
    'read-only': 'readOnly',
    'safe-yolo': 'safeYolo',
    yolo: 'yolo',
};

export interface ModeChipProps {
    modelMode?: ModelMode | null;
    availableModels?: ModelMode[];
    onModelChange?: (m: ModelMode) => void;

    permissionMode?: PermissionMode | null;
    availableModes?: PermissionMode[];
    onPermissionChange?: (m: PermissionMode) => void;
    permissionName?: (mode: PermissionMode) => string;
    permissionTitle?: string;

    effortLevel?: EffortLevel | null;
    availableEfforts?: EffortLevel[];
    onEffortChange?: (l: EffortLevel) => void;

    provider?: { label: string; options: { key: string; name: string }[]; onChange?: (key: string) => void } | null;

    contextSize?: number;
    contextWindow?: number;
    compact?: boolean;
}

function useShortNames(): Record<string, string> {
    return React.useMemo(() => {
        const names: Record<string, string> = {};
        for (const [key, id] of Object.entries(PERMISSION_SHORT_KEYS)) {
            names[key] = t(`stage.mode.${id}` as never);
        }
        return names;
    }, []);
}

export function ModeChip(props: ModeChipProps) {
    const { theme } = useUnistyles();
    const s = theme.orbit.space;
    const c = theme.orbit.colors;
    const anchor = React.useRef<View>(null);
    const [open, setOpen] = React.useState(false);
    const shortNames = useShortNames();
    const phone = Platform.OS !== 'web';
    const close = () => setOpen(false);

    const permName = props.permissionMode
        ? (props.permissionName ? props.permissionName(props.permissionMode) : props.permissionMode.name)
        : null;
    const label = modeChipLabel({
        modelName: props.modelMode?.name,
        permissionKey: props.permissionMode?.key,
        permissionName: permName,
        shortNames,
        defaultModelLabel: t('stage.mode.defaultModel'),
    });
    const modelOnly = modelShortLabel(props.modelMode?.name, t('stage.mode.defaultModel'));
    const visibleLabel = props.compact ? modelOnly : label;
    const permColors = theme.colors.permission as Record<string, string>;
    const dotColor = props.compact && props.permissionMode
        ? permColors[PERMISSION_DOT_TOKEN[props.permissionMode.key] ?? 'default']
        : null;
    const ring = showContextRing(props.contextSize, props.contextWindow);

    const models = props.availableModels ?? [];
    const modes = props.availableModes ?? [];
    const efforts = props.availableEfforts ?? [];
    const canModel = models.length > 0 && !!props.onModelChange;
    const canMode = modes.length > 0 && !!props.onPermissionChange;
    const canEffort = efforts.length > 0 && !!props.onEffortChange;
    const canProvider = !!props.provider && props.provider.options.length > 1 && !!props.provider.onChange;
    if (!label && !canModel && !canMode) return null;

    const body = (
        <ScrollView style={{ maxHeight: 460 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <View style={{ minWidth: phone ? undefined : 260, gap: s[1] }}>
                {canModel ? (
                    <MenuSection title={t('agentInput.model.title')}>
                        {models.map((m) => (
                            <MenuItem
                                key={m.key}
                                label={m.name}
                                hint={m.description ?? undefined}
                                selected={props.modelMode?.key === m.key}
                                onPress={() => { close(); props.onModelChange?.(m); }}
                            />
                        ))}
                    </MenuSection>
                ) : null}
                {canMode ? (
                    <MenuSection title={props.permissionTitle ?? t('agentInput.permissionMode.title')}>
                        {modes.map((m) => (
                            <MenuItem
                                key={m.key}
                                label={props.permissionName ? props.permissionName(m) : m.name}
                                hint={m.description ?? undefined}
                                selected={props.permissionMode?.key === m.key}
                                disabled={m.disabled}
                                onPress={() => { close(); props.onPermissionChange?.(m); }}
                            />
                        ))}
                    </MenuSection>
                ) : null}
                {canEffort ? (
                    <MenuSection title={t('agentInput.effort.title')}>
                        <View style={{ paddingHorizontal: s[2], paddingBottom: s[1] }}>
                            <OrbitSegmented
                                options={efforts.map((l) => ({ key: l.key, label: l.name }))}
                                value={props.effortLevel?.key ?? efforts[0].key}
                                onChange={(key) => {
                                    const level = efforts.find((l) => l.key === key);
                                    if (level) props.onEffortChange?.(level);
                                }}
                            />
                        </View>
                    </MenuSection>
                ) : null}
                {canProvider && props.provider ? (
                    <MenuSection title={t('stage.mode.provider')}>
                        {props.provider.options.map((o) => (
                            <MenuItem
                                key={o.key}
                                label={o.name}
                                selected={o.name === props.provider?.label}
                                onPress={() => { close(); props.provider?.onChange?.(o.key); }}
                            />
                        ))}
                    </MenuSection>
                ) : null}
            </View>
        </ScrollView>
    );

    return (
        <View ref={anchor} collapsable={false} style={{ flexShrink: 1, minWidth: 0 }}>
            <OrbitPressable
                onPress={() => setOpen((v) => !v)}
                hover
                hoverColor={c.raisedHigh}
                accessibilityLabel={t('stage.mode.chip', { label })}
                style={{
                    height: 28,
                    maxWidth: 220,
                    flexShrink: 1,
                    paddingHorizontal: s[2],
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: s[1],
                    borderRadius: theme.orbit.radius.chip,
                    backgroundColor: c.raised,
                }}
            >
                {dotColor ? (
                    <View style={{ width: 6, height: 6, borderRadius: theme.orbit.radius.round, backgroundColor: dotColor }} />
                ) : null}
                {ring ? (
                    <View
                        accessibilityLabel={t('stage.mode.contextHigh')}
                        style={{ width: 10, height: 10, borderRadius: theme.orbit.radius.round, borderWidth: 2, borderColor: c.core }}
                    />
                ) : null}
                <OrbitText variant="label" weight="semibold" tone="soft" numberOfLines={1} style={{ flexShrink: 1 }}>{visibleLabel}</OrbitText>
                <OrbitIcon name="chevronDown" size={theme.orbit.size.iconSmall - 4} tone="faint" />
            </OrbitPressable>
            {phone ? (
                <OrbitSheet visible={open} onClose={close} title={label}>{body}</OrbitSheet>
            ) : (
                <OrbitPopover anchor={anchor} visible={open} onClose={close} placement="top-end">{body}</OrbitPopover>
            )}
        </View>
    );
}
