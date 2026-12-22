import React, { useEffect, useRef } from 'react';
import {
    View,
    Modal,
    TouchableWithoutFeedback,
    Animated,
    Easing,
    StyleSheet,
    KeyboardAvoidingView,
    Platform
} from 'react-native';
import { useUnistyles } from 'react-native-unistyles';
import { AnimatedBlurBackdrop } from '@/components/AnimatedOverlay';

// On web, stop events from propagating to expo-router's modal overlay
// which intercepts clicks when it applies pointer-events: none to body
const stopPropagation = (e: { stopPropagation: () => void }) => e.stopPropagation();
const webEventHandlers = Platform.OS === 'web'
    ? { onClick: stopPropagation, onPointerDown: stopPropagation, onTouchStart: stopPropagation }
    : {};

const SHEET_RISE = 16;

interface BaseModalProps {
    visible: boolean;
    onClose?: () => void;
    children: React.ReactNode;
    animationType?: 'fade' | 'slide' | 'none';
    transparent?: boolean;
    closeOnBackdrop?: boolean;
}

export function BaseModal({
    visible,
    onClose,
    children,
    animationType = 'none',
    transparent = true,
    closeOnBackdrop = true
}: BaseModalProps) {
    const { theme } = useUnistyles();
    const fadeAnim = useRef(new Animated.Value(0)).current;
    const { duration, bezier } = theme.motion;

    useEffect(() => {
        const curve = visible ? bezier.entrance : bezier.exit;
        Animated.timing(fadeAnim, {
            toValue: visible ? 1 : 0,
            duration: visible ? duration.slow : duration.base,
            easing: Easing.bezier(curve[0], curve[1], curve[2], curve[3]),
            useNativeDriver: true
        }).start();
    }, [visible, fadeAnim, duration.slow, duration.base, bezier]);

    const handleBackdropPress = () => {
        if (closeOnBackdrop && onClose) {
            onClose();
        }
    };

    return (
        <Modal
            visible={visible}
            transparent={transparent}
            animationType={animationType}
            onRequestClose={onClose}
        >
            <KeyboardAvoidingView
                style={styles.container}
                behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
                {...webEventHandlers}
            >
                {Platform.OS === 'web' ? (
                    <TouchableWithoutFeedback onPress={handleBackdropPress}>
                        <Animated.View
                            style={[
                                styles.backdrop,
                                { backgroundColor: theme.colors.scrim, opacity: fadeAnim },
                            ]}
                        />
                    </TouchableWithoutFeedback>
                ) : (
                    <AnimatedBlurBackdrop
                        blurIntensity={44}
                        dimColor={theme.colors.scrim}
                        onPress={handleBackdropPress}
                    />
                )}
                
                <Animated.View
                    style={[
                        styles.content,
                        {
                            opacity: fadeAnim,
                            transform: [{
                                translateY: fadeAnim.interpolate({
                                    inputRange: [0, 1],
                                    outputRange: [SHEET_RISE, 0]
                                })
                            }]
                        }
                    ]}
                >
                    {children}
                </Animated.View>
            </KeyboardAvoidingView>
        </Modal>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        // On web, ensure modal can receive pointer events when body has pointer-events: none
        ...Platform.select({ web: { pointerEvents: 'auto' as const } })
    },
    backdrop: {
        ...StyleSheet.absoluteFillObject,
    },
    content: {
        zIndex: 1
    }
});
