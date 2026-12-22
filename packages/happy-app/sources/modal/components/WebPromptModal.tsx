import React, { useState, useRef, useEffect } from 'react';
import { View, TextInput, StyleSheet, KeyboardTypeOptions, Platform } from 'react-native';
import { BaseModal } from './BaseModal';
import { PromptModalConfig } from '../types';
import { Typography } from '@/constants/Typography';
import { Text } from '@/components/StyledText';
import { PressableSurface } from '@/components/PressableSurface';
import { useUnistyles } from 'react-native-unistyles';
import { MobileGlassSurface } from '@/components/MobileGlass';

interface WebPromptModalProps {
    config: PromptModalConfig;
    onClose: () => void;
    onConfirm: (value: string | null) => void;
}

export function WebPromptModal({ config, onClose, onConfirm }: WebPromptModalProps) {
    const { theme } = useUnistyles();
    const [inputValue, setInputValue] = useState(config.defaultValue || '');
    const inputRef = useRef<TextInput>(null);

    useEffect(() => {
        // Auto-focus the input when modal opens
        const timer = setTimeout(() => {
            inputRef.current?.focus();
        }, 100);
        return () => clearTimeout(timer);
    }, []);

    const handleCancel = () => {
        onConfirm(null);
        onClose();
    };

    const handleConfirm = () => {
        onConfirm(inputValue);
        onClose();
    };

    const getKeyboardType = (): KeyboardTypeOptions => {
        switch (config.inputType) {
            case 'email-address':
                return 'email-address';
            case 'numeric':
                return 'numeric';
            default:
                return 'default';
        }
    };

    const styles = StyleSheet.create({
        container: {
            backgroundColor: Platform.select({
                web: theme.colors.surface,
                ios: theme.colors.glass.overlay,
                android: theme.colors.glass.backgroundStrong,
                default: theme.colors.surface,
            }),
            borderRadius: theme.radius.xxl,
            width: 270,
            overflow: 'hidden',
            borderWidth: Platform.OS === 'web' ? 0 : StyleSheet.hairlineWidth,
            borderColor: theme.colors.glass.border,
            shadowColor: theme.colors.shadow.color,
            shadowOffset: {
                width: 0,
                height: 2
            },
            shadowOpacity: 0.25,
            shadowRadius: 4,
            elevation: 5
        },
        content: {
            paddingHorizontal: theme.spacing.lg,
            paddingTop: theme.spacing.xl,
            paddingBottom: theme.spacing.lg,
            alignItems: 'center'
        },
        title: {
            textAlign: 'center',
            marginBottom: theme.spacing.xs
        },
        message: {
            textAlign: 'center',
            marginTop: theme.spacing.xs
        },
        input: {
            width: '100%',
            height: 36,
            borderWidth: 1,
            borderColor: theme.colors.divider,
            borderRadius: theme.radius.md,
            paddingHorizontal: theme.spacing.sm,
            marginTop: theme.spacing.lg,
            fontSize: theme.typography.size.body,
            color: theme.colors.text,
            backgroundColor: theme.colors.input.background
        },
        buttonContainer: {
            borderTopWidth: 1,
            borderTopColor: theme.colors.divider,
            flexDirection: 'row'
        },
        button: {
            flex: 1,
            paddingVertical: theme.spacing.md,
            alignItems: 'center',
            justifyContent: 'center'
        },
        buttonSeparator: {
            width: 1,
            backgroundColor: theme.colors.divider
        },
    });

    return (
        <BaseModal visible={true} onClose={handleCancel} closeOnBackdrop={false}>
            <MobileGlassSurface
                enabled={Platform.OS !== 'web'}
                nativeEffect
                glassEffectStyle="regular"
                intensity={88}
                tintColor={theme.colors.glass.overlayTint}
                style={styles.container}
            >
                <View style={styles.content}>
                    <Text variant="callout" weight="semibold" color="text" style={styles.title}>
                        {config.title}
                    </Text>
                    {config.message && (
                        <Text variant="small" color="text" style={styles.message}>
                            {config.message}
                        </Text>
                    )}
                    <TextInput
                        ref={inputRef}
                        style={[styles.input, Typography.default()]}
                        value={inputValue}
                        onChangeText={setInputValue}
                        placeholder={config.placeholder}
                        placeholderTextColor={theme.colors.input.placeholder}
                        keyboardType={getKeyboardType()}
                        secureTextEntry={config.inputType === 'secure-text'}
                        autoCapitalize="none"
                        autoCorrect={false}
                        autoFocus={Platform.OS === 'web'}
                        onSubmitEditing={handleConfirm}
                        returnKeyType="done"
                    />
                </View>
                
                <View style={styles.buttonContainer}>
                    <PressableSurface style={styles.button} noScale accessibilityRole="button" onPress={handleCancel}>
                        <Text variant="callout" color="textLink">
                            {config.cancelText || 'Cancel'}
                        </Text>
                    </PressableSurface>
                    <View style={styles.buttonSeparator} />
                    <PressableSurface style={styles.button} noScale accessibilityRole="button" onPress={handleConfirm}>
                        <Text variant="callout" weight="semibold" color="textLink">
                            {config.confirmText || 'OK'}
                        </Text>
                    </PressableSurface>
                </View>
            </MobileGlassSurface>
        </BaseModal>
    );
}
