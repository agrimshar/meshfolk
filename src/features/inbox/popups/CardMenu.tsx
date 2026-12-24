import { View } from 'react-native';

import { Button, icons, MenuItem, Popup } from '@/components';
import { profileMenuCopy } from '@/features/safety/model';
import { joinNames } from '@/lib/format';
import { useTheme } from '@/theme';

import type { CardPerson } from '../model';

/**
 * "More" on a request that needs my answer: Report and Block for everybody whose words are on it,
 * the one I have not met first. Neither answers the request: that is what the card's buttons are for.
 */
export function CardMenu({
  visible,
  people,
  onPick,
  onClose,
}: {
  visible: boolean;
  people: CardPerson[];
  onPick: (kind: 'report' | 'block', person: CardPerson) => void;
  onClose: () => void;
}) {
  const { space } = useTheme();
  return (
    <Popup
      visible={visible}
      onClose={onClose}
      title={joinNames(people.map((p) => p.firstName))}
      actions={<Button label="Cancel" variant="text" block onPress={onClose} />}
    >
      <View style={{ marginTop: space[3], marginBottom: space[1] }}>
        {people.map((person, i) => {
          const { report, block } = profileMenuCopy(person.firstName);
          return (
            <View key={person.id}>
              <MenuItem first={i === 0} icon={icons.report} {...report} onPress={() => onPick('report', person)} />
              <MenuItem danger icon={icons.block} label={block.label} sub={person.block?.sub ?? block.sub} onPress={() => onPick('block', person)} />
            </View>
          );
        })}
      </View>
    </Popup>
  );
}
