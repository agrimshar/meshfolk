// Development harness for the data layer (route: app/dev/harness.tsx, development only).
//
// It renders every data hook with real data and prints what each returns as JSON (functions
// show as "[fn]"), with a button for each action. Navigation that an action performs is
// recorded, not followed (src/lib/nav.ts setNavigationOverride); a push to /chat/<id>,
// /person/<id> or /intro/<id> opens that hook's panel instead. Playwright drives it with
// several browser contexts, one signed-in person each (tests/e2e/data-layer.mjs).
//
// testIDs are the contract with that script; plain React Native views, no design.
import { useMutationState } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import { useSession } from '@/features/auth/session';
import { signInWithEmail, signOut, signUpWithEmail } from '@/features/auth/signIn';
import { useChat } from '@/features/chat/hooks';
import {
  useIgnoreConfirm,
  useInbox,
  usePassConfirm,
  usePastRequests,
  useRequestPopup,
  useVouchConfirm,
  type InboxModel,
} from '@/features/inbox/hooks';
import { useMeet, useScanner } from '@/features/meet/hooks';
import { useAskPopup, useNetwork, useNetworkSearch, usePeople, type AskTarget } from '@/features/network/hooks';
import { useNameStep, useSentenceStep, useTagsStep } from '@/features/onboarding/hooks';
import { useIntroducedContact, useMyProfileScreen, usePerson } from '@/features/profile/hooks';
import { useBlock } from '@/features/safety/hooks';
import { nav, setNavigationOverride } from '@/lib/nav';
import { useIsOnline } from '@/lib/online';
import { useRealtimeState } from '@/lib/realtime';
import { useTheme } from '@/theme';

const PASSWORD = 'meshfolk-dev';

// ── Small pieces ───────────────────────────────────────────────────────────────────────────

function json(value: unknown): string {
  return JSON.stringify(value, (_k, v: unknown) => (typeof v === 'function' ? '[fn]' : v), 1) ?? 'undefined';
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const theme = useTheme();
  return (
    <View style={{ borderTopWidth: 1, borderTopColor: theme.colors.outline, paddingVertical: 8, gap: 6 }}>
      <Txt bold>{title}</Txt>
      {children}
    </View>
  );
}

function Txt({ children, bold, testID }: { children: ReactNode; bold?: boolean; testID?: string }) {
  const theme = useTheme();
  return (
    <Text testID={testID} style={{ color: theme.colors.onSurface, fontSize: 12, fontWeight: bold ? '700' : '400' }}>
      {children}
    </Text>
  );
}

function Dump({ id, value }: { id: string; value: unknown }) {
  const theme = useTheme();
  return (
    <Text testID={id} selectable style={{ color: theme.colors.onSurfaceVariant, fontSize: 10 }}>
      {json(value)}
    </Text>
  );
}

function Btn({ id, label, onPress }: { id: string; label: string; onPress: (() => void) | undefined }) {
  const theme = useTheme();
  return (
    <Pressable
      testID={id}
      accessibilityRole="button"
      onPress={onPress}
      disabled={!onPress}
      style={{
        borderWidth: 1,
        borderColor: theme.colors.onSurface,
        paddingHorizontal: 8,
        paddingVertical: 4,
        alignSelf: 'flex-start',
        opacity: onPress ? 1 : 0.4,
      }}
    >
      <Txt>{label}</Txt>
    </Pressable>
  );
}

function Input({ id, value, onChangeText }: { id: string; value: string; onChangeText: (t: string) => void }) {
  const theme = useTheme();
  return (
    <TextInput
      testID={id}
      value={value}
      onChangeText={onChangeText}
      style={{ borderWidth: 1, borderColor: theme.colors.outline, color: theme.colors.onSurface, padding: 4, fontSize: 12 }}
    />
  );
}

function Row({ children }: { children: ReactNode }) {
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{children}</View>;
}

// ── The screen ─────────────────────────────────────────────────────────────────────────────

type Opened = { kind: 'chat' | 'person' | 'intro'; id: string } | null;

export function HarnessScreen() {
  const theme = useTheme();
  const { status } = useSession();
  const [navLog, setNavLog] = useState<string[]>([]);
  const [opened, setOpened] = useState<Opened>(null);

  useEffect(() => {
    const record = (kind: string) => (href?: string) => {
      setNavLog((l) => [`${kind} ${href ?? ''}`.trim(), ...l].slice(0, 30));
      const m = href?.match(/^\/(chat|person|intro)\/([^/?]+)/);
      if (m) setOpened({ kind: m[1] as 'chat' | 'person' | 'intro', id: m[2]! });
    };
    setNavigationOverride({
      push: record('push'),
      replace: record('replace'),
      back: record('back'),
      dismissTo: record('dismissTo'),
    });
    return () => setNavigationOverride(null);
  }, []);

  return (
    <ScrollView style={{ flex: 1, backgroundColor: theme.colors.surface }} contentContainerStyle={{ padding: 8, gap: 4 }}>
      <SessionPanel />
      <Section title="Navigation (recorded)">
        <Dump id="nav-log" value={navLog} />
      </Section>
      {status === 'needsOnboarding' ? <OnboardingPanel /> : null}
      {status === 'ready' ? <ReadyPanels opened={opened} setOpened={setOpened} /> : null}
    </ScrollView>
  );
}

function SessionPanel() {
  const { status, userId, session, profile } = useSession();
  const { world } = useLocalSearchParams<{ world?: string }>();
  const online = useIsOnline();
  const [result, setResult] = useState('');
  const email = (key: string) => (world ? `${world}.${key}@meshfolk.test` : `${key}@meshfolk.test`);
  const run = (p: Promise<unknown>) => {
    setResult('working');
    p.then((r) => setResult(json(r))).catch((e: unknown) => setResult(`error ${String(e)}`));
  };
  return (
    <Section title="Session">
      <Dump
        id="session"
        value={{
          status,
          userId,
          email: session?.user.email,
          online,
          profile: profile ? { first_name: profile.first_name, bio: profile.bio, tags: profile.tags, avatar: profile.avatar } : null,
        }}
      />
      <Row>
        {['agrim', 'sam', 'priya'].map((key) => (
          <Btn key={key} id={`signin-${key}`} label={`sign in ${key}`} onPress={() => run(signInWithEmail(email(key), PASSWORD))} />
        ))}
        <Btn
          id="signup-new"
          label="sign up new"
          onPress={() => run(signUpWithEmail(email(`new${Date.now().toString(36)}`), PASSWORD))}
        />
        <Btn id="signout" label="sign out" onPress={() => run(signOut())} />
      </Row>
      <Txt testID="session-result">{result}</Txt>
    </Section>
  );
}

function OnboardingPanel() {
  const name = useNameStep();
  const sentence = useSentenceStep();
  const tags = useTagsStep();
  return (
    <Section title="Onboarding">
      <Input id="onb-name" value={name.value} onChangeText={name.setValue} />
      <Btn id="onb-name-next" label="name: continue" onPress={name.canContinue ? name.next : undefined} />
      <Input id="onb-sentence" value={sentence.value} onChangeText={sentence.setValue} />
      <Btn id="onb-sentence-next" label="sentence: continue" onPress={sentence.canContinue ? sentence.next : undefined} />
      <Dump id="onb-tags" value={tags} />
      <Row>
        {tags.tags.map((t) => (
          <Btn key={t.tag} id={`onb-remove-${t.tag}`} label={t.removeLabel} onPress={t.remove} />
        ))}
      </Row>
      <Btn id="onb-finish" label={tags.finishLabel} onPress={tags.canFinish ? tags.finish : undefined} />
      <Dump id="onb-steps" value={{ name, sentence }} />
    </Section>
  );
}

const ALL_PANELS = ['network', 'search', 'inbox', 'queue', 'realtime', 'meet', 'profile', 'past'];

function ReadyPanels({ opened, setOpened }: { opened: Opened; setOpened: (o: Opened) => void }) {
  const [meetOn, setMeetOn] = useState(false);
  // ?panels=inbox,queue shows only those (chat, person and intro panels open on navigation).
  const { panels } = useLocalSearchParams<{ panels?: string }>();
  const on = new Set(panels ? panels.split(',') : ALL_PANELS);
  return (
    <>
      {on.has('network') ? <NetworkPanel /> : null}
      {on.has('search') ? <SearchPanel /> : null}
      {on.has('inbox') ? <InboxPanel setOpened={setOpened} /> : null}
      {opened?.kind === 'chat' ? <ChatPanel key={opened.id} id={opened.id} close={() => setOpened(null)} /> : null}
      {opened?.kind === 'person' ? <PersonPanel key={opened.id} id={opened.id} /> : null}
      {opened?.kind === 'intro' ? <IntroPanel key={opened.id} id={opened.id} /> : null}
      {on.has('queue') ? <QueuePanel /> : null}
      {on.has('realtime') ? <RealtimePanel /> : null}
      {on.has('meet') ? (
        <Section title="Meet">
          <Btn id="meet-toggle" label={meetOn ? 'meet off' : 'meet on'} onPress={() => setMeetOn((v) => !v)} />
          {meetOn ? <MeetPanel /> : null}
          <ScanPanel />
        </Section>
      ) : null}
      {on.has('profile') ? <ProfilePanel /> : null}
      {on.has('past') ? <PastPanel /> : null}
    </>
  );
}

function NetworkPanel() {
  const network = useNetwork();
  const people = usePeople();
  return (
    <Section title="Network">
      <Dump id="network" value={{ status: network.status, myFace: network.myFace, bloom: network.bloom, error: network.error }} />
      <Dump id="people" value={{ status: people.status, rows: people.rows }} />
      <Row>
        {network.bloom.petals.map((p) => (
          <Btn key={p.id} id={`person-open-${p.firstName}`} label={`open ${p.firstName}`} onPress={() => network.openPerson(p.id)} />
        ))}
      </Row>
      <OpenHref />
    </Section>
  );
}

function SearchPanel() {
  const search = useNetworkSearch();
  const [target, setTarget] = useState<AskTarget | null>(null);
  return (
    <Section title="Search">
      <Input id="search-input" value={search.text} onChangeText={search.setText} />
      <Dump
        id="search"
        value={{
          active: search.active,
          status: search.status,
          refining: search.refining,
          chips: search.chips,
          through: search.through,
          direct: search.direct,
          noResults: search.noResults,
          error: search.error,
        }}
      />
      <Row>
        {search.through.map((row) => (
          <Btn key={row.key} id={`ask-${row.title}`} label={row.askLabel} onPress={() => setTarget(row.askTarget)} />
        ))}
        {search.direct.map((row) => (
          <Btn key={row.id} id={`message-${row.firstName}`} label={`Message ${row.firstName}`} onPress={() => search.message(row.id)} />
        ))}
      </Row>
      {target ? <AskPanel target={target} onClose={() => setTarget(null)} /> : null}
    </Section>
  );
}

function AskPanel({ target, onClose }: { target: AskTarget; onClose: () => void }) {
  const ask = useAskPopup(target, { onClose });
  // The speech object holds functions and a copy table: dump only what a test reads of it.
  const { speech, ...rest } = ask;
  return (
    <View style={{ gap: 4 }}>
      <Dump id="ask" value={{ ...rest, speech: { available: speech.available, phase: speech.phase, busy: speech.busy } }} />
      {ask.fromProfile ? <Input id="ask-input" value={ask.ask} onChangeText={ask.setAsk} /> : null}
      <Row>
        {ask.chips.map((chip, i) => (
          <Btn key={chip} id={`ask-chip-${i}`} label={chip} onPress={() => ask.pickChip(chip)} />
        ))}
      </Row>
      <Input id="ask-message" value={ask.message} onChangeText={ask.setMessage} />
      <Btn id="ask-send" label={ask.sendLabel} onPress={ask.canSend ? ask.send : undefined} />
    </View>
  );
}

function InboxPanel({ setOpened }: { setOpened: (o: Opened) => void }) {
  const inbox = useInbox();
  const card = inbox.requests.needsAnswer?.cardProps;
  return (
    <Section title="Inbox">
      <Dump id="inbox" value={inboxSummary(inbox)} />
      <Row>
        {card?.role === 'mutual'
          ? card.candidates.map((c) => (
              <Btn key={c.id} id={`card-pick-${c.firstName}`} label={`Pick ${c.firstName}`} onPress={() => card.onToggle(c.id)} />
            ))
          : null}
        {card?.role === 'mutual' ? <Btn id="card-vouch" label={card.vouchLabel} onPress={card.onVouch} /> : null}
        {card?.role === 'mutual' ? <Btn id="card-pass" label="Pass" onPress={card.onPass} /> : null}
        {card?.role === 'target' ? <Btn id="card-accept" label="Accept" onPress={card.onAccept} /> : null}
        {card?.role === 'target' ? <Btn id="card-ignore" label="Ignore" onPress={card.onIgnore} /> : null}
        {inbox.requests.needsAnswer?.rows.map((r, i) => (
          <Btn key={r.id} id={`row-open-${i}`} label={`open ${r.title}`} onPress={() => inbox.requests.openRow(r.id)} />
        ))}
        {inbox.chats.rows.map((r, i) => (
          <Btn key={r.id} id={`chat-open-${i}`} label={`open chat: ${r.title}`} onPress={() => setOpened({ kind: 'chat', id: r.id })} />
        ))}
        <Btn id="segment-requests" label="Requests" onPress={() => inbox.setSegment('requests')} />
        <Btn id="segment-chats" label="Chats" onPress={() => inbox.setSegment('chats')} />
        {inbox.requests.mine?.rows.map((r, i) => (
          <Btn key={r.id} id={`mine-open-${i}`} label={`open ${r.title}`} onPress={() => inbox.requests.openMine(r)} />
        ))}
      </Row>
      {inbox.popup?.kind === 'vouch' ? (
        <VouchPanel requestId={inbox.popup.requestId} candidateIds={inbox.popup.candidateIds} onClose={inbox.closePopup} />
      ) : null}
      {inbox.popup?.kind === 'request' ? (
        <RequestPanel requestId={inbox.popup.requestId} onClose={inbox.closePopup} />
      ) : null}
      {inbox.popup?.kind === 'pass' ? <PassPanel requestId={inbox.popup.requestId} onClose={inbox.closePopup} /> : null}
      {inbox.popup?.kind === 'ignore' ? <IgnorePanel requestId={inbox.popup.requestId} onClose={inbox.closePopup} /> : null}
    </Section>
  );
}

function inboxSummary(inbox: InboxModel) {
  const card = inbox.requests.needsAnswer?.cardProps;
  return {
    segment: inbox.segment,
    segments: inbox.segments,
    offline: inbox.offline,
    notice: inbox.notice,
    requests: {
      status: inbox.requests.status,
      empty: inbox.requests.empty,
      needsAnswer: inbox.requests.needsAnswer
        ? { ...inbox.requests.needsAnswer, cardProps: card }
        : null,
      mine: inbox.requests.mine,
      pastLink: inbox.requests.pastLink,
    },
    chats: { status: inbox.chats.status, empty: inbox.chats.empty, rows: inbox.chats.rows },
    popup: inbox.popup,
  };
}

function VouchPanel(props: { requestId: string; candidateIds: readonly string[]; onClose: () => void }) {
  const vouch = useVouchConfirm(props);
  return (
    <View style={{ gap: 4 }}>
      <Dump id="vouch" value={vouch} />
      {vouch.notes.map((n, i) => (
        // vouch-note: the first person's note (older runs type there); vouch-note-Priya: by name.
        <Input key={n.id} id={i === 0 ? 'vouch-note' : `vouch-note-${n.firstName}`} value={n.note} onChangeText={n.setNote} />
      ))}
      <Btn id="vouch-confirm" label={vouch.confirmLabel} onPress={vouch.canConfirm ? vouch.confirm : undefined} />
    </View>
  );
}

function RequestPanel(props: { requestId: string; onClose: () => void }) {
  const request = useRequestPopup(props);
  return (
    <View style={{ gap: 4 }}>
      <Dump id="request" value={request} />
      <Btn id="request-cancel" label={request.copy.cancel} onPress={request.canCancel ? request.startCancel : undefined} />
      <Btn id="request-confirm" label={request.copy.confirm} onPress={request.step === 'confirm' ? request.confirmCancel : undefined} />
    </View>
  );
}

function PassPanel(props: { requestId: string; onClose: () => void }) {
  const pass = usePassConfirm(props);
  return (
    <View style={{ gap: 4 }}>
      <Dump id="pass" value={pass} />
      <Btn id="pass-confirm" label={pass.confirmLabel} onPress={pass.confirm} />
    </View>
  );
}

function IgnorePanel(props: { requestId: string; onClose: () => void }) {
  const ignore = useIgnoreConfirm(props);
  return (
    <View style={{ gap: 4 }}>
      <Dump id="ignore" value={ignore} />
      <Btn id="ignore-confirm" label={ignore.confirmLabel} onPress={ignore.confirm} />
    </View>
  );
}

function ChatPanel({ id, close }: { id: string; close: () => void }) {
  const chat = useChat(id);
  const failed = chat.items.filter((i) => i.type === 'bubble' && i.failed);
  return (
    <Section title={`Chat ${id}`}>
      <Dump
        id="chat"
        value={{
          status: chat.status,
          error: chat.error,
          header: chat.headerProps,
          topLine: chat.topLine,
          typing: chat.typing,
          composer: chat.composerProps ? { value: chat.composerProps.value } : null,
          notConnected: chat.notConnectedLine,
          offline: chat.offline,
          hasOlder: chat.hasOlder,
          menu: chat.menu,
          directMenu: chat.directMenu,
          people: chat.people,
          items: chat.items,
        }}
      />
      {chat.composerProps ? (
        <Input
          id="chat-input"
          value={chat.composerProps.value}
          onChangeText={(t) => {
            chat.composerProps?.onChangeText(t);
            chat.composerProps?.onTyping?.();
          }}
        />
      ) : null}
      <Row>
        <Btn id="chat-send" label="Send" onPress={() => chat.composerProps?.onSend(chat.composerProps.value)} />
        {failed.map((item, i) =>
          item.type === 'bubble' ? (
            <Btn key={item.key} id={`chat-retry-${i}`} label={`retry ${item.text}`} onPress={() => chat.retry(item.retryKey)} />
          ) : null,
        )}
        <Btn id="chat-older" label="older" onPress={chat.hasOlder ? chat.loadOlder : undefined} />
        <Btn id="chat-leave" label="leave chat" onPress={chat.menu ? chat.leave.confirm : undefined} />
        <Btn id="chat-close" label="close chat" onPress={close} />
      </Row>
    </Section>
  );
}

function PersonPanel({ id }: { id: string }) {
  const person = usePerson(id);
  const block = useBlock(person.safetyPerson, { onClose: person.closePopup, onBlocked: person.onBlocked });
  // Ask from the profile (no search: count null, no tags).
  const [ask, setAsk] = useState<AskTarget | null>(null);
  return (
    <Section title={`Person ${id}`}>
      <Dump id="person" value={person} />
      <Dump id="person-block" value={{ pending: block.pending, error: block.error }} />
      <Row>
        <Btn id="person-message" label="Message" onPress={person.message} />
        <Btn id="person-ask" label="Ask" onPress={person.askTarget ? () => setAsk(person.askTarget) : undefined} />
        <Btn id="person-block-confirm" label="Block" onPress={person.safetyPerson ? block.confirm : undefined} />
        <Btn id="person-retry" label="retry" onPress={person.retry} />
      </Row>
      {ask ? <AskPanel target={ask} onClose={() => setAsk(null)} /> : null}
    </Section>
  );
}

/** In-app navigation (nav.push) to any href: /person/<id>, /chat/<id>, /intro/<id>. */
function OpenHref() {
  const [href, setHref] = useState('');
  return (
    <Row>
      <Input id="open-href" value={href} onChangeText={setHref} />
      <Btn id="open-href-go" label="open" onPress={() => nav.push(href.trim())} />
    </Row>
  );
}

function IntroPanel({ id }: { id: string }) {
  const contact = useIntroducedContact(id);
  return (
    <Section title={`Introduced ${id}`}>
      <Dump id="intro" value={contact} />
      <Btn id="intro-open-chat" label="Open group chat" onPress={contact.openChat} />
    </Section>
  );
}

function QueuePanel() {
  const queued = useMutationState({
    filters: { mutationKey: ['offline'] },
    select: (m) => ({
      key: String(m.options.mutationKey?.[1]),
      status: m.state.status,
      paused: m.state.isPaused,
      failures: m.state.failureCount,
      variables: m.state.variables,
    }),
  });
  return (
    <Section title="Offline queue">
      <Dump id="queue" value={queued} />
    </Section>
  );
}

function RealtimePanel() {
  const state = useRealtimeState();
  return (
    <Section title="Realtime">
      <Dump id="realtime" value={{ ...state, log: state.log.slice(0, 15) }} />
    </Section>
  );
}

function MeetPanel() {
  const meet = useMeet({ active: true });
  return (
    <View style={{ gap: 4 }}>
      <Dump id="meet" value={meet} />
      <Row>
        <Btn id="meet-close-connected" label="close connected" onPress={meet.connected ? meet.closeConnected : undefined} />
        <Btn id="meet-say-hello" label="Say hello" onPress={meet.connected ? meet.sayHello : undefined} />
      </Row>
    </View>
  );
}

function ScanPanel() {
  const scanner = useScanner();
  const [data, setData] = useState('');
  return (
    <View style={{ gap: 4 }}>
      <Input id="scan-input" value={data} onChangeText={setData} />
      <Btn id="scan-submit" label="scan" onPress={scanner.onBarcodeScanned ? () => scanner.onBarcodeScanned?.({ data }) : undefined} />
      <Dump id="scan" value={{ phase: scanner.phase, error: scanner.error }} />
    </View>
  );
}

function ProfilePanel() {
  const me = useMyProfileScreen();
  return (
    <Section title="Your profile">
      <Dump id="me" value={me} />
    </Section>
  );
}

function PastPanel() {
  const past = usePastRequests();
  return (
    <Section title="Past requests">
      <Dump id="past" value={{ status: past.status, sections: past.sections, empty: past.empty }} />
    </Section>
  );
}
