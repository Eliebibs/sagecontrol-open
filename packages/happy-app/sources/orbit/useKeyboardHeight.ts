import * as React from 'react';
import { Keyboard, Platform } from 'react-native';

export function useKeyboardHeight(): number {
    const [height, setHeight] = React.useState(0);
    React.useEffect(() => {
        if (Platform.OS === 'web') return;
        const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', (e) => setHeight(e.endCoordinates?.height ?? 0));
        const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setHeight(0));
        return () => { show.remove(); hide.remove(); };
    }, []);
    return height;
}
