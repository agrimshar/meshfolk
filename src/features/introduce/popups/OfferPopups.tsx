import { View } from 'react-native';

import { Button, ConfirmPopup, icons, MenuItem, Popup, usePopupSwitch } from '@/components';
import { profileMenuCopy } from '@/features/safety/model';
import { ReportPopup } from '@/features/safety/popups/ReportPopup';
import { useTheme } from '@/theme';

import type { OfferPopup, OffersModel } from '../useOffers';

/**
 * What opens over an offered introduction, one at a time: its menu (Report whoever offers it), the
 * report, and "Not now", which is asked once because it cannot be taken back.
 */
export function OfferPopups({ m }: { m: OffersModel }) {
  const { space } = useTheme();
  const { mounted, visible } = usePopupSwitch(m.popup, (p: OfferPopup) => `${p.kind}:${p.offer.id}`);
  if (!mounted) return null;
  const { kind, offer, notNow } = mounted;
  const { introducer } = offer;
  if (kind === 'report') return <ReportPopup visible={visible} person={introducer} onClose={m.closePopup} />;
  if (kind === 'notNow') {
    return (
      <ConfirmPopup
        visible={visible}
        onClose={m.closePopup}
        title={notNow.title}
        body={notNow.body}
        confirmLabel={notNow.confirm}
        cancelLabel={notNow.cancel}
        onConfirm={() => m.sayNotNow(offer.id)}
      />
    );
  }
  const copy = profileMenuCopy(introducer.firstName);
  return (
    <Popup
      visible={visible}
      onClose={m.closePopup}
      title={introducer.firstName}
      actions={<Button label={copy.cancel} variant="text" block onPress={m.closePopup} />}
    >
      <View style={{ marginTop: space[3], marginBottom: space[1] }}>
        <MenuItem first icon={icons.report} {...copy.report} onPress={() => m.open('report', offer)} />
      </View>
    </Popup>
  );
}
