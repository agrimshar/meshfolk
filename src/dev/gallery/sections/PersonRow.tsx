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
      <Sample label="Search result: already connected">
        <View>
          <PersonRow
            first
            leading={<Avatar face={1} />}
            title="Sam"
            subtitle={formatTagLine(['fundraising', 'startups'])}
            trailing={<Button label="Message" variant="outline" size="sm" accessibilityLabel="Message Sam" onPress={noop} />}
          />
          <PersonRow
            leading={<Avatar face={2} weakTie />}
            title="Priya"
            subtitle="Introduced by Sam"
            subtitleLines={2}
            trailing={<Button label="Message" variant="outline" size="sm" accessibilityLabel="Message Priya" onPress={noop} />}
          />
        </View>
      </Sample>
      <Sample label="People who open: my private line, and what tells two of one name apart">
        <View>
          <PersonRow
            first
            leading={<Avatar face={3} />}
            title="Dev"
            subtitle={formatTagLine(['fundraising', 'startups'])}
            aside={{ text: 'Design Night, by the coffee', mine: true }}
            trailing="chevron"
            onPress={noop}
          />
          <PersonRow
            leading={<Avatar face={5} />}
            title="Dev"
            subtitle={formatTagLine(['fundraising'])}
            aside={{ text: 'Met in October', mine: false }}
            trailing="chevron"
            onPress={noop}
          />
          <PersonRow leading={<Avatar face={2} weakTie />} title="Priya" subtitle="Introduced by Sam" trailing="chevron" onPress={noop} />
        </View>
      </Sample>
      <Sample label="Chats: note, unread, time, muted, not sent">
        <View>
          <PersonRow
            first
            leading={<Avatar face={2} />}
            title="Priya and Sam"
            note="Sam introduced you"
            subtitle="Priya: Happy to. Thursday morning works, or the week after."
            time="9:41 PM"
            unread
            onPress={noop}
          />
          <PersonRow leading={<Avatar face={3} />} title="Dev" subtitle="See you at the demo." time="Tue" muted onPress={noop} />
          <PersonRow
            leading={<Avatar face={5} />}
            title="Maya"
            subtitle="Maya: Sent you the deck."
            time="12 Dec"
            unread
            muted
            onPress={noop}
          />
          <PersonRow leading={<Avatar face={1} />} title="Sam" subtitle="You: Thank you" time="3 Dec" onPress={noop} />
          <PersonRow leading={<Avatar face={1} />} title="Sam" subtitle="Not sent: I am bringing the deck." subtitleTone="danger" time="9:41 PM" onPress={noop} />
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
