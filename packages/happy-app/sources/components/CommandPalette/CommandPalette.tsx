import React from 'react';
import { Platform, ScrollView, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useUnistyles } from 'react-native-unistyles';
import { OrbitField } from '@/orbit/Field';
import { OrbitIcon } from '@/orbit/Icon';
import { OrbitKbd } from '@/orbit/Kbd';
import { moveTiming } from '@/orbit/motion';
import { OrbitPressable } from '@/orbit/Pressable';
import { StatusGlyph } from '@/orbit/StatusGlyph';
import { OrbitText } from '@/orbit/Text';
import { Hairline } from '@/orbit/Hairline';
import { t } from '@/text';
import { useCommandBarCommands, type CommandBarEnv } from './useCommandBarCommands';
import { useCommandPalette } from './useCommandPalette';
import type { Command } from './types';

const LIST_MAX_HEIGHT = 380;

interface CommandPaletteProps extends CommandBarEnv {
    onClose: () => void;
}

function Leading({ command }: { command: Command }) {
    const { theme } = useUnistyles();
    const slot = theme.orbit.size.icon;
    const lead = command.leading;
    return (
        <View style={{ width: slot, alignItems: 'center', justifyContent: 'center' }}>
            {lead?.kind === 'status'
                ? <StatusGlyph state={lead.state} />
                : <OrbitIcon name={lead?.kind === 'icon' ? lead.icon : 'command'} size={slot} tone="soft" />}
        </View>
    );
}

function BarRow({ command, onPress, onHover }: { command: Command; onPress: () => void; onHover: () => void }) {
    const { theme } = useUnistyles();
    const o = theme.orbit;
    const hoverProps = Platform.OS === 'web' ? ({ onMouseMove: onHover } as object) : null;
    return (
        <View {...hoverProps}>
            <OrbitPressable
                onPress={onPress}
                haptic={false}
                accessibilityLabel={command.title}
                style={{
                    height: o.size.rowDesktop,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: o.space[3],
                    paddingHorizontal: o.space[3],
                    borderRadius: o.radius.control,
                }}
            >
                <Leading command={command} />
                <View style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'baseline', gap: o.space[2] }}>
                    <OrbitText variant="label" weight="semibold" numberOfLines={1} style={{ flexShrink: 0, maxWidth: '70%' }}>{command.title}</OrbitText>
                    {command.subtitle ? (
                        <OrbitText variant="label" tone="soft" numberOfLines={1} style={{ flexShrink: 1 }}>{command.subtitle}</OrbitText>
                    ) : null}
                </View>
                {command.kbd ? <OrbitKbd>{command.kbd}</OrbitKbd> : null}
            </OrbitPressable>
        </View>
    );
}

export function CommandPalette({ onClose, ...env }: CommandPaletteProps) {
    const { theme } = useUnistyles();
    const o = theme.orbit;
    const commands = useCommandBarCommands(env);
    const {
        searchQuery, selectedIndex, sections, allCommands, inputRef,
        handleSearchChange, handleSelectCommand, handleKeyPress, setSelectedIndex,
    } = useCommandPalette(commands, onClose);

    const scrollRef = React.useRef<ScrollView>(null);
    const keyRef = React.useRef(handleKeyPress);
    keyRef.current = handleKeyPress;

    React.useEffect(() => {
        if (Platform.OS !== 'web' || typeof window === 'undefined') return;
        const onKey = (e: KeyboardEvent) => {
            if (e.isComposing) return;
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                keyRef.current(e.key);
            }
        };
        window.addEventListener('keydown', onKey, true);
        return () => window.removeEventListener('keydown', onKey, true);
    }, []);

    const rowH = o.size.rowDesktop;
    const headH = o.space[5] + o.space[1];
    const offsets = React.useMemo(() => {
        const out: number[] = [];
        let y = o.space[2];
        for (const section of sections) {
            y += headH;
            for (let i = 0; i < section.commands.length; i++) {
                out.push(y);
                y += rowH;
            }
        }
        return out;
    }, [sections, rowH, headH, o.space]);

    const slabY = useSharedValue(0);
    const slabOn = useSharedValue(0);
    const target = offsets[selectedIndex];
    React.useEffect(() => {
        if (target === undefined) { slabOn.value = 0; return; }
        if (slabOn.value === 0) { slabY.value = target; slabOn.value = 1; } else { slabY.value = withTiming(target, moveTiming()); }
    }, [target]);
    const slab = useAnimatedStyle(() => ({ opacity: slabOn.value, transform: [{ translateY: slabY.value }] }));

    const scrollY = React.useRef(0);
    React.useEffect(() => {
        if (target === undefined) return;
        const top = scrollY.current;
        if (target < top + headH) scrollRef.current?.scrollTo({ y: Math.max(0, target - headH), animated: false });
        else if (target + rowH > top + LIST_MAX_HEIGHT) scrollRef.current?.scrollTo({ y: target + rowH - LIST_MAX_HEIGHT + o.space[2], animated: false });
    }, [target]);

    let flat = -1;
    return (
        <View>
            <View style={{ padding: o.space[3] }}>
                <OrbitField
                    leading="search"
                    placeholder={t('commandBar.placeholder')}
                    value={searchQuery}
                    onChangeText={handleSearchChange}
                    autoFocus
                    inputRef={inputRef}
                />
            </View>
            <Hairline />
            {allCommands.length === 0 ? (
                <View style={{ padding: o.space[4] }}>
                    <OrbitText variant="label" tone="soft">{t('commandBar.noMatches')}</OrbitText>
                </View>
            ) : (
                <ScrollView
                    ref={scrollRef}
                    style={{ maxHeight: LIST_MAX_HEIGHT }}
                    keyboardShouldPersistTaps="always"
                    showsVerticalScrollIndicator={false}
                    onScroll={(e) => { scrollY.current = e.nativeEvent.contentOffset.y; }}
                    scrollEventThrottle={16}
                    contentContainerStyle={{ paddingTop: o.space[2], paddingBottom: o.space[2], paddingHorizontal: o.space[2] }}
                >
                    <Animated.View
                        pointerEvents="none"
                        style={[{
                            position: 'absolute',
                            top: 0,
                            left: o.space[2],
                            right: o.space[2],
                            height: rowH,
                            borderRadius: o.radius.control,
                            backgroundColor: o.colors.raisedHigh,
                        }, slab]}
                    />
                    {sections.map((section) => (
                        <View key={section.id}>
                            <View style={{ height: headH, justifyContent: 'flex-end', paddingBottom: o.space[1], paddingHorizontal: o.space[3] }}>
                                <OrbitText variant="micro" tone="soft" weight="semibold" uppercase numberOfLines={1}>{section.title}</OrbitText>
                            </View>
                            {section.commands.map((command) => {
                                flat += 1;
                                const index = flat;
                                return (
                                    <BarRow
                                        key={command.id}
                                        command={command}
                                        onPress={() => handleSelectCommand(command)}
                                        onHover={() => { if (index !== selectedIndex) setSelectedIndex(index); }}
                                    />
                                );
                            })}
                        </View>
                    ))}
                </ScrollView>
            )}
        </View>
    );
}
