import { useState } from 'react';
import { View } from 'react-native';

import { Avatar, Button, PersonRow, Text, TimedStatus } from '@/components';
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
            accessibilityLabel="Dev knows 2 people who can help. Ask for an introduction."
          />
          <PersonRow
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
      <Sample label="wrapTrailing: a long pill moves under the text when the row is narrow (F24; narrow the window to 320)">
        <View style={{ maxWidth: 240 }}>
          <PersonRow
            first
            wrapTrailing
            leading={<Avatar face={1} />}
            title="Sam"
            subtitle="2 people can help"
            subtitleOneLine={false}
            trailing={<Button label="Ask again at 12:40" size="sm" disabled onPress={noop} />}
            accessibilityLabel="Sam knows 2 people who can help. Ask for an introduction."
          />
        </View>
      </Sample>
      <Sample label="stackOnNarrow: request rows put the time and status under the text below 375 wide (F25, F27; narrow the window to 320)">
        <View>
          <PersonRow
            first
            leading={<Avatar face={1} />}
            title="You asked Sam"
            subtitle="Someone who knows fundraising"
            subtitleLines={2}
            trailing={<TimedStatus status="waiting" time="9:41" />}
            stackOnNarrow
            onPress={noop}
          />
          <PersonRow
            leading={<Avatar face={0} />}
            title="You vouched for Agrim"
            subtitle="Priya: Waiting. Ravi: Closed."
            subtitleOneLine={false}
            trailing={<TimedStatus status="waiting" time="Tue" />}
            stackOnNarrow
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
      <Sample label="Chats: note, unread, time, muted, not sent">
        <View>
          <PersonRow
            first
            leading={<Avatar face={2} />}
            title="Priya and Sam"
            note="Sam introduced you"
            subtitle="Priya: Happy to. Thursday morning works, or the week after."
            subtitleOneLine
            time="9:41 PM"
            unread
            onPress={noop}
          />
          <PersonRow leading={<Avatar face={3} />} title="Dev" subtitle="See you at the demo." subtitleOneLine time="Tue" muted onPress={noop} />
          <PersonRow
            leading={<Avatar face={5} />}
            title="Maya"
            subtitle="Maya: Sent you the deck."
            subtitleOneLine
            time="12 Dec"
            unread
            muted
            onPress={noop}
          />
          <PersonRow leading={<Avatar face={1} />} title="Sam" subtitle="You: Thank you" subtitleOneLine time="3 Dec" onPress={noop} />
          <PersonRow leading={<Avatar face={1} />} title="Sam" subtitle="Not sent: I am bringing the deck." subtitleOneLine subtitleTone="danger" time="9:41 PM" onPress={noop} />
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
