import { useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';

import { QRCode } from '@/components';
import { useTheme } from '@/theme';

import { defineSection } from '../types';
import { Row, Sample } from '../ui';

// Fixed links so screenshots decode to a known value. tests/e2e/qrcode-scan.mjs
// holds the same two strings. Tokens are 32 random bytes in base64url (43 characters),
// as create_qr_token() makes them.
/** A production-length link: a 16-character host, 70 characters in all. */
const QR_SAMPLE_PRODUCTION = 'https://app.meshfolk.com/c/jDseeMON8y8f1_4UE3d2Dvt3NlvqcbtKby8-cw7uiYk';
/** Stress case: a 60-character host, 114 characters in all. */
const QR_SAMPLE_LONG_HOST =
  'https://connect.meshfolk-staging-euw12.preview.long-example-host.net/c/KGPHgXdgpkUFPjYkUykdzGSsGmB9L3gKTyEa3Mz6kF4';

/**
 * `?qr=<link>` (repeatable) adds more codes after the two samples, for scan sweeps over
 * many tokens in one page load. `?qrSize=min` draws every code at Meet's smallest size on a
 * short window (layout.meetCodeMin) instead of 240; the last sample always shows it.
 */
function QRCodeSection() {
  const theme = useTheme();
  const { qr, qrSize } = useLocalSearchParams<{ qr?: string | string[]; qrSize?: string }>();
  const extra = qr === undefined ? [] : Array.isArray(qr) ? qr : [qr];
  const size = qrSize === 'min' ? theme.layout.meetCodeMin : undefined;
  return (
    <Row gap={24} align="flex-start">
      <Sample label="Production length, 70 characters">
        <View testID="qr-production">
          <QRCode value={QR_SAMPLE_PRODUCTION} size={size} />
        </View>
      </Sample>
      <Sample label="60-character host, 114 characters">
        <View testID="qr-long-host">
          <QRCode value={QR_SAMPLE_LONG_HOST} size={size} />
        </View>
      </Sample>
      {extra.map((value, i) => (
        <Sample key={`${i}-${value}`} label={`qr param ${i + 1}, ${value.length} characters`}>
          <View testID={`qr-extra-${i}`}>
            <QRCode value={value} size={size} />
          </View>
        </Sample>
      ))}
      <Sample label={`Meet on a short window: ${theme.layout.meetCodeMin}px (layout.meetCodeMin)`}>
        <QRCode value={QR_SAMPLE_PRODUCTION} size={theme.layout.meetCodeMin} />
      </Sample>
    </Row>
  );
}

export default defineSection({ title: 'QRCode', file: 'src/components/QRCode.tsx (owned by the QR agent)', status: 'built', order: 60.1, Component: QRCodeSection });
