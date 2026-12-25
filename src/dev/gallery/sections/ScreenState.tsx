import { useState } from 'react';
import { View } from 'react-native';

import { ScreenState } from '@/components';

import { defineSection } from '../types';
import { Frame, Sample } from '../ui';

const noop = () => {};

/** Offline it says so and has no "Try again"; back online it tries once by itself. */
function Failed() {
  const [tries, setTries] = useState(0);
  return (
    <Sample label={`error, the hook's line and a retry. Tried again: ${tries}`}>
      <Frame height={420}>
        <ScreenState state="error" message="Something went wrong. Try again." onRetry={() => setTries((n) => n + 1)} foot="none" />
      </Frame>
    </Sample>
  );
}

function ScreenStateSection() {
  return (
    <View style={{ gap: 20 }}>
      <Sample label="loading: rows, words, card, profile, chat, network">
        <View style={{ gap: 12 }}>
          {(['rows', 'words', 'card', 'profile', 'chat', 'network'] as const).map((shape) => (
            <Frame key={shape} height={260}>
              <View style={{ flex: 1, paddingHorizontal: 20, paddingTop: 16 }}>
                <ScreenState state="loading" shape={shape} foot="none" />
              </View>
            </Frame>
          ))}
        </View>
      </Sample>
      <Failed />
      <Sample label="error, no line, a retry and another way">
        <Frame height={440}>
          <ScreenState state="error" onRetry={noop} action={{ label: 'Back to Network', onPress: noop }} foot="none" />
        </Frame>
      </Sample>
      <Sample label="offline">
        <Frame height={420}>
          <ScreenState state="offline" onRetry={noop} foot="none" />
        </Frame>
      </Sample>
      <Sample label="unavailable, with a next step">
        <Frame height={420}>
          <ScreenState
            state="unavailable"
            message="This person isn't in your network."
            onBack={noop}
            foot="none"
          />
        </Frame>
      </Sample>
    </View>
  );
}

export default defineSection({ title: 'ScreenState', file: 'src/components/ScreenState.tsx', status: 'built', order: 33.1, Component: ScreenStateSection });
