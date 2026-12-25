import { View } from 'react-native';

import { ChipRow, SuggestionChip } from '@/components';

import { defineSection } from '../types';
import { Sample } from '../ui';

const noop = () => {};

function SuggestionChipSection() {
  return (
    <View style={{ gap: 20 }}>
      <Sample label="example asks (Network search panel)">
        <ChipRow>
          <SuggestionChip label="Someone who knows fundraising" onPress={noop} />
          <SuggestionChip label="Feedback on a design" onPress={noop} />
          <SuggestionChip label="Help moving apartments" onPress={noop} />
        </ChipRow>
      </Sample>
      <Sample label="suggested asks in the Ask popup (fixes F23); the last one has wrap={false}">
        <View style={{ gap: 8 }}>
          <SuggestionChip label="Someone who has raised a seed round from angels in Europe" onPress={noop} />
          <SuggestionChip label="Feedback on my pitch deck" onPress={noop} />
          <SuggestionChip wrap={false} label="Someone who has raised a seed round from angels in Europe" onPress={noop} />
        </View>
      </Sample>
    </View>
  );
}

export default defineSection({
  title: 'SuggestionChip',
  file: 'src/components/SuggestionChip.tsx',
  status: 'built',
  order: 37.3,
  Component: SuggestionChipSection,
});
