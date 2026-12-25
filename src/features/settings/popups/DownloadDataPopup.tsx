import { Button, Popup } from '@/components';

import { useDownloadData } from '../dataHooks';

/**
 * Download my data, from Settings. First what it holds and what it does not, and "Get my data". Then
 * the popup changes in place: a page to read (the filled button) and a file for other apps, each
 * through the phone's share sheet or as a download. Mounted only while open: the data goes with it.
 */
export function DownloadDataPopup({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const m = useDownloadData();
  return (
    <Popup
      visible={visible}
      onClose={onClose}
      title={m.title}
      body={m.body}
      focusKey={m.prepare ? 'ask' : 'ready'}
      error={m.error}
      actions={
        m.prepare ? (
          <Button label={m.prepare.label} block loading={m.prepare.pending} onPress={m.prepare.press} />
        ) : (
          m.saves.map(({ key, label, pending, press }) => (
            <Button key={key} label={label} variant={key === 'page' ? 'primary' : 'tonal'} block loading={pending} onPress={press} />
          ))
        )
      }
    />
  );
}
