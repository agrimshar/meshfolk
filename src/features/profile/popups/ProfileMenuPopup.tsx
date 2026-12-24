import { View } from 'react-native';

import { Button, icons, MenuItem, Popup } from '@/components';
import { useTheme } from '@/theme';

import type { PersonPageModel } from '../usePerson';

export type ProfileMenuPopupProps = {
  visible: boolean;
  menu: PersonPageModel['menu'];
  onClose: () => void;
};

/**
 * The menu behind More on a Connection profile (38-ProfileMenu). Titled with the
 * person's first name; 12px below the title (.mf-menu), in this order (fixes F20):
 * "Remove from network" (icons.removeConnection, normal colour, "Quietly, without
 * blocking."), "Report Sam", "Block Sam" (danger); then "Cancel" as a text button 4px
 * below. Each item hands over to its own popup (Remove, Report 39, Block 40): this one
 * leaves first, then the next one arrives (usePopupSwitch on the screen).
 */
export function ProfileMenuPopup({ visible, menu, onClose }: ProfileMenuPopupProps) {
  const theme = useTheme();
  return (
    <Popup visible={visible} onClose={onClose} title={menu.title}>
      <View style={{ marginTop: theme.space[3] }}>
        <MenuItem
          first
          icon={icons.removeConnection}
          label={menu.remove.label}
          sub={menu.remove.sub}
          onPress={menu.openRemove}
        />
        <MenuItem icon={icons.report} label={menu.report.label} sub={menu.report.sub} onPress={menu.openReport} />
        <MenuItem danger icon={icons.block} label={menu.block.label} sub={menu.block.sub} onPress={menu.openBlock} />
      </View>
      <View style={{ marginTop: theme.space[1] }}>
        <Button label={menu.cancel} variant="text" block onPress={onClose} />
      </View>
    </Popup>
  );
}
