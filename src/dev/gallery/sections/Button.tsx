import { View } from 'react-native';

import { Button, ButtonRow, Card, icons } from '@/components';

import { defineSection } from '../types';
import { Row, Sample } from '../ui';

const noop = () => {};

function ButtonSection() {
  return (
    <View style={{ gap: 20 }}>
      <Sample label="primary, block, with icon (Meet: Scan)">
        <Button label="Scan" icon={icons.scan} block onPress={noop} />
      </Sample>
      <Sample label="ButtonRow: tonal + primary on the paper; from 130% text they stack">
        <ButtonRow>
          <Button label="Ignore" variant="tonal" block onPress={noop} style={{ flex: 1 }} />
          <Button label="Accept" block onPress={noop} style={{ flex: 1 }} />
        </ButtonRow>
      </Sample>
      <Sample label="the same on a card">
        <Card>
          <ButtonRow>
            <Button label="Ignore" variant="tonal" block onPress={noop} style={{ flex: 1 }} />
            <Button label="Accept" block onPress={noop} style={{ flex: 1 }} />
          </ButtonRow>
        </Card>
      </Sample>
      <Sample label="danger: takes something away for good. Next to it: ink closes, primary gives">
        <View style={{ gap: 8 }}>
          <Button label="Block" variant="danger" block onPress={noop} />
          <Button label="Ignore" variant="ink" block onPress={noop} />
          <Button label="Accept" block onPress={noop} />
          <Button label="Delete account" variant="danger" block loading onPress={noop} />
          <Button label="Cancel request" variant="dangerText" block onPress={noop} />
        </View>
      </Sample>
      <Sample label="a label that does not fit wraps; a pair keeps one height">
        <View style={{ gap: 8 }}>
          <Button label="Ask Sam to introduce you to someone who knows fundraising" icon={icons.ai} block onPress={noop} />
          <ButtonRow>
            <Button label="Message" variant="tonal" icon={icons.message} block onPress={noop} style={{ flex: 1 }} />
            <Button label="Ask again at 12:40 tomorrow" block onPress={noop} style={{ flex: 1 }} />
          </ButtonRow>
          <ButtonRow fit>
            <Button label="Message" block onPress={noop} style={{ flexGrow: 1, flexShrink: 1 }} />
            <Button label="Ask Sam for help" variant="tonal" block onPress={noop} style={{ flexGrow: 1, flexShrink: 1 }} />
          </ButtonRow>
        </View>
      </Sample>
      <Sample label="ink, outline, glass, text">
        <View style={{ gap: 8 }}>
          <Button label="Pass" variant="ink" block onPress={noop} />
          <Button label="Continue with Google" variant="outline" glyph="google" block onPress={noop} />
          <Button label="Continue with Apple" glyph="apple" block onPress={noop} />
          <Button label="All people" variant="glass" size="sm" icon={icons.allPeople} onPress={noop} style={{ alignSelf: 'center' }} />
          <Button label="Not yet" variant="text" block onPress={noop} />
          <Button label="Continue with email" variant="text" strong block onPress={noop} />
        </View>
      </Sample>
      <Sample label="sm: Ask Dev, Message, Introduce">
        <Row gap={8}>
          <Button label="Ask Dev" size="sm" haptic onPress={noop} />
          <Button label="Message" variant="outline" size="sm" accessibilityLabel="Message Sam" onPress={noop} />
          <Button label="Introduce" size="sm" onPress={noop} />
        </Row>
      </Sample>
      <Sample label="disabled, loading">
        <Row gap={8}>
          <Button label="Continue" disabled onPress={noop} />
          <Button label="Send" loading onPress={noop} />
          <Button label="Ignore" variant="tonal" disabled onPress={noop} />
        </Row>
      </Sample>
    </View>
  );
}

export default defineSection({ title: 'Button', file: 'src/components/Button.tsx', status: 'built', order: 20, Component: ButtonSection });
