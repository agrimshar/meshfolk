import { View } from 'react-native';

import { Button, icons, SuggestionChip } from '@/components';
import { useTheme } from '@/theme';

import type { ChatModel } from './hooks';

/**
 * The first words of a new chat (not drawn), under the newest message and on my side of the thread:
 * up to two openers, and one wave.
 *
 * An opener goes into the composer to be read and changed; it is never sent from here. The wave
 * sends "👋 Hi Priya" at once, so it is a button that says what it does. All of it goes as soon as
 * something is in the composer or I have written.
 */
export function ChatStarters({ starters }: { starters: NonNullable<ChatModel['starters']> }) {
  const { space } = useTheme();
  const { openers, wave, fill, sendWave } = starters;
  return (
    <View style={{ alignItems: 'flex-end', gap: space[3], paddingTop: space[6], paddingLeft: space[8] }}>
      {openers.map((opener) => (
        // A chip starts at the left of its own box, so the box is as wide as its words.
        <View key={opener} style={{ maxWidth: '100%' }}>
          <SuggestionChip label={opener} onPress={() => fill(opener)} />
        </View>
      ))}
      {wave ? <Button label={wave.label} icon={icons.wave} variant="outline" size="sm" onPress={sendWave} style={{ alignSelf: 'flex-end' }} /> : null}
    </View>
  );
}
