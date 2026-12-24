import { SignScene } from '@/components';
import { signScenes } from '@/components/signScenes';

import { defineSection } from '../types';
import { Row, Sample } from '../ui';

function SignSceneSection() {
  return (
    <Row gap={16} align="flex-start">
      {signScenes.map((scene, i) => (
        <Sample key={scene.name} label={`${i}: ${scene.name}`}>
          <SignScene scene={i} number={10 + ((i * 37) % 90)} label={`${scene.name}, and a number`} width={200} />
        </Sample>
      ))}
    </Row>
  );
}

export default defineSection({ title: 'SignScene', file: 'src/components/SignScene.tsx', status: 'built', order: 62, Component: SignSceneSection });
