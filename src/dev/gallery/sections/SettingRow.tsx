import { View } from 'react-native';

import { icons, SettingRow } from '@/components';

import { defineSection } from '../types';

function SettingRowSection() {
  return (
    <View>
      <SettingRow label="Signed in with Apple" caption="Use the same method on every device" />
      <SettingRow label="Sign out" icon={icons.signOut} onPress={() => {}} />
      <SettingRow label="Delete account" inset onPress={() => {}} />
    </View>
  );
}

export default defineSection({ title: 'SettingRow', file: 'src/components/SettingRow.tsx', status: 'built', order: 43, Component: SettingRowSection });
