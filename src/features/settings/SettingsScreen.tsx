import type { ReactNode } from 'react';
import { ScrollView, View } from 'react-native';

import {
  heading,
  icons,
  ListRow,
  ListSection,
  Screen,
  ScreenHeader,
  SegmentedControl,
  StatusText,
  Text,
  useFrameInsets,
  usePopupSwitch,
} from '@/components';
import { WebNoticeSection } from '@/features/push/WebNotice';
import { useTheme } from '@/theme';

import { useSettingsScreen, type SettingsModel } from './hooks';
import { appearanceSegments, settingsCopy } from './model';
import type { NotificationSection } from './notificationHooks';
import { ChangeNamePopup } from './popups/ChangeNamePopup';
import { ChangePasswordPopup } from './popups/ChangePasswordPopup';
import { DeleteAccountPopup } from './popups/DeleteAccountPopup';
import { DownloadDataPopup } from './popups/DownloadDataPopup';
import { SignOutEverywherePopup } from './popups/SignOutEverywherePopup';
import { SignOutPopup } from './popups/SignOutPopup';
import { TakeABreakPopup } from './popups/TakeABreakPopup';

const { sections } = settingsCopy;
const TOP = 56;

const segments = appearanceSegments.map((segment) => ({
  ...segment,
  icon: { light: icons.appearanceLight, dark: icons.appearanceDark, system: icons.appearanceSystem }[segment.key],
}));

/**
 * Settings. Route: app/settings/index.tsx (/settings), outside the tabs, from the row at the foot of
 * Your profile. Everything that is not about me, in five groups on one page: Notifications, Privacy
 * and data, Appearance, Account, About.
 *
 * <Screen top 56, padX 16, bottom 0>: glass Back and the serif title, then the groups, in one scroll
 * that runs from edge to edge, as on Your profile (the header is not sticky).
 * Rows are words only: a tile in front of each would say nothing the words do not, and the words
 * need the room on a narrow phone. What the phone cannot do is not there: App lock
 * without a phone's lock to ask, Change password without a password. On the web one row says that no
 * notification comes, where a phone has its switches (WebNotice.tsx).
 */
export function SettingsScreen() {
  const { space } = useTheme();
  const m = useSettingsScreen();
  const popup = usePopupSwitch(m.popup);
  const top = useFrameInsets().top(TOP);
  return (
    <Screen top={TOP} padX={16} bottom={0}>
      <ScrollView
        style={{ flex: 1, marginTop: -top, marginHorizontal: -space[4] }}
        contentContainerStyle={{ paddingTop: top, paddingHorizontal: space[4], paddingBottom: space[10], gap: space[8] }}
        showsVerticalScrollIndicator={false}
      >
        <View style={{ marginBottom: -space[3] }}>
          <ScreenHeader kind="back-title" title={settingsCopy.title} titleVariant="screenTitle" backLabel={settingsCopy.back} onBack={m.back} />
        </View>
        {m.notifications ? <Notifications m={m.notifications} onBreak={() => m.open('break')} /> : <WebNoticeSection />}
        <Privacy m={m.privacy} />
        <Appearance m={m.appearance} />
        <Account m={m.account} />
        <About m={m.about} />
      </ScrollView>

      {popup.mounted === 'break' ? <TakeABreakPopup visible={popup.visible} onClose={m.closePopup} /> : null}
      {popup.mounted === 'download' ? <DownloadDataPopup visible={popup.visible} onClose={m.closePopup} /> : null}
      {popup.mounted === 'name' ? <ChangeNamePopup visible={popup.visible} onClose={m.closePopup} /> : null}
      {popup.mounted === 'password' ? <ChangePasswordPopup visible={popup.visible} onClose={m.closePopup} /> : null}
      {popup.mounted === 'signOut' ? <SignOutPopup visible={popup.visible} onClose={m.closePopup} /> : null}
      {popup.mounted === 'signOutEverywhere' ? <SignOutEverywherePopup visible={popup.visible} onClose={m.closePopup} /> : null}
      {popup.mounted === 'delete' ? <DeleteAccountPopup visible={popup.visible} onClose={m.closePopup} /> : null}
    </Screen>
  );
}

/** One row until the phone may be told; then the three switches and the break. */
function Notifications({ m, onBreak }: { m: NotificationSection; onBreak: () => void }) {
  if (m.access === 'loading') return null;
  if (m.access !== 'granted') {
    return (
      <ListSection title={sections.notifications} footer={settingsCopy.lockScreen}>
        <ListRow label={m.label} sub={m.sub} chevron={m.access === 'blocked'} onPress={m.press} />
      </ListSection>
    );
  }
  return (
    <WithError error={m.error}>
      <ListSection title={sections.notifications} footer={settingsCopy.lockScreen}>
        {m.switches.map((row) => (
          <ListRow key={row.key} label={row.label} sub={row.sub} on={row.on} disabled={row.disabled} onChange={row.set} />
        ))}
        <ListRow label={m.pause.label} sub={m.pause.sub} disabled={m.pause.disabled} onPress={onBreak} />
      </ListSection>
    </WithError>
  );
}

function Privacy({ m }: { m: SettingsModel['privacy'] }) {
  return (
    <ListSection title={sections.privacy}>
      <ListRow label={m.ai.label} value={m.ai.value} chevron onPress={m.ai.press} />
      {m.lock ? (
        <ListRow label={m.lock.label} sub={m.lock.sub} on={m.lock.on} disabled={m.lock.disabled} onChange={m.lock.toggle} />
      ) : null}
      <ListRow label={m.blocked.label} value={m.blocked.value} chevron onPress={m.blocked.press} />
      <ListRow label={m.download.label} onPress={m.download.press} />
    </ListSection>
  );
}

/** The control stands on the paper by itself: a card round it would be a box in a box. */
function Appearance({ m }: { m: SettingsModel['appearance'] }) {
  const { space } = useTheme();
  return (
    <View>
      <Text variant="bodyStrong" {...heading(2)} style={{ marginHorizontal: space[1], marginBottom: space[2] }}>
        {sections.appearance}
      </Text>
      <SegmentedControl kind="choice" accessibilityLabel={sections.appearance} segments={segments} value={m.value} onChange={m.set} />
    </View>
  );
}

function Account({ m }: { m: SettingsModel['account'] }) {
  return (
    <ListSection title={sections.account}>
      <ListRow label={m.name.label} value={m.name.value} onPress={m.name.press} />
      <ListRow label={m.method.label} sub={m.method.sub} />
      {m.password ? <ListRow label={m.password.label} onPress={m.password.press} /> : null}
      <ListRow label={m.signOut.label} disabled={m.signOut.pending} onPress={m.signOut.press} />
      <ListRow label={m.signOutEverywhere.label} onPress={m.signOutEverywhere.press} />
      <ListRow label={m.remove.label} danger onPress={m.remove.press} />
    </ListSection>
  );
}

function About({ m }: { m: SettingsModel['about'] }) {
  return (
    <ListSection title={sections.about} footer={m.version ?? undefined}>
      <ListRow label={m.replay.label} onPress={m.replay.press} />
      {m.rows.map((row) => (
        <ListRow key={row.label} label={row.label} chevron onPress={row.press} />
      ))}
    </ListSection>
  );
}

function WithError({ error, children }: { error: string | null; children: ReactNode }) {
  const { space } = useTheme();
  return (
    <View>
      {children}
      <StatusText tone="danger" style={{ marginHorizontal: space[4], marginTop: space[2] }}>
        {error}
      </StatusText>
    </View>
  );
}
