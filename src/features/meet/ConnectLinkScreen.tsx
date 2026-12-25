import { useLocalSearchParams } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { useWindowDimensions, View } from 'react-native';

import { Button, Figure, Screen, StatusText, Text, useFrameInsets, useTitleFocus, Wordmark } from '@/components';
import { SignInChoices } from '@/features/auth/SignInChoices';
import { useTheme } from '@/theme';

import { useConnectLink } from './hooks';
import { PICTURE_GAP, pictureHeight } from './linkStage';
import { HighFive } from './popups/HighFive';

/** Under this height (a small phone, or a browser with its bars) the title and the padding are smaller. */
const SHORT = 700;

/**
 * What a phone camera opens when it reads a code: https://<web>/c/<token>, or meshfolk://c/<token>
 * in the app. Route: app/c/[token].tsx, outside the gate.
 *
 * One picture, one line, one thing to do, in turn (useConnectLink):
 * - signed out: "You scanned a meshfolk code." and the ways in. The page never says whose code.
 * - signed in: "Connect with them?" (or "You're in, Nora.") and "Connect", which asks the code's
 *   owner. Nothing connects by itself.
 * - waiting for their yes. It moves on by itself: a yes opens the Connected popup over Meet.
 * - closed, or the code no longer works: my own code, or the camera.
 * The buttons are in view without scrolling at every size; the picture gives way (linkStage.ts).
 */
export function ConnectLinkScreen() {
  const { token } = useLocalSearchParams<{ token?: string | string[] }>();
  const m = useConnectLink(Array.isArray(token) ? token[0] : token);

  switch (m.view) {
    case 'nothing':
      return <Screen>{null}</Screen>;
    case 'join':
      return (
        <Stage key={m.view} logo scene="highfive" title={m.title} body={m.body} error={m.error}>
          <SignInChoices />
        </Stage>
      );
    case 'connect':
      return (
        <Stage key={m.view} scene="highfive" title={m.title} body={m.body} error={m.error}>
          <Button label={m.connect.label} block loading={m.pending} onPress={m.connect.onPress} />
          <Button label={m.notNow.label} variant="text" block onPress={m.notNow.onPress} />
        </Stage>
      );
    case 'waiting':
      return (
        <Stage key={m.view} scene="hourglass" title={m.title} body={`${m.body} ${m.note}`} spoken>
          {m.getApp ? <Button label={m.getApp.label} block onPress={m.getApp.onPress} /> : null}
          <Button label={m.showMyCode.label} variant={m.getApp ? 'text' : 'outline'} block onPress={m.showMyCode.onPress} />
        </Stage>
      );
    case 'done':
      return (
        <Stage key={m.view} scene="wave" title={m.title} body={m.body} spoken>
          <Button label={m.showMyCode.label} block onPress={m.showMyCode.onPress} />
          {m.scan ? <Button label={m.scan.label} variant="text" block onPress={m.scan.onPress} /> : null}
        </Stage>
      );
  }
}

/**
 * The picture takes the room the words leave; the actions stand at the foot. One Stage for each
 * view (its `key`): it starts at the top, with focus on its title. `spoken`: the words replaced
 * others, so they are said.
 */
function Stage({
  scene,
  title,
  body,
  error = null,
  logo = false,
  spoken = false,
  children,
}: {
  scene: 'highfive' | 'hourglass' | 'wave';
  title: string;
  body: string;
  error?: string | null;
  logo?: boolean;
  spoken?: boolean;
  children: ReactNode;
}) {
  const theme = useTheme();
  const frame = useFrameInsets();
  const window = useWindowDimensions();
  const titleFocus = useTitleFocus();
  const [words, setWords] = useState<number | null>(null);
  const short = window.height < SHORT;
  const [top, bottom] = short ? [32, 16] : [56, 32];
  const mark = logo ? (short ? 36 : 48) : 0;
  const picture = words === null ? 0 : pictureHeight(window.height - frame.top(top) - frame.bottom(bottom), mark + words);
  return (
    <Screen top={top} bottom={bottom} padX={24} scroll>
      {logo ? (
        // The title is this page's heading, and it names Meshfolk.
        <View aria-hidden importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          <Wordmark height={mark} />
        </View>
      ) : null}
      <View style={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: PICTURE_GAP }}>
        {picture === 0 ? null : scene === 'highfive' ? <HighFive height={picture} /> : <Figure scene={scene} height={picture} />}
      </View>
      <View onLayout={(e) => setWords(Math.ceil(e.nativeEvent.layout.height))}>
        <Text variant={short ? 'title' : 'display'} accessibilityRole="header" {...titleFocus}>
          {title}
        </Text>
        {spoken ? (
          <StatusText variant="body" style={{ marginTop: theme.space[2] }}>
            {body}
          </StatusText>
        ) : (
          <Text variant="body" color="onSurfaceVariant" style={{ marginTop: theme.space[2] }}>
            {body}
          </Text>
        )}
        <View style={{ marginTop: theme.space[6], gap: theme.space[2] }}>
          <StatusText tone="danger">{error}</StatusText>
          {children}
        </View>
      </View>
    </Screen>
  );
}
