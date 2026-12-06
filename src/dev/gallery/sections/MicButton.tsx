import { MicButton } from '@/components';
import { speechCopy, type SpeechPhase } from '@/lib/speech';

import { defineSection } from '../types';
import { Row, Sample } from '../ui';

const noop = () => {};
const PHASES: SpeechPhase[] = ['idle', 'starting', 'listening', 'stopping', 'tidying'];

function MicButtonSection() {
  return (
    <Row gap={16} align="flex-start">
      {PHASES.map((phase) => (
        <Sample key={phase} label={phase}>
          <MicButton phase={phase} onPress={noop} label={speechCopy.dictate} stopLabel={speechCopy.stop} />
        </Sample>
      ))}
    </Row>
  );
}

export default defineSection({ title: 'MicButton', file: 'src/components/MicButton.tsx', status: 'built', order: 26, Component: MicButtonSection });
