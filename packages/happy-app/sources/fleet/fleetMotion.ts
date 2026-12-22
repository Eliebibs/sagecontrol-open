import { Easing, FadeIn, FadeOut, LinearTransition } from 'react-native-reanimated';
import { orbitMotion } from '@/orbit/tokens';

const [x1, y1, x2, y2] = orbitMotion.bezier.move;
const moveEase = Easing.bezier(x1, y1, x2, y2);

export const fleetLayout = LinearTransition.duration(orbitMotion.duration.move).easing(moveEase);
export const fleetEnter = FadeIn.duration(orbitMotion.duration.move);
export const fleetExit = FadeOut.duration(orbitMotion.duration.move);
export const glyphSwap = FadeIn.duration(orbitMotion.duration.tap);
