import { Platform } from 'react-native';

export function isVoiceAvailable(): boolean {
    return Platform.OS === 'web' || Platform.OS === 'ios';
}

export const VOICE_NATIVE_PORTED = true;
