import { useEffect } from 'react';
import { View } from 'react-native';

import { Button, Figure, flapRise, JoinedFaces, Popup, Text, usePopupSwitch } from '@/components';
import { wordsVariant } from '@/features/introduce/offerModel';
import { NotePaper } from '@/features/introduce/NotePaper';
import { prepareChime } from '@/features/meet/chime';
import { useFontScale, useReducedMotion, useTheme } from '@/theme';

import { IntroducedFaces } from './IntroducedFaces';
import type { Moment } from './model';
import { useMoment, type MomentModel } from './useMoment';

/**
 * What an introduction brings, told once, over the tabs (mounted beside them, app/(tabs)/_layout.tsx):
 * - it opened: the two joined by whoever knows both, "Sam introduced you to Priya", Sam's own line and
 *   the way to say hello. Sam gets his: "Priya said yes", "You introduced them."
 * - "Sam can help": the thread from me to Sam.
 * - a thank-you, its echo: all of the words on note paper.
 */
export function Moments() {
  const m = useMoment();
  const { mounted, visible } = usePopupSwitch(m.moment, (moment: Moment) => moment.key);
  if (!mounted) return null;
  return <MomentPopup key={mounted.key} moment={mounted} visible={visible} m={m} />;
}

export type MomentPopupProps = { moment: Moment; visible: boolean; m: Omit<MomentModel, 'moment'> };

export function MomentPopup({ moment, visible, m }: MomentPopupProps) {
  const { layout, space } = useTheme();
  const largeText = useFontScale() >= layout.largeText;
  const { words, line } = moment;
  const paper = moment.kind === 'thanked';
  return (
    <Popup
      visible={visible}
      onClose={m.close}
      title={moment.title}
      titleSize="lg"
      entrance="celebrate"
      header={
        <View style={{ alignItems: 'center', marginTop: moment.covered && !moment.by ? flapRise('lg') : space[2], marginBottom: space[5] }}>
          <Picture moment={moment} m={m} />
        </View>
      }
      actions={<Button label={(largeText && moment.actionShort) || moment.action} accessibilityLabel={moment.action} block onPress={m.open} />}
    >
      {words && !paper ? (
        <View accessible style={{ marginTop: space[4] }}>
          <Text variant="label" color="onSurfaceVariant">
            {words.by}
          </Text>
          <Text variant={wordsVariant(words.text)} style={{ marginTop: space[1] }}>
            {words.text}
          </Text>
        </View>
      ) : null}
      {words && paper ? <NotePaper text={words.text} style={{ marginTop: space[4] }} /> : null}
      {line ? (
        <Text variant={paper ? 'bodySmall' : 'body'} color="onSurfaceVariant" style={{ marginTop: paper ? space[3] : space[2] }}>
          {line}
        </Text>
      ) : null}
      <View style={{ height: space[6] }} />
    </Popup>
  );
}

/** Drawn once the card is really there: not behind App lock, nor under another popup. */
function Picture({ moment, m }: Pick<MomentPopupProps, 'moment' | 'm'>) {
  const { durations } = useTheme().motion;
  const reduced = useReducedMotion();
  const faceOf = (p: Moment['first']) => (p === 'me' ? { face: m.myFace, name: 'You' } : { face: p.face, name: p.firstName });
  const { by, kind } = moment;
  useEffect(() => {
    m.shown();
    if (by) {
      prepareChime();
      return undefined;
    }
    // The thread has drawn itself, or the note lies there.
    const timer = setTimeout(m.landed, reduced ? durations.reduced : kind === 'thanked' ? durations.standard : durations.standard + durations.progress);
    return () => clearTimeout(timer);
    // Once, with its first frame.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (kind === 'thanked') return <Figure scene="letter" height={160} />;
  if (!by) return <JoinedFaces first={faceOf(moment.first)} second={faceOf(moment.second)} seed={moment.key} names draw drawDelay={durations.standard} />;
  return (
    <IntroducedFaces
      first={faceOf(moment.first)}
      second={faceOf(moment.second)}
      by={faceOf(by).face}
      seed={moment.key}
      covered={moment.covered}
      ties
      onTied={m.landed}
    />
  );
}
