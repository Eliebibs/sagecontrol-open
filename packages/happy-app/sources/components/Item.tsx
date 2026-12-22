import * as React from 'react';
import { View, StyleProp, ViewStyle, TextStyle, Platform, ActivityIndicator } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useUnistyles } from 'react-native-unistyles';
import { Modal } from '@/modal';
import { t } from '@/text';
import { OrbitIcon } from '@/orbit/Icon';
import { OrbitPressable } from '@/orbit/Pressable';
import { OrbitText } from '@/orbit/Text';

export interface ItemProps {
    title: string;
    subtitle?: string;
    subtitleLines?: number; // set 0 or undefined for auto/multiline
    detail?: string;
    icon?: React.ReactNode;
    leftElement?: React.ReactNode;
    rightElement?: React.ReactNode;
    onPress?: () => void;
    onLongPress?: () => void;
    disabled?: boolean;
    loading?: boolean;
    selected?: boolean;
    destructive?: boolean;
    style?: StyleProp<ViewStyle>;
    titleStyle?: StyleProp<TextStyle>;
    subtitleStyle?: StyleProp<TextStyle>;
    detailStyle?: StyleProp<TextStyle>;
    showChevron?: boolean;
    showDivider?: boolean;
    dividerInset?: number;
    pressableStyle?: StyleProp<ViewStyle>;
    copy?: boolean | string;
}

function monochrome(icon: React.ReactNode, color: string, size: number): React.ReactNode {
    if (React.isValidElement<{ color?: string; size?: number }>(icon)) {
        return React.cloneElement(icon, { color, size });
    }
    return icon;
}

export const Item = React.memo<ItemProps>((props) => {
    const { theme } = useUnistyles();
    const o = theme.orbit;
    const isWeb = Platform.OS === 'web';
    const longPressTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);

    const {
        title, subtitle, subtitleLines, detail, icon, leftElement, rightElement,
        onPress, onLongPress, disabled, loading, selected, destructive,
        style, titleStyle, subtitleStyle, detailStyle,
        showChevron = true, showDivider = true, dividerInset, pressableStyle, copy,
    } = props;

    const handleCopy = React.useCallback(async () => {
        if (!copy || isWeb) return;
        const textToCopy = typeof copy === 'string' ? copy : (detail || subtitle || title);
        try {
            await Clipboard.setStringAsync(textToCopy);
            Modal.alert(t('common.copied'), t('items.copiedToClipboard', { label: title }));
        } catch (error) {
            console.error('Failed to copy:', error);
        }
    }, [copy, isWeb, title, subtitle, detail]);

    const handlePressIn = React.useCallback(() => {
        if (copy && !isWeb && !onPress) {
            longPressTimer.current = setTimeout(() => { handleCopy(); }, 500);
        }
    }, [copy, isWeb, onPress, handleCopy]);
    const handlePressOut = React.useCallback(() => {
        if (longPressTimer.current) {
            clearTimeout(longPressTimer.current);
            longPressTimer.current = null;
        }
    }, []);
    React.useEffect(() => () => {
        if (longPressTimer.current) clearTimeout(longPressTimer.current);
    }, []);

    const isInteractive = !!(onPress || onLongPress || (copy && !isWeb));
    const showAccessory = !!onPress && showChevron && !rightElement && !selected;

    const rowHeight = isWeb ? o.size.rowDesktop : o.size.rowPhone;
    const hasLead = !!(icon || leftElement);
    const iconSlot = o.size.icon + o.space[1];
    const inset = dividerInset ?? (hasLead ? o.space[3] + iconSlot + o.space[3] : o.space[3]);
    const tone = destructive ? 'danger' : 'ink';
    const iconColor = destructive ? o.colors.danger : o.colors.inkSoft;
    const effectiveLines = subtitleLines !== undefined
        ? (subtitleLines <= 0 ? undefined : subtitleLines)
        : (typeof subtitle === 'string' && subtitle.indexOf('\n') !== -1 ? undefined : 1);

    const body = (
        <View
            style={[{
                flexDirection: 'row',
                alignItems: 'center',
                gap: o.space[3],
                paddingHorizontal: o.space[3],
                paddingVertical: o.space[2],
                minHeight: rowHeight,
            }, style]}
        >
            {hasLead ? (
                <View style={{ width: iconSlot, alignItems: 'center', justifyContent: 'center' }}>
                    {leftElement || monochrome(icon, iconColor, o.size.icon)}
                </View>
            ) : null}
            <View style={{ flex: 1, minWidth: 0 }}>
                <OrbitText variant="body" tone={tone} weight="semibold" numberOfLines={subtitle ? 1 : 2} style={titleStyle}>
                    {title}
                </OrbitText>
                {subtitle ? (
                    <OrbitText variant="label" tone="soft" numberOfLines={effectiveLines} style={subtitleStyle}>
                        {subtitle}
                    </OrbitText>
                ) : null}
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: o.space[2] }}>
                {detail && !rightElement ? (
                    <OrbitText variant="label" tone="soft" numberOfLines={1} style={detailStyle}>{detail}</OrbitText>
                ) : null}
                {loading ? <ActivityIndicator size="small" color={o.colors.inkSoft} /> : null}
                {rightElement}
                {selected ? <OrbitIcon name="check" size={o.size.icon} tone="core" /> : null}
                {showAccessory ? <OrbitIcon name="chevronRight" size={o.size.iconSmall} tone="faint" /> : null}
            </View>
        </View>
    );

    const divider = showDivider ? (
        <View style={{ height: 1, marginLeft: inset, backgroundColor: o.colors.hairline }} />
    ) : null;

    if (isInteractive) {
        return (
            <View style={pressableStyle}>
                <OrbitPressable
                    onPress={onPress}
                    onLongPress={onLongPress}
                    disabled={disabled || loading}
                    hover
                    hoverColor={o.colors.raised}
                    haptic={onPress ? 'selection' : false}
                    style={selected ? { backgroundColor: o.colors.raisedHigh } : undefined}
                >
                    <View onTouchStart={handlePressIn} onTouchEnd={handlePressOut} onTouchCancel={handlePressOut}>
                        {body}
                    </View>
                </OrbitPressable>
                {divider}
            </View>
        );
    }

    return (
        <View style={[{ opacity: disabled ? 0.5 : 1 }, pressableStyle]}>
            {body}
            {divider}
        </View>
    );
});
