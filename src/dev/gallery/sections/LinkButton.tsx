import { icons, LinkButton } from '@/components';

import { defineSection } from '../types';

function LinkButtonSection() {
  return <LinkButton icon={icons.changeAvatar} label="Change avatar" onPress={() => {}} />;
}

export default defineSection({ title: 'LinkButton', file: 'src/components/LinkButton.tsx', status: 'built', order: 48.1, Component: LinkButtonSection });
