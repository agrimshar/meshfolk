import { View } from 'react-native';

import { ChatHeader } from '@/components';

import { defineSection } from '../types';
import { Sample } from '../ui';

function ChatHeaderSection() {
  return (
    <View style={{ gap: 20 }}>
      <Sample label="Direct">
        <ChatHeader title="Priya" subtitle="Met in person, just now" faces={[2]} />
      </Sample>
      <Sample label="Group">
        <ChatHeader title="Agrim and Sam" subtitle="Intro by Sam, 3 people" faces={[0, 1]} onPressTitle={() => {}} onMore={() => {}} />
      </Sample>
      <Sample label="Group, one other member left (the others deleted their accounts)">
        <ChatHeader title="Sam" subtitle="Intro by Sam, 2 people" faces={[1]} group onPressTitle={() => {}} onMore={() => {}} />
      </Sample>
    </View>
  );
}

export default defineSection({ title: 'ChatHeader', file: 'src/components/ChatHeader.tsx', status: 'built', order: 51, Component: ChatHeaderSection });
