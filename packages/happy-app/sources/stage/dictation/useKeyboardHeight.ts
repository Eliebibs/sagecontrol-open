import * as React from 'react';
import { Keyboard, Platform } from 'react-native';

export function useLastKeyboardHeight(): number {
    const [height, setHeight] = React.useState(0);
    React.useEffect(() => {
        if (Platform.OS === 'web') return;
        const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', (e) => {
            if (e.endCoordinates.height > 0) setHeight(e.endCoordinates.height);
        });
        return () => show.remove();
    }, []);
    return height;
}
