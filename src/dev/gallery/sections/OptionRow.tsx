import { useState } from 'react';
import { View } from 'react-native';

import { OptionGroup } from '@/components';
import { useTheme } from '@/theme';

import { defineSection } from '../types';
import { Sample } from '../ui';

function OptionRowSection() {
  const { space } = useTheme();
  const [length, setLength] = useState<'day' | 'week' | 'until'>('week');
  const [scheme, setScheme] = useState<'system' | 'light' | null>(null);
  const [reason, setReason] = useState<'spam' | 'other' | null>(null);
  const [mode, setMode] = useState<'mine' | 'both'>('mine');
  return (
    <View style={{ gap: space[6] }}>
      <Sample label="One picked, one that cannot be">
        <OptionGroup
          accessibilityLabel="How long do you want to rest?"
          value={length}
          onChange={setLength}
          options={[
            { key: 'day', label: 'Until tomorrow' },
            { key: 'week', label: 'For a week', description: 'New asks wait. People see that you answer later, not why.' },
            { key: 'until', label: 'Until a day you pick', description: 'Finish your profile first.', disabled: true },
          ]}
        />
      </Sample>
      <Sample label="None picked yet">
        <OptionGroup
          accessibilityLabel="Appearance"
          value={scheme}
          onChange={setScheme}
          options={[
            { key: 'system', label: 'Same as this phone' },
            { key: 'light', label: 'Always light' },
          ]}
        />
      </Sample>
      <Sample label="rows: Report, none picked yet">
        <OptionGroup
          look="rows"
          accessibilityLabel="What is wrong?"
          value={reason}
          onChange={setReason}
          options={[
            { key: 'spam', label: 'Spam or a scam' },
            { key: 'other', label: 'Something else' },
          ]}
        />
      </Sample>
      <Sample label="rows with a second line: Remove from network">
        <OptionGroup
          look="rows"
          accessibilityLabel="Remove Sam?"
          value={mode}
          onChange={setMode}
          options={[
            { key: 'mine', label: 'Only from my network', description: 'You stop seeing Sam. Sam still sees you and can message you.' },
            {
              key: 'both',
              label: 'For both of us',
              description: "You leave each other's networks. Sam isn't told, but you'll be gone from theirs. Scan in person to reconnect.",
            },
          ]}
        />
      </Sample>
    </View>
  );
}

export default defineSection({ title: 'OptionRow', file: 'src/components/OptionRow.tsx', status: 'built', order: 29, Component: OptionRowSection });
