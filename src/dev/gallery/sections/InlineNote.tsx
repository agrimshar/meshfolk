import { useState } from 'react';
import { View } from 'react-native';

import { InlineNote } from '@/components';
import { useTheme } from '@/theme';

import { defineSection } from '../types';
import { Sample } from '../ui';

const wait = () => new Promise<void>((done) => setTimeout(done, 500));

function InlineNoteSection() {
  const { space } = useTheme();
  const [first, setFirst] = useState('');
  const [second, setSecond] = useState('Design Night, by the coffee. She keeps bees on her roof and knows who fixes old radios.');
  return (
    <View style={{ gap: space[6] }}>
      <Sample label="Empty, with the place of the last note">
        <InlineNote
          value={first}
          suggestion={{ label: 'Design Night again', text: 'Design Night, ' }}
          onSave={async (text) => {
            await wait();
            setFirst(text);
          }}
        />
      </Sample>
      <Sample label="Written">
        <InlineNote
          value={second}
          onSave={async (text) => {
            await wait();
            setSecond(text);
          }}
        />
      </Sample>
      <Sample label="Kept on this device: the line stands in for Saved">
        <InlineNote value="The Tuesday run along the canal" line="Kept on this device. We'll save it online as soon as we can." onSave={wait} />
      </Sample>
      <Sample label="Saving fails: the words stay">
        <InlineNote value="At the market" onSave={() => wait().then(() => Promise.reject(new Error('offline')))} />
      </Sample>
    </View>
  );
}

export default defineSection({ title: 'InlineNote', file: 'src/components/InlineNote.tsx', status: 'built', order: 34, Component: InlineNoteSection });
