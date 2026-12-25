import { View } from 'react-native';

import { icons, MenuItem } from '@/components';

import { defineSection } from '../types';

const noop = () => {};

function MenuItemSection() {
  return (
    <View>
      <MenuItem first icon={icons.viewProfile} label="View Agrim's profile" onPress={noop} />
      <MenuItem icon={icons.report} label="Report Sam" sub="Only the meshfolk team sees a report." onPress={noop} />
      <MenuItem icon={icons.block} label="Block Sam" sub="Sam leaves your network and can't reach you." danger onPress={noop} />
      <MenuItem icon={icons.mute} label="Mute" sub="No notifications from this chat." onPress={noop} />
      <MenuItem icon={icons.report} label="Report Wolfeschlegelsteinhausenbergerdorffmeyer" sub="A long name breaks inside its row." onPress={noop} />
      <MenuItem icon={icons.leaveChat} label="Leave chat" sub="The others see that you left. You can't rejoin." danger onPress={noop} />
    </View>
  );
}

export default defineSection({ title: 'MenuItem', file: 'src/components/MenuItem.tsx', status: 'built', order: 42, Component: MenuItemSection });
