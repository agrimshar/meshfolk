import { View } from 'react-native';

import { Bubble } from '@/components';

import { defineSection } from '../types';
import { Sample } from '../ui';

function BubbleSection() {
  return (
    <View style={{ gap: 20 }}>
      <Sample label="mine, theirs (direct chat)" style={{ gap: 8 }}>
        <Bubble kind="mine" author="You" text="Hey Sam, could you look over our landing page this week?" />
        <Bubble kind="theirs" author="Sam" text="Sure. Send it over." />
      </Sample>
      <Sample label="intro, mine, card (group chat)" style={{ gap: 8 }}>
        <Bubble
          kind="intro"
          author="Sam"
          senderName="Sam"
          senderFace={1}
          text="Priya, meet Agrim. He is raising a seed round. Agrim is sharp and easy to work with. Worth twenty minutes."
        />
        <Bubble kind="mine" author="You to Priya" senderName="To Priya" text="Agrim is starting a company and has a question about seed rounds." />
        <Bubble kind="mine" author="You" text="Thanks Sam. Priya, would you have twenty minutes this week?" />
        <Bubble kind="card" author="Priya" senderName="Priya" text="Happy to. Thursday morning works." />
      </Sample>
      <Sample label="sender line opens their profile (group chat, fixes F14)" style={{ gap: 8 }}>
        <Bubble
          kind="card"
          author="Priya"
          senderName="Priya"
          senderFace={2}
          text="Happy to. Thursday morning works."
          onPressSender={() => {}}
          senderLabel="View Priya's profile"
        />
      </Sample>
      <Sample label="a run: first, middle, last" style={{ gap: 4 }}>
        <Bubble kind="card" author="Priya" senderName="Priya" senderFace={2} position="first" text="Happy to." />
        <Bubble kind="card" author="Priya" position="middle" text="Thursday morning works." />
        <Bubble kind="card" author="Priya" position="last" text="Or Friday, any time before noon." />
        <Bubble kind="mine" author="You" position="first" text="Thursday is good." />
        <Bubble kind="mine" author="You" position="last" text="Nine?" />
      </Sample>
      <Sample label="links: underlined, and they ask before they open" style={{ gap: 8 }}>
        <Bubble kind="mine" author="You" text="The deck is at figma.com/file/deck." onPressLink={() => {}} />
        <Bubble kind="theirs" author="Sam" text="Read https://example.com/a-rather-long-address-that-has-to-wrap first." onPressLink={() => {}} />
      </Sample>
      <Sample label="failed: full contrast, an outline">
        <Bubble kind="mine" author="You, not sent" failed text="Here it is. The hero is the part I am least sure about." />
      </Sample>
    </View>
  );
}

export default defineSection({ title: 'Bubble', file: 'src/components/Bubble.tsx', status: 'built', order: 50, Component: BubbleSection });
