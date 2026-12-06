import { View } from 'react-native';

import { ScreenHeader } from '@/components';

import { defineSection } from '../types';
import { Sample } from '../ui';

const noop = () => {};

function ScreenHeaderSection() {
  return (
    <View style={{ gap: 20 }}>
      <Sample label="title (Inbox)">
        <ScreenHeader kind="title" title="Inbox" />
      </Sample>
      <Sample label="back-title (All people)">
        <ScreenHeader kind="back-title" title="All people" titleVariant="title" backLabel="Back to Network" />
      </Sample>
      <Sample label="back-step (onboarding)">
        <ScreenHeader kind="back-step" step="Step 2 of 3" />
      </Sample>
      <Sample label="back-more (Connection profile)">
        <ScreenHeader kind="back-more" onMore={noop} />
      </Sample>
      <Sample label="topbar (Your profile)">
        <ScreenHeader kind="topbar" title="Your profile" />
      </Sample>
      <Sample label="close-camera (Scan)">
        <ScreenHeader kind="close-camera" onClose={noop} />
      </Sample>
    </View>
  );
}

export default defineSection({ title: 'ScreenHeader', file: 'src/components/ScreenHeader.tsx', status: 'built', order: 30, Component: ScreenHeaderSection });
