import { IconButton, icons } from '@/components';

import { defineSection } from '../types';
import { Row } from '../ui';

const noop = () => {};

function IconButtonSection() {
  return (
    <Row gap={16}>
      <IconButton icon={icons.back} accessibilityLabel="Back" onPress={noop} />
      <IconButton icon={icons.more} accessibilityLabel="More" variant="plain" onPress={noop} />
      <IconButton icon={icons.send} accessibilityLabel="Send" variant="solid" onPress={noop} />
      <IconButton icon={icons.close} accessibilityLabel="Close" variant="close" onPress={noop} />
      <IconButton icon={icons.back} accessibilityLabel="Back" disabled onPress={noop} />
      <IconButton icon={icons.send} accessibilityLabel="Send" variant="solid" disabled dimWhenDisabled={false} onPress={noop} />
    </Row>
  );
}

export default defineSection({ title: 'IconButton', file: 'src/components/IconButton.tsx', status: 'built', order: 21, Component: IconButtonSection });
