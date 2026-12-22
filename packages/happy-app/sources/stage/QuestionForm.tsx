import * as React from 'react';
import { Platform, TextInput, View } from 'react-native';
import { useUnistyles } from 'react-native-unistyles';

import { OrbitIcon, OrbitPressable, OrbitText } from '@/orbit';
import { t } from '@/text';

import type { AskQuestion, Selections, TypedAnswers } from './answers';

export function QuestionForm({ questions, selections, texts, onToggle, onType, onSubmitText, disabled }: {
    questions: AskQuestion[];
    selections: Selections;
    texts: TypedAnswers;
    onToggle: (questionIndex: number, optionIndex: number, multi: boolean) => void;
    onType: (questionIndex: number, text: string) => void;
    onSubmitText: () => void;
    disabled: boolean;
}) {
    const { theme } = useUnistyles();
    const s = theme.orbit.space;
    const many = questions.length > 1;

    return (
        <View style={{ gap: s[5] }}>
            {questions.map((q, qi) => {
                const picked = selections.get(qi) ?? new Set<number>();
                const text = texts.get(qi) ?? '';
                return (
                    <View key={qi} style={{ gap: s[3] }}>
                        <View style={{ gap: s[1] }}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: s[2] }}>
                                {q.header ? <OrbitText variant="micro" weight="semibold" tone="core" uppercase numberOfLines={1}>{q.header}</OrbitText> : null}
                                <OrbitText variant="micro" tone="faint" numberOfLines={1}>
                                    {[many ? `${qi + 1}/${questions.length}` : null, q.multiSelect ? t('tools.askUserQuestion.chooseAny') : t('tools.askUserQuestion.chooseOne')].filter(Boolean).join(' · ')}
                                </OrbitText>
                            </View>
                            <OrbitText variant="body" weight="semibold" selectable>{q.question}</OrbitText>
                        </View>

                        <View style={{ gap: s[2] }}>
                            {q.options.map((o, oi) => (
                                <OptionRow
                                    key={oi}
                                    label={o.label}
                                    description={o.description}
                                    multi={q.multiSelect}
                                    selected={picked.has(oi)}
                                    disabled={disabled}
                                    onPress={() => onToggle(qi, oi, q.multiSelect)}
                                />
                            ))}
                            <TypedLine
                                value={text}
                                active={text.trim().length > 0}
                                placeholder={q.multiSelect ? t('stage.decision.typeExtra') : t('stage.decision.typeOwn')}
                                disabled={disabled}
                                onChange={(value) => onType(qi, value)}
                                onSubmit={onSubmitText}
                            />
                        </View>
                    </View>
                );
            })}
        </View>
    );
}

function OptionRow({ label, description, multi, selected, disabled, onPress }: {
    label: string;
    description?: string;
    multi: boolean;
    selected: boolean;
    disabled: boolean;
    onPress: () => void;
}) {
    const { theme } = useUnistyles();
    const c = theme.orbit.colors;
    const s = theme.orbit.space;
    return (
        <OrbitPressable
            onPress={onPress}
            disabled={disabled}
            hover
            hoverColor={selected ? c.coreMuted : c.raisedHigh}
            accessibilityRole={multi ? 'checkbox' : 'radio'}
            accessibilityState={{ checked: selected, disabled }}
            style={{
                flexDirection: 'row',
                alignItems: 'flex-start',
                gap: s[3],
                minHeight: theme.orbit.size.touch,
                paddingHorizontal: s[3],
                paddingVertical: s[3],
                borderRadius: theme.orbit.radius.control,
                borderWidth: 1,
                borderColor: selected ? c.core : c.hairline,
                backgroundColor: selected ? c.coreMuted : c.raised,
            }}
        >
            <Mark multi={multi} selected={selected} />
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <OrbitText variant="body" weight={selected ? 'semibold' : 'regular'} tone={selected ? 'core' : 'ink'}>{label}</OrbitText>
                {description ? <OrbitText variant="label" tone="soft">{description}</OrbitText> : null}
            </View>
        </OrbitPressable>
    );
}

function Mark({ multi, selected }: { multi: boolean; selected: boolean }) {
    const { theme } = useUnistyles();
    const c = theme.orbit.colors;
    const size = theme.orbit.size.icon;
    return (
        <View
            style={{
                width: size, height: size, marginTop: 2,
                borderRadius: multi ? theme.orbit.radius.chip / 1.5 : theme.orbit.radius.round,
                borderWidth: 1.5,
                borderColor: selected ? c.core : c.inkFaint,
                backgroundColor: multi && selected ? c.core : 'transparent',
                alignItems: 'center', justifyContent: 'center',
            }}
        >
            {selected && multi ? <OrbitIcon name="check" size={theme.orbit.size.iconSmall - 4} tone="onCore" /> : null}
            {selected && !multi ? <View style={{ width: size / 2, height: size / 2, borderRadius: theme.orbit.radius.round, backgroundColor: c.core }} /> : null}
        </View>
    );
}

function TypedLine({ value, active, placeholder, disabled, onChange, onSubmit }: {
    value: string;
    active: boolean;
    placeholder: string;
    disabled: boolean;
    onChange: (text: string) => void;
    onSubmit: () => void;
}) {
    const { theme } = useUnistyles();
    const c = theme.orbit.colors;
    const s = theme.orbit.space;
    const type = theme.orbit.type;
    const [focused, setFocused] = React.useState(false);
    return (
        <View
            style={{
                flexDirection: 'row',
                alignItems: 'flex-start',
                gap: s[3],
                paddingHorizontal: s[3],
                borderRadius: theme.orbit.radius.control,
                borderWidth: 1,
                borderColor: focused || active ? c.core : c.hairline,
                backgroundColor: active ? c.coreMuted : c.raised,
            }}
        >
            <View style={{ paddingTop: s[3] + 1 }}>
                <OrbitIcon name="rename" size={theme.orbit.size.icon} tone={active || focused ? 'core' : 'faint'} />
            </View>
            <TextInput
                value={value}
                onChangeText={onChange}
                editable={!disabled}
                multiline
                numberOfLines={1}
                blurOnSubmit={Platform.OS !== 'web'}
                returnKeyType="send"
                onSubmitEditing={Platform.OS === 'web' ? undefined : onSubmit}
                onKeyPress={Platform.OS === 'web' ? (e) => {
                    const ev = e.nativeEvent as unknown as KeyboardEvent;
                    if (ev.key !== 'Enter' || ev.shiftKey || ev.isComposing) return;
                    e.preventDefault();
                    (e as unknown as { stopPropagation?: () => void }).stopPropagation?.();
                    onSubmit();
                } : undefined}
                placeholder={placeholder}
                placeholderTextColor={c.inkFaint}
                accessibilityLabel={placeholder}
                selectionColor={c.core}
                onFocus={() => setFocused(true)}
                onBlur={() => setFocused(false)}
                style={[{
                    flex: 1,
                    minHeight: theme.orbit.size.touch,
                    maxHeight: type.body.lineHeight * 6,
                    paddingVertical: s[3],
                    color: c.ink,
                    fontFamily: type.family.sans,
                    fontSize: type.body.size,
                    lineHeight: type.body.lineHeight,
                }, Platform.OS === 'web' ? ({ outlineStyle: 'none', outlineWidth: 0 } as object) : null]}
            />
        </View>
    );
}
