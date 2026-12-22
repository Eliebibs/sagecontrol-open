import * as React from 'react';
import { Platform, View, Text } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';
import { ToolViewProps } from './_all';
import { ToolSectionView } from '../ToolSectionView';
import { sessionAllow } from '@/sync/ops';
import { t } from '@/text';
import { Ionicons } from '@expo/vector-icons';
import { PressableSurface } from '@/components/PressableSurface';
import { RoundButton } from '@/components/RoundButton';
import { Kbd } from '@/components/Kbd';
import { Chip } from '@/components/Chip';
import { useHasDecisionOwner } from '@/stage/decisionOwnership';
import { OrbitText } from '@/orbit';

interface QuestionOption {
    label: string;
    description: string;
}

interface Question {
    question: string;
    header: string;
    options: QuestionOption[];
    multiSelect: boolean;
}

interface AskUserQuestionInput {
    questions: Question[];
}

const keyboardOwners: symbol[] = [];

function useKeyboardOwnership(active: boolean): boolean {
    const idRef = React.useRef<symbol>(Symbol('askUserQuestion'));
    const [, forceRender] = React.useReducer((c: number) => c + 1, 0);

    React.useEffect(() => {
        if (!active) return;
        const id = idRef.current;
        keyboardOwners.push(id);
        forceRender();
        return () => {
            const index = keyboardOwners.indexOf(id);
            if (index !== -1) keyboardOwners.splice(index, 1);
            forceRender();
        };
    }, [active]);

    return active && keyboardOwners[keyboardOwners.length - 1] === idRef.current;
}

const styles = StyleSheet.create((theme) => ({
    card: {
        backgroundColor: theme.colors.surfaceHigh,
        borderRadius: theme.radius.xl,
        borderWidth: 1,
        borderColor: theme.colors.border,
        overflow: 'hidden',
        marginBottom: theme.spacing.sm,
    },
    accentEdge: {
        position: 'absolute',
        left: 0,
        top: 0,
        bottom: 0,
        width: 3,
        backgroundColor: theme.colors.accent,
    },
    cardBody: {
        paddingVertical: theme.spacing.lg,
        paddingLeft: theme.spacing.lg,
        paddingRight: theme.spacing.lg,
        gap: theme.spacing.lg,
    },
    questionSection: {
        gap: theme.spacing.sm,
    },
    headerRow: {
        flexDirection: 'row',
        alignItems: 'baseline',
        gap: theme.spacing.sm,
    },
    modeHint: {
        fontFamily: theme.typography.family.sans,
        fontSize: theme.typography.size.caption,
        lineHeight: theme.typography.lineHeight.caption,
        letterSpacing: theme.typography.tracking.caption,
        color: theme.colors.textFaint,
        flexShrink: 0,
    },
    headerText: {
        fontFamily: theme.typography.family.sansSemibold,
        fontSize: theme.typography.size.caption,
        lineHeight: theme.typography.lineHeight.caption,
        letterSpacing: theme.typography.tracking.caption,
        textTransform: 'uppercase',
        color: theme.colors.textMuted,
    },
    questionText: {
        fontFamily: theme.typography.family.sansMedium,
        fontSize: theme.typography.size.callout,
        lineHeight: theme.typography.lineHeight.callout,
        letterSpacing: theme.typography.tracking.callout,
        color: theme.colors.text,
    },
    optionsContainer: {
        gap: theme.spacing.xs + 2,
        marginTop: theme.spacing.xs,
    },
    optionButton: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        paddingVertical: theme.spacing.md,
        paddingHorizontal: theme.spacing.md,
        borderRadius: theme.radius.lg,
        borderWidth: 1,
        borderColor: theme.colors.border,
        gap: theme.spacing.md - 2,
        minHeight: 44, // Minimum touch target for mobile
    },
    optionButtonSelected: {
        borderColor: theme.colors.accentBorder,
    },
    radioOuter: {
        width: theme.iconSize.large,
        height: theme.iconSize.large,
        borderRadius: theme.radius.round,
        borderWidth: 2,
        borderColor: theme.colors.textMuted,
        alignItems: 'center',
        justifyContent: 'center',
        marginTop: 1,
        flexShrink: 0,
    },
    radioOuterSelected: {
        borderColor: theme.colors.accent,
    },
    radioInner: {
        width: 10,
        height: 10,
        borderRadius: theme.radius.round,
        backgroundColor: theme.colors.accent,
    },
    checkboxOuter: {
        width: theme.iconSize.large,
        height: theme.iconSize.large,
        borderRadius: theme.radius.sm,
        borderWidth: 2,
        borderColor: theme.colors.textMuted,
        alignItems: 'center',
        justifyContent: 'center',
        marginTop: 1,
        flexShrink: 0,
    },
    checkboxOuterSelected: {
        borderColor: theme.colors.accent,
        backgroundColor: theme.colors.accent,
    },
    optionContent: {
        flex: 1,
        minWidth: 0,
    },
    optionLabel: {
        fontFamily: theme.typography.family.sansMedium,
        fontSize: theme.typography.size.body,
        lineHeight: theme.typography.lineHeight.body,
        letterSpacing: theme.typography.tracking.body,
        color: theme.colors.text,
    },
    optionLabelSelected: {
        color: theme.colors.accent,
    },
    optionDescription: {
        fontFamily: theme.typography.family.sans,
        fontSize: theme.typography.size.small,
        lineHeight: theme.typography.lineHeight.small,
        color: theme.colors.textMuted,
        marginTop: 2,
    },
    actionsContainer: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.spacing.sm,
        justifyContent: 'flex-end',
    },
    submittedContainer: {
        gap: theme.spacing.xs,
        paddingVertical: theme.spacing.xs,
    },
    submittedItem: {
        flexDirection: 'row',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: theme.spacing.sm,
    },
    submittedHeader: {
        fontFamily: theme.typography.family.sansSemibold,
        fontSize: theme.typography.size.caption,
        lineHeight: theme.typography.lineHeight.small,
        letterSpacing: theme.typography.tracking.caption,
        textTransform: 'uppercase',
        color: theme.colors.textMuted,
        flexShrink: 0,
    },
    submittedValue: {
        fontFamily: theme.typography.family.sans,
        fontSize: theme.typography.size.small,
        lineHeight: theme.typography.lineHeight.small,
        color: theme.colors.textSecondary,
        flex: 1,
        minWidth: 0,
    },
}));

export const AskUserQuestionView = React.memo<ToolViewProps>(({ tool, sessionId }) => {
    const { theme } = useUnistyles();
    const [selections, setSelections] = React.useState<Map<number, Set<number>>>(new Map());
    const [isSubmitting, setIsSubmitting] = React.useState(false);
    const [isSubmitted, setIsSubmitted] = React.useState(false);

    // Parse input
    const input = tool.input as AskUserQuestionInput | undefined;
    const questions = input?.questions;

    const isRunning = tool.state === 'running';
    const hasQuestions = !!questions && Array.isArray(questions) && questions.length > 0;
    const cardOwns = useHasDecisionOwner(sessionId ?? '');
    const canInteract = hasQuestions && isRunning && !isSubmitted && !cardOwns;
    const hasKeyboard = Platform.OS === 'web'
        && typeof window !== 'undefined'
        && typeof window.matchMedia === 'function'
        && window.matchMedia('(pointer: fine)').matches;
    const ownsKeyboard = useKeyboardOwnership(canInteract && hasKeyboard);

    // Check if all questions have at least one selection
    const allQuestionsAnswered = !!questions && questions.every((_, qIndex) => {
        const selected = selections.get(qIndex);
        return selected && selected.size > 0;
    });

    const handleOptionToggle = React.useCallback((questionIndex: number, optionIndex: number, multiSelect: boolean) => {
        if (!canInteract) return;

        setSelections(prev => {
            const newMap = new Map(prev);
            const currentSet = newMap.get(questionIndex) || new Set();

            if (multiSelect) {
                // Toggle for multi-select
                const newSet = new Set(currentSet);
                if (newSet.has(optionIndex)) {
                    newSet.delete(optionIndex);
                } else {
                    newSet.add(optionIndex);
                }
                newMap.set(questionIndex, newSet);
            } else {
                // Replace for single-select
                newMap.set(questionIndex, new Set([optionIndex]));
            }

            return newMap;
        });
    }, [canInteract]);

    const handleSubmit = React.useCallback(async () => {
        if (!sessionId || !questions || !allQuestionsAnswered || isSubmitting) return;

        setIsSubmitting(true);

        // HACK: Disable the form immediately by switching to the submitted view.
        // Without this, users could edit their selections while the network calls
        // are in flight, but those edits would be ignored since we've already
        // captured the values above. TODO: Revisit this logic.
        setIsSubmitted(true);

        const answers: Record<string, string> = {};
        questions.forEach((q, qIndex) => {
            const selected = selections.get(qIndex);
            if (selected && selected.size > 0) {
                const selectedLabels = Array.from(selected)
                    .map(optIndex => q.options[optIndex]?.label)
                    .filter(Boolean)
                    .join(', ');
                answers[q.question] = selectedLabels;
            }
        });

        try {
            // AskUserQuestion expects answers to be returned as part of the tool input,
            // not as a follow-up plain text message.
            if (tool.permission?.id) {
                await sessionAllow(sessionId, tool.permission.id, undefined, undefined, 'approved', { answers });
            }
        } catch (error) {
            console.error('Failed to submit answer:', error);
        } finally {
            setIsSubmitting(false);
        }
    }, [sessionId, questions, selections, allQuestionsAnswered, isSubmitting, tool.permission?.id]);

    React.useEffect(() => {
        if (!ownsKeyboard || !questions) return;

        const handler = (event: KeyboardEvent) => {
            if (event.key !== 'Enter') return;
            if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
            const target = event.target as HTMLElement | null;
            if (target && (
                target.tagName === 'INPUT'
                || target.tagName === 'TEXTAREA'
                || target.isContentEditable
                || target.getAttribute?.('role') === 'textbox'
            )) {
                return;
            }
            if (!allQuestionsAnswered || isSubmitting) return;
            event.preventDefault();
            void handleSubmit();
        };

        window.addEventListener('keydown', handler);
        return () => window.removeEventListener('keydown', handler);
    }, [ownsKeyboard, questions, allQuestionsAnswered, isSubmitting, handleSubmit]);

    if (!hasQuestions) {
        return null;
    }

    if (isSubmitted || tool.state === 'completed') {
        return (
            <ToolSectionView>
                <View style={styles.submittedContainer}>
                    {questions!.map((q, qIndex) => {
                        const selected = selections.get(qIndex);
                        const selectedLabels = selected
                            ? Array.from(selected)
                                .map(optIndex => q.options[optIndex]?.label)
                                .filter((label): label is string => !!label)
                            : [];
                        return (
                            <View key={qIndex} style={styles.submittedItem}>
                                <Text style={styles.submittedHeader}>{q.header}</Text>
                                {selectedLabels.length > 0 ? (
                                    selectedLabels.map((label) => (
                                        <Chip key={label} label={label} active />
                                    ))
                                ) : (
                                    <Text style={styles.submittedValue}>—</Text>
                                )}
                            </View>
                        );
                    })}
                </View>
            </ToolSectionView>
        );
    }

    if (cardOwns && isRunning && !isSubmitted) {
        return (
            <ToolSectionView>
                <OrbitText variant="label" tone="needsYou">{t('stage.decision.waitingBelow')}</OrbitText>
            </ToolSectionView>
        );
    }

    const showKbdHint = ownsKeyboard;

    return (
        <ToolSectionView>
            <Animated.View
                entering={FadeIn.duration(theme.motion.duration.base)}
                style={styles.card}
            >
                <View style={styles.accentEdge} pointerEvents="none" />
                <View style={styles.cardBody}>
                    {questions!.map((question, qIndex) => {
                        const selectedOptions = selections.get(qIndex) || new Set<number>();

                        return (
                            <View key={qIndex} style={styles.questionSection}>
                                <View style={styles.headerRow}>
                                    <Text style={styles.headerText} numberOfLines={1}>{question.header}</Text>
                                    <Text style={styles.modeHint} numberOfLines={1}>
                                        {question.multiSelect
                                            ? t('tools.askUserQuestion.chooseAny')
                                            : t('tools.askUserQuestion.chooseOne')}
                                    </Text>
                                </View>
                                <Text style={styles.questionText}>{question.question}</Text>
                                <View style={styles.optionsContainer}>
                                    {question.options.map((option, oIndex) => {
                                        const isSelected = selectedOptions.has(oIndex);

                                        return (
                                            <PressableSurface
                                                key={oIndex}
                                                onPress={() => handleOptionToggle(qIndex, oIndex, question.multiSelect)}
                                                disabled={!canInteract}
                                                noScale
                                                restColor={isSelected ? theme.colors.accentMuted : theme.colors.surface}
                                                hoverColor={isSelected ? theme.colors.accentMuted : theme.colors.surfaceHighest}
                                                style={[
                                                    styles.optionButton,
                                                    isSelected && styles.optionButtonSelected,
                                                ]}
                                                accessibilityRole={question.multiSelect ? 'checkbox' : 'radio'}
                                                accessibilityState={{ checked: isSelected, disabled: !canInteract }}
                                            >
                                                {question.multiSelect ? (
                                                    <View style={[
                                                        styles.checkboxOuter,
                                                        isSelected && styles.checkboxOuterSelected,
                                                    ]}>
                                                        {isSelected && (
                                                            <Ionicons
                                                                name="checkmark"
                                                                size={theme.iconSize.small + 2}
                                                                color={theme.colors.onAccent}
                                                            />
                                                        )}
                                                    </View>
                                                ) : (
                                                    <View style={[
                                                        styles.radioOuter,
                                                        isSelected && styles.radioOuterSelected,
                                                    ]}>
                                                        {isSelected && <View style={styles.radioInner} />}
                                                    </View>
                                                )}
                                                <View style={styles.optionContent}>
                                                    <Text style={[styles.optionLabel, isSelected && styles.optionLabelSelected]}>
                                                        {option.label}
                                                    </Text>
                                                    {option.description ? (
                                                        <Text style={styles.optionDescription}>{option.description}</Text>
                                                    ) : null}
                                                </View>
                                            </PressableSurface>
                                        );
                                    })}
                                </View>
                            </View>
                        );
                    })}

                    {canInteract && (
                        <View style={styles.actionsContainer}>
                            {showKbdHint && allQuestionsAnswered ? <Kbd>↵</Kbd> : null}
                            <RoundButton
                                size="normal"
                                title={t('tools.askUserQuestion.submit')}
                                loading={isSubmitting}
                                disabled={!allQuestionsAnswered || isSubmitting}
                                onPress={handleSubmit}
                            />
                        </View>
                    )}
                </View>
            </Animated.View>
        </ToolSectionView>
    );
});
