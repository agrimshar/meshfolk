import { Text } from '@/components';

import { defineSection } from '../types';

function ScreenSection() {
  return (
    <Text variant="bodySmall" color="onSurfaceVariant">
      The ground of every route (safe areas, frame padding, status bar, camera ground). See any placeholder route; the camera
      chrome is at /meet/scan.
    </Text>
  );
}

export default defineSection({ title: 'Screen', file: 'src/components/Screen.tsx, useFrameInsets.ts', status: 'built', order: 16, Component: ScreenSection });
