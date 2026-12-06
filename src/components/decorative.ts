import { Platform } from 'react-native';

/**
 * Props that hide a drawing (an <Svg> from react-native-svg or a Lucide icon) from
 * screen readers. react-native-svg passes props straight to the DOM on web, so web gets
 * `aria-hidden` and native gets the React Native props. Spread it: <Svg {...decorativeSvg} />.
 *
 * Web gets no `focusable: false`: react-native-web turns it into tabindex="-1", which makes
 * the drawing take focus on a press (with the browser's own focus ring) in place of the
 * control that holds it. An <svg> with no tabindex cannot take focus at all.
 */
export const decorativeSvg: object =
  Platform.OS === 'web'
    ? { 'aria-hidden': true }
    : { accessible: false, importantForAccessibility: 'no-hide-descendants' };
