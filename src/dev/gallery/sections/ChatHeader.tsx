import { View } from 'react-native';

import { ChatHeader } from '@/components';

import { defineSection } from '../types';
import { Sample } from '../ui';

function ChatHeaderSection() {
  return (
    <View style={{ gap: 20 }}>
      <Sample label="Direct (F14): the face and name open the profile; More opens the menu. Under 360 wide: 44px face, 8px gaps (narrow the window to 320)">
        <ChatHeader title="Priya" subtitle="Met in person, just now" faces={[2]} onPressTitle={() => {}} onMore={() => {}} />
      </Sample>
      <Sample label="Direct, not in my network (after a removal or a block): a plain row, More only">
        <ChatHeader title="Noor" faces={[3]} onMore={() => {}} />
      </Sample>
      <Sample label="Group. Under 360 wide: 30px faces, 8px gaps">
        <ChatHeader title="Agrim and Sam" subtitle="Intro by Sam, 3 people" faces={[0, 1]} onPressTitle={() => {}} onMore={() => {}} />
      </Sample>
      <Sample label="Group, one other member left (the others deleted their accounts)">
        <ChatHeader title="Sam" subtitle="Intro by Sam, 2 people" faces={[1]} group onPressTitle={() => {}} onMore={() => {}} />
      </Sample>
    </View>
  );
}

export default defineSection({ title: 'ChatHeader', file: 'src/components/ChatHeader.tsx', status: 'built', order: 51, Component: ChatHeaderSection });
