import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { AccessibilityInfo, Platform, ScrollView, View, type ScrollViewInstance } from 'react-native';

import {
  Button,
  Figure,
  heading,
  IconButton,
  icons,
  ListRow,
  ListSection,
  Screen,
  Text,
  usePopupSwitch,
  useTitleFocus,
  type MonsterSceneName,
  type TitleFocus,
} from '@/components';
import { useFontScale, useTheme } from '@/theme';

import type { LegalBlock, LegalSection } from './copy';
import type { LegalPageModel } from './hooks';
import { ContentsPopup } from './popups/ContentsPopup';

const web = Platform.OS === 'web';
/** The words, under the Back that stands where it does on every screen (16px in). */
const PAD = 24;
const SIDES = 16;

/**
 * The one layout of Terms, Privacy Policy and the help pages (not drawn in the frames; built like
 * the email screen). <Screen top 56, padX 16>: the glass Back button stays at the top, and on a
 * long page "On this page" (glass, small) at the other end of its row, which opens the list of
 * sections (ContentsPopup). 8px under it the page scrolls, from edge to edge, 24px in: the title in
 * `display` (serif 34/40), "Last updated" in caption onSurfaceVariant, then the intro and each
 * section 32px apart. A page with a `scene` has that monster (112 tall) at the end of the title's
 * row, both on one ground line; from `layout.largeText` on the title needs the whole width and the
 * monster stays away. Section headings are `heading` (sans 18/26), paragraphs `body` (16/24) in
 * onSurface, 12px apart. A list is one row per item with a 6px onSurfaceVariant dot centred on the
 * first line; steps have their number there. The page's one filled button stands where the copy
 * puts it. At the foot, 40px down, a ListSection leads to the related pages; on Help another one
 * over it copies the details for support. The scroll runs to the bottom edge with 32px under the
 * last row.
 *
 * - The text can be selected, so that an address can be copied.
 * - Focus starts at the title, and after a pick at the heading of that section. Web: the text is a
 *   Tab stop of its own, or the keys (Space, Page Down, the arrows) would have nothing to scroll.
 */
export function LegalPageView({ m, scene }: { m: LegalPageModel; scene?: MonsterSceneName }) {
  const theme = useTheme();
  const { space } = theme;
  const largeText = useFontScale() >= theme.layout.largeText;
  const title = useTitleFocus();
  const { contents } = m;
  const scroll = useRef<ScrollViewInstance>(null);
  const [open, setOpen] = useState(false);
  const popup = usePopupSwitch(open ? 'contents' : null);
  const [picked, setPicked] = useState<string | null>(null);

  return (
    <Screen top={56} bottom={0} padX={SIDES}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space[3] }}>
        <IconButton icon={icons.back} accessibilityLabel={m.backLabel} onPress={m.back} />
        {contents ? <Button variant="glass" size="sm" label={contents.label} onPress={() => setOpen(true)} style={{ flexShrink: 1 }} /> : null}
      </View>
      <ScrollView
        ref={scroll}
        style={{ flex: 1, marginTop: space[2], marginHorizontal: -SIDES, outlineColor: theme.colors.accent, outlineOffset: -2 }}
        contentContainerStyle={{ paddingHorizontal: PAD, paddingBottom: space[8] }}
        showsVerticalScrollIndicator={false}
        {...(web ? { tabIndex: 0 as const, role: 'group' as const, 'aria-label': m.page.title } : null)}
      >
        <View style={{ marginTop: space[4], flexDirection: 'row', alignItems: 'flex-end' }}>
          <Text variant="display" accessibilityRole="header" {...title} style={{ flex: 1 }}>
            {m.page.title}
          </Text>
          {scene && !largeText ? <Figure scene={scene} height={112} /> : null}
        </View>
        {m.updated ? (
          <Text variant="caption" color="onSurfaceVariant" style={{ marginTop: space[2] }}>
            {m.updated}
          </Text>
        ) : null}
        <View style={{ marginTop: m.updated ? space[8] : space[4], gap: space[3] }}>
          {m.page.intro.map((block, index) => (
            <Block key={index} block={block} m={m} />
          ))}
        </View>
        {m.page.sections.map((section) => (
          <Section
            key={section.heading}
            section={section}
            m={m}
            picked={picked === section.heading}
            popupGone={popup.mounted === null}
            standAt={(top) => scroll.current?.scrollTo({ y: Math.max(0, top - space[4]), animated: false })}
            onArrived={() => setPicked(null)}
          />
        ))}
        <View style={{ marginTop: space[10], gap: space[6] }}>
          {m.support ? (
            <View>
              <ListSection footer={m.support.about}>
                <ListRow label={m.support.label} onPress={m.support.press} />
              </ListSection>
              {/* No clipboard (a page without https): to select by hand. */}
              {m.support.details ? (
                <Text variant="caption" color="onSurfaceVariant" selectable accessibilityLiveRegion="polite" style={{ marginTop: space[3], marginHorizontal: space[4] }}>
                  {m.support.details}
                </Text>
              ) : null}
            </View>
          ) : null}
          <ListSection>
            {m.further.map((page) => (
              <ListRow key={page.label} label={page.label} chevron onPress={page.open} />
            ))}
          </ListSection>
        </View>
      </ScrollView>
      {contents && popup.mounted ? (
        <ContentsPopup
          visible={popup.visible}
          title={contents.label}
          headings={contents.headings}
          onPick={(name) => {
            setPicked(name);
            setOpen(false);
          }}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </Screen>
  );
}

type SectionProps = {
  section: LegalSection;
  m: LegalPageModel;
  /** Chosen in "On this page". */
  picked: boolean;
  popupGone: boolean;
  /** Puts the page at this height, at once: no long ride past everything between. */
  standAt: (top: number) => void;
  onArrived: () => void;
};

/**
 * A heading and its text. Picked: the page stands here while the popup leaves. Focus follows once
 * the popup is gone, after it gave focus back to the button that opened it.
 */
function Section({ section, m, picked, popupGone, standAt, onArrived }: SectionProps) {
  const { space } = useTheme();
  const top = useRef(0);
  const title: TitleFocus['ref'] = useRef(null);
  const target: TitleFocus = web ? { ref: title, tabIndex: -1 } : { ref: title };
  const move = useEffectEvent(() => {
    if (!popupGone) return standAt(top.current);
    if (web) (title.current as unknown as HTMLElement | null)?.focus({ preventScroll: true });
    else if (title.current) AccessibilityInfo.sendAccessibilityEvent(title.current, 'focus');
    onArrived();
  });
  useEffect(() => {
    if (picked) move();
  }, [picked, popupGone]);
  return (
    <View
      onLayout={(e) => {
        top.current = e.nativeEvent.layout.y;
      }}
      style={{ marginTop: space[8], gap: space[3] }}
    >
      <Text variant="heading" {...heading(2)} {...target}>
        {section.heading}
      </Text>
      {section.blocks.map((block, index) => (
        <Block key={index} block={block} m={m} />
      ))}
    </View>
  );
}

function Block({ block, m }: { block: LegalBlock; m: LegalPageModel }) {
  const { space } = useTheme();
  if (typeof block === 'string') {
    return (
      <Text variant="body" selectable>
        {block}
      </Text>
    );
  }
  if ('action' in block) {
    const action = m.action(block.action);
    return action ? <Button label={action.label} onPress={action.press} style={{ alignSelf: 'flex-start', marginVertical: space[1] }} /> : null;
  }
  const numbered = 'steps' in block;
  const items = numbered ? block.steps : block.list;
  return (
    <View role="list" style={{ gap: numbered ? space[3] : space[2] }}>
      {items.map((item, index) => (
        <View key={item} role="listitem" style={{ flexDirection: 'row', gap: space[3] }}>
          {numbered ? (
            <Text variant="bodyStrong" color="onSurfaceVariant" tabular>
              {`${index + 1}.`}
            </Text>
          ) : (
            <Dot />
          )}
          <Text variant="body" selectable style={{ flex: 1 }}>
            {item}
          </Text>
        </View>
      ))}
    </View>
  );
}

function Dot() {
  const theme = useTheme();
  const lineHeight = theme.type.body.lineHeight ?? 24;
  return (
    <View
      style={{
        width: 6,
        height: 6,
        marginTop: (lineHeight - 6) / 2,
        borderRadius: theme.radius.pill,
        backgroundColor: theme.colors.onSurfaceVariant,
      }}
    />
  );
}
