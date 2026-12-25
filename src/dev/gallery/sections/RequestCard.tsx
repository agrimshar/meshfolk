import { View } from 'react-native';

import { RequestCard } from '@/components';

import { defineSection } from '../types';
import { Sample } from '../ui';

const noop = () => {};
const agrim = { id: 'agrim', firstName: 'Agrim', face: 0 };
const sam = { id: 'sam', firstName: 'Sam', face: 1 };
const ask = 'Hi Sam, I need someone who has raised a seed round. Could you help, or do you know someone who can?';
const mutual = {
  id: 'one',
  role: 'mutual' as const,
  title: 'Agrim asks you',
  answerBy: 'Answer by Thursday',
  ask,
  requester: agrim,
  sending: null,
  queued: null,
  onMore: noop,
  onIntroduce: noop,
  onHelp: noop,
  onPass: noop,
};
const target = {
  id: 'two',
  role: 'target' as const,
  title: 'Sam wants you to meet Agrim',
  answerBy: 'Answer by Sunday',
  ask,
  mutual: sam,
  requester: agrim,
  note: 'Agrim is sharp and easy to work with. Worth twenty minutes.',
  sending: null,
  queued: null,
  onMore: noop,
  onMeet: noop,
  onNotNow: noop,
};

function RequestCardSection() {
  return (
    <View style={{ gap: 20 }}>
      <Sample label="mutual: somebody asks me">
        <RequestCard {...mutual} />
      </Sample>
      <Sample label="mutual: I can help is on its way">
        <RequestCard {...mutual} sending="help" />
      </Sample>
      <Sample label="mutual: the answer waits for the network">
        <RequestCard {...mutual} queued="You said you can help. It sends when you're back online." />
      </Sample>
      <Sample label="target: a short note">
        <RequestCard {...target} />
      </Sample>
      <Sample label="target: a long note, long names">
        <RequestCard
          {...target}
          title="Maximiliane wants you to meet Christopher"
          mutual={{ ...sam, firstName: 'Maximiliane' }}
          requester={{ ...agrim, firstName: 'Christopher' }}
          note="Christopher and I worked on the same team for two years. He asks good questions, writes everything down, and he has the kind of patience this needs. Give him twenty minutes."
        />
      </Sample>
    </View>
  );
}

export default defineSection({ title: 'RequestCard', file: 'src/components/RequestCard.tsx', status: 'built', order: 45, Component: RequestCardSection });
