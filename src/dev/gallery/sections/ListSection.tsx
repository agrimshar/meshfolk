import { useState } from 'react';
import { View } from 'react-native';

import { Avatar, icons, ListRow, ListSection } from '@/components';
import { useTheme } from '@/theme';

import { defineSection } from '../types';
import { Sample } from '../ui';

function ListSectionSection() {
  const { space } = useTheme();
  const [messages, setMessages] = useState(true);
  const [requests, setRequests] = useState(false);
  const [showGone, setShowGone] = useState(true);
  return (
    <View style={{ gap: space[6] }}>
      <Sample label="Switches, a value, a footer">
        <ListSection title="Notifications" footer="A lock screen never shows a name.">
          <ListRow icon={icons.message} label="Messages" on={messages} onChange={setMessages} />
          <ListRow icon={icons.unmute} label="Asks and introductions" sub="When someone needs an answer from you" on={requests} onChange={setRequests} />
          <ListRow icon={icons.appearanceDark} label="Take a break" value="Until Dec 28" chevron onPress={() => {}} />
        </ListSection>
      </Sample>
      <Sample label="Rows that open, act, and only say; danger last">
        <ListSection title="Account">
          <ListRow icon={icons.viewProfile} label="Signed in with email" sub="Use the same method on every device" />
          <ListRow icon={icons.block} label="Blocked" value="2" chevron onPress={() => {}} />
          <ListRow icon={icons.signOut} label="Sign out" onPress={() => {}} />
          <ListRow icon={icons.deleteAccount} label="Delete account" danger onPress={() => {}} />
        </ListSection>
      </Sample>
      <Sample label="Disabled, with the reason">
        <ListSection>
          <ListRow icon={icons.message} label="Messages" sub="Notifications are off in your phone's settings" on={false} onChange={() => {}} disabled />
          <ListRow label="Take a break" sub="Pause all of these for a while" disabled onPress={() => {}} />
        </ListSection>
      </Sample>
      <Sample label="People, no icons, a row that comes and goes">
        <ListSection title="Blocked">
          {showGone ? <ListRow leading={<Avatar face={3} size="sm" />} label="Sam" onPress={() => setShowGone(false)} /> : null}
          <ListRow leading={<Avatar face={7} size="sm" />} label="Priya" onPress={() => setShowGone(true)} />
        </ListSection>
      </Sample>
      <Sample label="Long words">
        <ListSection>
          <ListRow icon={icons.appearance} label="How the app looks" sub="Follows the phone until you choose one here, and then stays that way" value="Same as this phone" chevron onPress={() => {}} />
        </ListSection>
      </Sample>
    </View>
  );
}

export default defineSection({ title: 'ListSection', file: 'src/components/ListSection.tsx, ListRow.tsx', status: 'built', order: 44, Component: ListSectionSection });
