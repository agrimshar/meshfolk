// The only haptics in the app (design README, Motion and haptics):
// - light: a light impact on Vouch, Accept and Ask. Nothing else vibrates.
// - success: one success haptic when two people connect (Connected popup).
// Haptics stay on with Reduce Motion. Web has none.
import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

const enabled = Platform.OS !== 'web';

export const haptics = {
  light() {
    if (enabled) void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  },
  success() {
    if (enabled) void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  },
};
