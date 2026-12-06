import { View } from 'react-native';

import { icons, SettingRow } from '@/components';

import { defineSection } from '../types';

/** The foot of Your profile after fixes F4 and F7: one 24px icon column for every row. */
function SettingRowSection() {
  return (
    <View>
      <SettingRow label="Signed in with Google" caption="Use the same method on every device" glyph="google" />
      <SettingRow label="Signed in with Apple" caption="Use the same method on every device" glyph="apple" />
      <SettingRow label="Signed in with email" caption="Use the same method on every device" icon={icons.signInEmail} />
      <SettingRow label="Blocked" icon={icons.block} value="2" chevron onPress={() => {}} />
      <SettingRow label="Sign out" icon={icons.signOut} onPress={() => {}} />
      <SettingRow label="Delete account" icon={icons.deleteAccount} danger onPress={() => {}} />
    </View>
  );
}

export default defineSection({ title: 'SettingRow', file: 'src/components/SettingRow.tsx', status: 'built', order: 43, Component: SettingRowSection });
