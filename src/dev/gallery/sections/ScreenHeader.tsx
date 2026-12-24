import { View } from 'react-native';

import { ScreenHeader } from '@/components';

import { defineSection } from '../types';
import { Sample } from '../ui';

function ScreenHeaderSection() {
  return (
    <View style={{ gap: 20 }}>
      <Sample label="title (Inbox)">
        <ScreenHeader kind="title" title="Inbox" />
      </Sample>
      <Sample label="back-title (All people)">
        <ScreenHeader kind="back-title" title="All people" titleVariant="title" backLabel="Back to Network" />
      </Sample>
      <Sample label="back-title, a long title: Back stays where it is">
        <ScreenHeader kind="back-title" title="Who do you want to introduce?" titleVariant="screenTitle" backLabel="Back" />
      </Sample>
      <Sample label="topbar (Your profile)">
        <ScreenHeader kind="topbar" title="Your profile" />
      </Sample>
    </View>
  );
}

export default defineSection({ title: 'ScreenHeader', file: 'src/components/ScreenHeader.tsx', status: 'built', order: 30, Component: ScreenHeaderSection });
