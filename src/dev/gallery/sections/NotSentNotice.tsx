import { NotSentNotice } from '@/components';

import { defineSection } from '../types';

const nothing = () => {};

function NotSentNoticeSection() {
  return (
    <>
      <NotSentNotice
        line="Not sent."
        actions={[
          { label: 'Try again', onPress: nothing },
          { label: 'Discard', onPress: nothing },
        ]}
      />
      <NotSentNotice
        line="Not sent. Please change the wording and try again."
        actions={[
          { label: 'Edit', onPress: nothing },
          { label: 'Discard', onPress: nothing },
        ]}
      />
    </>
  );
}

export default defineSection({ title: 'NotSentNotice', file: 'src/components/NotSentNotice.tsx', status: 'built', order: 50.4, Component: NotSentNoticeSection });
