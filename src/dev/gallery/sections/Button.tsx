import { View } from 'react-native';

import { Button, icons } from '@/components';

import { defineSection } from '../types';
import { Row, Sample } from '../ui';

const noop = () => {};

function ButtonSection() {
  return (
    <View style={{ gap: 20 }}>
      <Sample label="primary, block, with icon (Meet: Scan)">
        <Button label="Scan" icon={icons.scan} block onPress={noop} />
      </Sample>
      <Sample label="tonal + primary (Inbox card)">
        <Row gap={8}>
          <Button label="Ignore" variant="tonal" onPress={noop} style={{ flex: 1 }} />
          <Button label="Accept" haptic onPress={noop} style={{ flex: 1 }} />
        </Row>
      </Sample>
      <Sample label="ink, outline, glass, text">
        <View style={{ gap: 8 }}>
          <Button label="Block" variant="ink" block onPress={noop} />
          <Button label="Continue with Google" variant="outline" glyph="google" block onPress={noop} />
          <Button label="Continue with Apple" glyph="apple" block onPress={noop} />
          <Button label="All people" variant="glass" size="sm" icon={icons.allPeople} onPress={noop} style={{ alignSelf: 'center' }} />
          <Button label="Not yet" variant="text" block onPress={noop} />
          <Button label="Continue with email" variant="text" strong block onPress={noop} />
        </View>
      </Sample>
      <Sample label="sm: Ask Dev, Message, Vouch">
        <Row gap={8}>
          <Button label="Ask Dev" size="sm" haptic onPress={noop} />
          <Button label="Message" variant="outline" size="sm" accessibilityLabel="Message Sam" onPress={noop} />
          <Button label="Vouch" size="sm" onPress={noop} />
        </Row>
      </Sample>
      <Sample label="dangerText, then its ink confirm (the request popup, fixes F25)">
        <View style={{ gap: 8 }}>
          <Button label="Cancel request" variant="dangerText" block onPress={noop} />
          <Button label="Cancel request" variant="ink" block onPress={noop} />
          <Button label="Cancel request" variant="ink" block loading onPress={noop} />
        </View>
      </Sample>
      <Sample label="disabled, loading">
        <Row gap={8}>
          <Button label="Continue" disabled onPress={noop} />
          <Button label="Send" loading onPress={noop} />
        </Row>
      </Sample>
    </View>
  );
}

export default defineSection({ title: 'Button', file: 'src/components/Button.tsx', status: 'built', order: 20, Component: ButtonSection });
