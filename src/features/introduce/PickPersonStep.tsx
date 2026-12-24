import { EmptyState, Screen, ScreenHeader, ScreenState, Text, useTitleFocus } from '@/components';
import { useFontScale, useTheme } from '@/theme';

import { PeoplePicker } from '../inbox/PeoplePicker';
import { madeCopy } from './madeModel';
import { pairCopy, type Start } from './pairModel';
import { usePickPerson } from './usePickPerson';

/** "Who should Ben meet?" One tap picks and goes on. The same list as picking someone for an ask. */
export function PickPersonStep({ first, from }: { first?: string; from?: Start }) {
  const { layout, space } = useTheme();
  const largeText = useFontScale() >= layout.largeText;
  const m = usePickPerson({ first, from });
  const titleFocus = useTitleFocus(m.title);
  const { tooFew } = madeCopy;
  return (
    <Screen top={56} padX={16} keyboard>
      <ScreenHeader kind="back-title" title={m.title} titleVariant="screenTitle" backLabel={pairCopy.back} onBack={m.back} titleFocus={titleFocus} />
      {m.hint ? (
        <Text variant="body" color="onSurfaceVariant" style={{ marginTop: space[3], marginHorizontal: space[2] }}>
          {m.hint}
        </Text>
      ) : null}
      {m.status === 'loading' ? <ScreenState state="loading" foot="none" /> : null}
      {m.status === 'error' ? <ScreenState state="error" message={m.error} onRetry={m.retry} foot="none" /> : null}
      {m.status === 'gone' ? <ScreenState state="unavailable" message={m.error} onBack={m.back} foot="none" /> : null}
      {m.status === 'nobody' ? (
        <EmptyState scene="string" title={tooFew.title} body={tooFew.body} primaryAction={{ label: tooFew.action, onPress: m.meet }} bottomPadding={space[14]} />
      ) : null}
      {m.status === 'ready' ? (
        <PeoplePicker
          sections={m.sections}
          query={m.query}
          setQuery={m.setQuery}
          placeholder={largeText ? pairCopy.placeholderShort : pairCopy.placeholder}
          searchLabel={pairCopy.searchLabel}
          noMatch={m.noMatch}
          found={m.found}
          footer={
            m.privateLine ? (
              <Text variant="bodySmall" color="onSurfaceVariant" style={{ marginTop: space[4] }}>
                {m.privateLine}
              </Text>
            ) : null
          }
          onPick={m.pick}
        />
      ) : null}
    </Screen>
  );
}
