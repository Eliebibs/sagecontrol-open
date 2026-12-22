import { Platform, Linking } from 'react-native';
import { Modal } from '@/modal';
import { AudioModule } from 'expo-audio';
import { isTauri } from './isTauri';

export interface MicrophonePermissionResult {
  granted: boolean;
  canAskAgain?: boolean;
  failure?: 'permission-denied' | 'no-device' | 'unavailable';
}

const NO_DEVICE_ERROR_NAMES = new Set(['NotFoundError', 'DevicesNotFoundError', 'OverconstrainedError']);

function webMicrophoneFailure(error: unknown): MicrophonePermissionResult['failure'] {
  if (!error || typeof error !== 'object' || !('name' in error) || typeof error.name !== 'string') {
    return 'unavailable';
  }

  if (NO_DEVICE_ERROR_NAMES.has(error.name)) {
    return 'no-device';
  }
  if (error.name === 'NotAllowedError' || error.name === 'SecurityError') {
    return 'permission-denied';
  }
  return 'unavailable';
}

/**
 * CRITICAL: Request microphone permissions BEFORE starting any audio session
 * Without this, first voice session WILL fail on iOS/Android
 *
 * Uses expo-audio (SDK 52+) - expo-av is deprecated
 */
export async function requestMicrophonePermission(): Promise<MicrophonePermissionResult> {
  try {
    if (Platform.OS === 'web') {
      if (isTauri()) {
        const { invoke } = await import('@tauri-apps/api/core');
        const granted = await invoke<boolean>('request_microphone_access');
        if (!granted) {
          return { granted: false, canAskAgain: false, failure: 'permission-denied' };
        }
      }

      // Web: Use navigator.mediaDevices API
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        // Important: Stop the stream immediately after getting permission
        stream.getTracks().forEach(track => track.stop());
        return { granted: true };
      } catch (error: unknown) {
        // User denied permission or browser doesn't support getUserMedia
        console.error('Web microphone permission denied:', error);
        const failure = webMicrophoneFailure(error);
        return {
          granted: false,
          canAskAgain: failure !== 'permission-denied',
          failure,
        };
      }
    } else {
      // iOS and Android: Use expo-audio (SDK 52+)
      const result = await AudioModule.requestRecordingPermissionsAsync();

      if (result.granted) {
        // Configure audio mode for recording
        await AudioModule.setAudioModeAsync({
          allowsRecording: true,
          playsInSilentMode: true,
        });

        return { granted: true, canAskAgain: result.canAskAgain };
      }

      return { granted: false, canAskAgain: result.canAskAgain };
    }
  } catch (error) {
    console.error('Error requesting microphone permission:', error);
    return { granted: false };
  }
}

/**
 * Check current microphone permission status without prompting
 */
export async function checkMicrophonePermission(): Promise<MicrophonePermissionResult> {
  try {
    if (Platform.OS === 'web') {
      // Web: Check permission status if available
      if ('permissions' in navigator && 'query' in navigator.permissions) {
        try {
          const result = await navigator.permissions.query({ name: 'microphone' as PermissionName });
          return { granted: result.state === 'granted' };
        } catch {
          // Permission API not supported or microphone permission not queryable
          // We'll have to request to know
          return { granted: false, canAskAgain: true };
        }
      }
      return { granted: false, canAskAgain: true };
    } else {
      // iOS and Android: Use expo-audio (SDK 52+)
      const result = await AudioModule.getRecordingPermissionsAsync();
      return { granted: result.granted, canAskAgain: result.canAskAgain };
    }
  } catch (error) {
    console.error('Error checking microphone permission:', error);
    return { granted: false };
  }
}

/**
 * Show appropriate error message when permission is denied
 */
export function showMicrophonePermissionDeniedAlert(
  canAskAgain: boolean = false,
  failure: MicrophonePermissionResult['failure'] = 'permission-denied',
) {
  const title = 'Microphone Access Required';
  const message = canAskAgain
    ? 'sageControl needs access to your microphone for voice chat. Please grant permission when prompted.'
    : 'sageControl needs access to your microphone for voice chat. Please enable microphone access in your device settings.';

  if (Platform.OS === 'web' && isTauri()) {
    if (failure === 'no-device') {
      Modal.alert(
        'No Microphone Found',
        'Connect a microphone or select an input in System Settings → Sound → Input, then try again.',
        [{ text: 'OK' }]
      );
      return;
    }

    Modal.alert(
      title,
      'Open System Settings → Privacy & Security → Microphone and enable sageControl. If sageControl is not listed, quit and reopen the app so it can request access.',
      [{ text: 'OK' }]
    );
  } else if (Platform.OS === 'web') {
    Modal.alert(
      title,
      'Please allow microphone access in your browser settings. You may need to click the lock icon in the address bar and enable microphone permission for this site.',
      [{ text: 'OK' }]
    );
  } else {
    Modal.alert(title, message, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Open Settings',
        onPress: () => {
          // Opens app settings on iOS/Android
          Linking.openSettings();
        }
      }
    ]);
  }
}
