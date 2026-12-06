import { useState } from 'react';
import { View } from 'react-native';

import { Avatar, Button, PersonRow, Text } from '@/components';
import { formatTagLine } from '@/lib/tags';

import { defineSection } from '../types';
import { Sample } from '../ui';

const noop = () => {};

function PersonRowSection() {
  const [mainPresses, setMainPresses] = useState(0);
  const [messagePresses, setMessagePresses] = useState(0);
  return (
    <View style={{ gap: 20 }}>
      <Sample label="Search result: through your connections / already connected">
        <View>
          <PersonRow
            first
            leading={<Avatar face={3} />}
            title="Dev"
            subtitle="2 people can help"
            trailing={<Button label="Ask Dev" size="sm" haptic onPress={noop} />}
            accessibilityLabel="Dev knows 2 people who can help. Ask Dev for an introduction."
          />
          <PersonRow
            leading={<Avatar face={1} />}
            title="Sam"
            subtitle={formatTagLine(['fundraising', 'startups'])}
            trailing={<Button label="Message" variant="outline" size="sm" accessibilityLabel="Message Sam" onPress={noop} />}
          />
        </View>
      </Sample>
      <Sample label="Compact request">
        <PersonRow first compact leading={<Avatar face={5} />} title="Maya asks for an intro" subtitle="1 hour ago" trailing="chevron" onPress={noop} />
      </Sample>
      <Sample label="Chats and All people">
        <View>
          <PersonRow first leading={<Avatar face={2} />} title="Priya and Sam" subtitle="Priya: Happy to. Thursday morning works." trailing="chevron" onPress={noop} />
          <PersonRow leading={<Avatar face={2} weakTie />} title="Priya" subtitle="Introduced by Sam" trailing="chevron" onPress={noop} />
        </View>
      </Sample>
      <Sample label="onPressMain: face and text press, Message is its own button (search result)">
        <View>
          <PersonRow
            first
            leading={<Avatar face={1} />}
            title="Sam"
            subtitle={formatTagLine(['fundraising', 'startups'])}
            onPressMain={() => setMainPresses((n) => n + 1)}
            trailing={
              <Button
                label="Message"
                size="sm"
                variant="outline"
                accessibilityLabel="Message Sam"
                onPress={() => setMessagePresses((n) => n + 1)}
              />
            }
          />
          <Text variant="caption" color="onSurfaceVariant" testID="person-row-presses">
            {`main presses: ${mainPresses}, Message presses: ${messagePresses}`}
          </Text>
        </View>
      </Sample>
    </View>
  );
}

export default defineSection({ title: 'PersonRow', file: 'src/components/PersonRow.tsx', status: 'built', order: 40, Component: PersonRowSection });
