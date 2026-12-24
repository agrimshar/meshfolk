import { useState } from 'react';
import { ScrollView, View } from 'react-native';

import { Button, heading, Icon, icons, Text, Touchable } from '@/components';
import { useFontScale, useTheme } from '@/theme';

import { useFade } from './fade';
import { FadesIn } from './FadesIn';
import { useKeptToast, type NetworkModel } from './hooks';
import { WriteDownPopup } from './popups/WriteDownPopup';

/**
 * Under the map before I have met anyone: whom the empty place on it is for, that anybody I know
 * will do, and my code. Quietly, an ask that can already wait for the people I will meet; once I
 * keep one its own words stand there, and open them all.
 *
 * It stands at the foot of the screen, `bottom` px of which something else covers, and says how high
 * it is (`onHeight`): the map has the rest. It takes `most` px at most. Where that is little, on a
 * short phone or at large text, it says less and stands closer, and leaves the quiet part to a `card`
 * that lies over its foot; where it is least, my code comes right after the title. The rest scrolls.
 * When the first person comes it fades out.
 */
export function FirstPerson({
  net,
  bottom,
  most,
  card,
  onHeight,
}: {
  net: NetworkModel;
  bottom: number;
  most: number;
  card: boolean;
  onHeight: (height: number) => void;
}) {
  const { space, radius } = useTheme();
  const { exiting } = useFade();
  const { empty } = net.copy;
  const [writing, setWriting] = useState(false);
  const sayKept = useKeptToast();
  const room = (most - bottom) / useFontScale();
  const tight = room < TIGHT;
  const least = room < LEAST;
  const body = (
    <Text variant="emptyBody" color="onSurfaceVariant" align="center" style={{ marginTop: least ? space[4] : tight ? space[1] : space[2], maxWidth: BODY_WIDTH }}>
      {tight ? empty.bodyShort : empty.body}
    </Text>
  );
  return (
    <FadesIn
      exiting={exiting}
      onLayout={(e) => {
        // A covered screen reports 0 on the web.
        if (e.nativeEvent.layout.height > 0) onHeight(Math.round(e.nativeEvent.layout.height));
      }}
      style={{ position: 'absolute', left: 0, right: 0, bottom: 0, maxHeight: most, zIndex: 1 }}
    >
      <ScrollView
        alwaysBounceVertical={false}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ alignItems: 'center', paddingHorizontal: tight ? space[4] : space[6], paddingBottom: bottom }}
      >
        <Text variant="screenTitle" align="center" {...heading(2)}>
          {empty.title}
        </Text>
        {least ? null : body}
        <Button label={empty.showCode} onPress={net.showCode} style={{ alignSelf: 'center', marginTop: tight ? space[4] : space[6] }} />
        {least ? body : null}
        {tight && card ? null : net.openKept && net.keptWords ? (
          <Touchable
            onPress={net.openKept}
            accessibilityLabel={`${empty.kept}: ${net.keptWords}`}
            style={{ marginTop: tight ? 0 : space[2], maxWidth: '100%', alignItems: 'center', paddingVertical: space[2], paddingHorizontal: space[4], borderRadius: radius.md }}
          >
            <Text variant="caption" color="onSurfaceVariant">
              {empty.kept}
            </Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', maxWidth: '100%' }}>
              <Text variant="label" numberOfLines={1} style={{ flexShrink: 1 }}>
                {net.keptWords}
              </Text>
              <Icon icon={icons.rowChevron} size="sm" color="onSurfaceVariant" />
            </View>
          </Touchable>
        ) : (
          <Button
            label={empty.write}
            variant="text"
            onPress={() => setWriting(true)}
            style={{ alignSelf: 'center', marginTop: tight ? space[1] : space[2], paddingHorizontal: space[2] }}
          />
        )}
      </ScrollView>
      <WriteDownPopup visible={writing} onClose={() => setWriting(false)} onKept={sayKept} />
    </FadesIn>
  );
}

/** As under every empty state (EmptyState). */
const BODY_WIDTH = 300;
/** All the words as they are written take this many px at normal text size; under it they are fewer. */
const TIGHT = 280;
/** Just a title and a button. */
const LEAST = 150;
