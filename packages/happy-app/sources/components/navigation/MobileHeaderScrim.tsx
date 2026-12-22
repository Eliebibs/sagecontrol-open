import * as React from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import MaskedView from '@react-native-masked-view/masked-view';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { useUnistyles } from 'react-native-unistyles';

export type MobileHeaderScrimVariant = 'subtle' | 'strong';

// Shared by headers that keep a strong material visible at rest and deepen it
// slightly as scrolling content moves underneath.
export const MOBILE_STRONG_HEADER_SCRIM_RESTING_OPACITY = 0.80;
export const MOBILE_STRONG_HEADER_SCRIM_UNDERLAP_OPACITY = 0.96;

/**
 * The shared native-phone header backdrop. A feathered blur/dim layer keeps
 * controls legible over scrolling content without turning the whole header
 * into a glass surface. The strong variant is used for the chat title, where
 * the text must stay readable without its own capsule.
 */
export function MobileHeaderScrim({ variant = 'subtle' }: { variant?: MobileHeaderScrimVariant }) {
    const { theme } = useUnistyles();
    const isStrong = variant === 'strong';
    const scrim = theme.colors.headerScrim;
    const blurMaskColors = (isStrong ? scrim.mask.strong : scrim.mask.subtle) as unknown as readonly [string, string, ...string[]];
    const dimColors = (isStrong ? scrim.strong : scrim.subtle) as unknown as readonly [string, string, ...string[]];

    return (
        <View pointerEvents="none" style={styles.fill}>
            <MaskedView
                pointerEvents="none"
                androidRenderingMode="software"
                style={styles.fill}
                maskElement={(
                    <LinearGradient
                        colors={blurMaskColors}
                        locations={isStrong ? [0, 0.20, 0.68, 1] : [0, 0.34, 0.7, 1]}
                        start={{ x: 0.5, y: 0 }}
                        end={{ x: 0.5, y: 1 }}
                        style={styles.fill}
                    />
                )}
            >
                <BlurView
                    blurMethod={Platform.OS === 'android' ? 'dimezisBlurViewSdk31Plus' : undefined}
                    blurReductionFactor={2}
                    intensity={isStrong ? 88 : 18}
                    tint={theme.dark ? 'systemUltraThinMaterialDark' : 'systemUltraThinMaterialLight'}
                    style={styles.fill}
                />
            </MaskedView>
            <LinearGradient
                pointerEvents="none"
                colors={dimColors}
                locations={isStrong ? [0, 0.34, 0.80, 1] : [0, 0.34, 0.7, 1]}
                start={{ x: 0.5, y: 0 }}
                end={{ x: 0.5, y: 1 }}
                style={styles.fill}
            />
        </View>
    );
}

const styles = StyleSheet.create({
    fill: {
        ...StyleSheet.absoluteFillObject,
    },
});
