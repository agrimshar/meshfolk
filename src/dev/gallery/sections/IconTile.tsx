import { icons, IconTile } from '@/components';

import { defineSection } from '../types';
import { Row } from '../ui';

function IconTileSection() {
  return (
    <Row>
      <IconTile icon={icons.message} />
      <IconTile icon={icons.deleteAccount} tone="danger" />
      <IconTile icon={icons.accepted} tone="positive" />
      <IconTile icon={icons.message} size="md" />
      <IconTile icon={icons.message} size="lg" />
    </Row>
  );
}

export default defineSection({ title: 'IconTile', file: 'src/components/IconTile.tsx', status: 'built', order: 30, Component: IconTileSection });
