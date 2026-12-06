import { View } from 'react-native';

import { RequestCard } from '@/components';

import { defineSection } from '../types';
import { Sample } from '../ui';

const noop = () => {};

function RequestCardSection() {
  return (
    <View style={{ gap: 20 }}>
      <Sample label="target (Priya)">
        <RequestCard
          role="target"
          mutual={{ id: 'sam', firstName: 'Sam', face: 1 }}
          requester={{ firstName: 'Agrim' }}
          ask="Hi Sam, I am looking for someone who has raised a seed round. Would you introduce me to someone you trust?"
          note="Agrim is sharp and easy to work with. Worth twenty minutes."
          sentAgo="2 min ago"
          onAccept={noop}
          onIgnore={noop}
        />
      </Sample>
      <Sample label="mutual (Sam)">
        <RequestCard
          role="mutual"
          requester={{ id: 'agrim', firstName: 'Agrim', face: 0 }}
          ask="Hi Sam, I am looking for someone who has raised a seed round. Would you introduce me to someone you trust?"
          candidates={[
            { id: 'priya', firstName: 'Priya', face: 2, tags: ['fundraising', 'angel-investing'] },
            { id: 'jun', firstName: 'Jun', face: 6, tags: ['startups'] },
          ]}
          onVouch={noop}
          onPass={noop}
        />
      </Sample>
    </View>
  );
}

export default defineSection({ title: 'RequestCard', file: 'src/components/RequestCard.tsx', status: 'built', order: 45, Component: RequestCardSection });
