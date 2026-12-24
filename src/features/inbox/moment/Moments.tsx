import { View } from 'react-native';

import { Button, flapRise, JoinedFaces, Popup, usePopupSwitch } from '@/components';
import { useTheme } from '@/theme';

import { momentCopy, type Moment } from './model';
import { useMoment } from './useMoment';

/**
 * The moment an introduction opens: two faces, the thread drawing itself from one to the other,
 * "Sam introduced you to Priya", and the way into the chat. Sam gets his: "Priya said yes. You
 * introduced them." Somebody nobody could see before (`covered`) comes out from under the paper as the
 * thread arrives. Mounted once, beside the tabs (app/(tabs)/_layout.tsx).
 */
export function Moments() {
  const m = useMoment();
  const { mounted, visible } = usePopupSwitch(m.moment, (moment: Moment) => moment.key);
  if (!mounted) return null;
  return <MomentPopup key={mounted.key} moment={mounted} myFace={m.myFace} visible={visible} onOpen={m.open} onClose={m.close} />;
}

type MomentPopupProps = { moment: Moment; myFace: number; visible: boolean; onOpen: () => void; onClose: () => void };

export function MomentPopup({ moment, myFace, visible, onOpen, onClose }: MomentPopupProps) {
  const theme = useTheme();
  const first = moment.first === 'me' ? { face: myFace, name: 'You' } : { face: moment.first.face, name: moment.first.firstName };
  return (
    <Popup
      visible={visible}
      onClose={onClose}
      title={moment.title}
      titleSize="lg"
      entrance="celebrate"
      header={
        <View style={{ alignItems: 'center', marginTop: moment.covered ? flapRise('lg') : theme.space[4], marginBottom: theme.space[5] }}>
          <JoinedFaces
            first={first}
            second={{ face: moment.second.face, name: moment.second.firstName }}
            seed={moment.key}
            names
            draw
            uncover={moment.covered}
            // Once the card has arrived.
            drawDelay={theme.motion.durations.standard}
          />
        </View>
      }
      actions={<Button label={momentCopy.open} block onPress={onOpen} />}
    >
      <View style={{ height: theme.space[6] }} />
    </Popup>
  );
}
