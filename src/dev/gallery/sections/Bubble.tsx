import { View } from 'react-native';

import { Bubble } from '@/components';

import { defineSection } from '../types';
import { Sample } from '../ui';

function BubbleSection() {
  return (
    <View style={{ gap: 20 }}>
      <Sample label="mine, theirs (direct chat)" style={{ gap: 8 }}>
        <Bubble kind="mine" text="Hey Sam, could you look over our landing page this week?" />
        <Bubble kind="theirs" text="Sure. Send it over." />
      </Sample>
      <Sample label="intro, mine, card (group chat)" style={{ gap: 8 }}>
        <Bubble
          kind="intro"
          senderName="Sam"
          senderFace={1}
          text="Priya, meet Agrim. He is raising a seed round. Agrim is sharp and easy to work with. Worth twenty minutes."
        />
        <Bubble kind="mine" text="Thanks Sam. Priya, would you have twenty minutes this week?" />
        <Bubble kind="card" senderName="Priya" text="Happy to. Thursday morning works." />
      </Sample>
      <Sample label="sender line opens their profile (group chat, fixes F14)" style={{ gap: 8 }}>
        <Bubble
          kind="card"
          senderName="Priya"
          senderFace={2}
          text="Happy to. Thursday morning works."
          onPressSender={() => {}}
          senderLabel="View Priya's profile"
        />
      </Sample>
      <Sample label="failed">
        <Bubble kind="mine" failed text="Here it is. The hero is the part I am least sure about." />
      </Sample>
    </View>
  );
}

export default defineSection({ title: 'Bubble', file: 'src/components/Bubble.tsx', status: 'built', order: 50, Component: BubbleSection });
