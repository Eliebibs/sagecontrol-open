import React from 'react';
import { Platform, View } from 'react-native';
import { BaseModal } from './BaseModal';
import { AlertModalConfig, ConfirmModalConfig } from '../types';
import { StyleSheet } from 'react-native';
import { Text } from '@/components/StyledText';
import { PressableSurface } from '@/components/PressableSurface';
import { useUnistyles } from 'react-native-unistyles';
import { MobileGlassSurface } from '@/components/MobileGlass';

interface WebAlertModalProps {
    config: AlertModalConfig | ConfirmModalConfig;
    onClose: () => void;
    onConfirm?: (value: boolean) => void;
}

export function WebAlertModal({ config, onClose, onConfirm }: WebAlertModalProps) {
    const { theme } = useUnistyles();
    const isConfirm = config.type === 'confirm';
    
    const handleButtonPress = (buttonIndex: number) => {
        if (isConfirm && onConfirm) {
            onConfirm(buttonIndex === 1);
        } else if (!isConfirm && config.buttons?.[buttonIndex]?.onPress) {
            config.buttons[buttonIndex].onPress!();
        }
        onClose();
    };

    const buttons = isConfirm
        ? [
            { text: config.cancelText || 'Cancel', style: 'cancel' as const },
            { text: config.confirmText || 'OK', style: config.destructive ? 'destructive' as const : 'default' as const }
        ]
        : config.buttons || [{ text: 'OK', style: 'default' as const }];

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
        <BaseModal visible={true} onClose={onClose} closeOnBackdrop={false}>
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
                </View>
                
                <View style={styles.buttonContainer}>
                    {buttons.map((button, index) => (
                        <React.Fragment key={index}>
                            {index > 0 && <View style={styles.buttonSeparator} />}
                            <PressableSurface
                                style={styles.button}
                                noScale
                                accessibilityRole="button"
                                onPress={() => handleButtonPress(index)}
                            >
                                <Text
                                    variant="callout"
                                    weight={button.style === 'cancel' ? 'regular' : 'semibold'}
                                    color={button.style === 'destructive' ? 'textDestructive' : 'textLink'}
                                >
                                    {button.text}
                                </Text>
                            </PressableSurface>
                        </React.Fragment>
                    ))}
                </View>
            </MobileGlassSurface>
        </BaseModal>
    );
}
