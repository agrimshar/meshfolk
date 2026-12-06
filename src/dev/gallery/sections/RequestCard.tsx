import { useState } from 'react';
import { View } from 'react-native';

import { RequestCard } from '@/components';

import { defineSection } from '../types';
import { Sample } from '../ui';

const noop = () => {};

const CANDIDATES = [
  { id: 'priya', firstName: 'Priya', face: 2, tags: ['fundraising', 'angel-investing'] },
  { id: 'jun', firstName: 'Jun', face: 6, tags: ['startups'] },
  { id: 'dev', firstName: 'Dev', face: 4, tags: ['ml-hiring'] },
  { id: 'leo', firstName: 'Leo', face: 5, tags: ['product-design'] },
];

/** The mutual's card with live toggles (fixes F26): the 4th pick is refused here as the hook refuses it. */
function MutualSample({ initial }: { initial: string[] }) {
  const [picked, setPicked] = useState<string[]>(initial);
  const toggle = (id: string) =>
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length < 3 ? [...p, id] : p));
  return (
    <RequestCard
      role="mutual"
      requester={{ id: 'agrim', firstName: 'Agrim', face: 0 }}
      ask="Hi Sam, I am looking for someone who has raised a seed round. Would you introduce me to someone you trust?"
      candidates={CANDIDATES}
      picked={picked}
      onToggle={toggle}
      vouchLabel={picked.length > 1 ? `Vouch for Agrim (${picked.length})` : 'Vouch for Agrim'}
      onVouch={noop}
      onPass={noop}
    />
  );
}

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
      <Sample label="mutual (Sam), nobody picked: Vouch for Agrim disabled">
        <MutualSample initial={[]} />
      </Sample>
      <Sample label="mutual (Sam), two picked">
        <MutualSample initial={['priya', 'dev']} />
      </Sample>
      <Sample label="mutual (Sam), no candidates: only Pass">
        <RequestCard
          role="mutual"
          requester={{ id: 'agrim', firstName: 'Agrim', face: 0 }}
          ask="Hi Sam, could you introduce me to a patent lawyer?"
          candidates={[]}
          picked={[]}
          onToggle={noop}
          vouchLabel="Vouch for Agrim"
          onVouch={noop}
          onPass={noop}
        />
      </Sample>
    </View>
  );
}

export default defineSection({ title: 'RequestCard', file: 'src/components/RequestCard.tsx', status: 'built', order: 45, Component: RequestCardSection });
