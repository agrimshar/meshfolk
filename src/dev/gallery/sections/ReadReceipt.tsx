import { View } from 'react-native';

import { ReadReceipt } from '@/components';

import { defineSection } from '../types';

function ReadReceiptSection() {
  return (
    <View>
      <ReadReceipt text="Sending" />
      <ReadReceipt text="Read 12:41" />
      <ReadReceipt text="Read by Sam and Priya" />
      <ReadReceipt text="12:41" side="left" />
    </View>
  );
}

export default defineSection({ title: 'ReadReceipt', file: 'src/components/ReadReceipt.tsx', status: 'built', order: 50.1, Component: ReadReceiptSection });
