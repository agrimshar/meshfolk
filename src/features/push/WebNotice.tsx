import { Linking } from 'react-native';

import { Button, ListRow, ListSection, Popup } from '@/components';

import { useWebNoticePopup, webNoticeWords } from './webNotice';
import { webNoticeCopy } from './webNoticeModel';

/**
 * Settings on the web, where a phone has its switches: "Here you only hear when you open meshfolk" and
 * what to do about it. With the app in this phone's store a second row opens it. Without a title: there
 * is nothing to set. Null on a phone.
 */
export function WebNoticeSection() {
  const words = webNoticeWords();
  if (!words) return null;
  const { store } = words;
  return (
    <ListSection>
      <ListRow label={webNoticeCopy.title} sub={words.body} />
      {store ? <ListRow label={webNoticeCopy.getApp} chevron onPress={() => void Linking.openURL(store)} /> : null}
    </ListSection>
  );
}

/** The same words, from the card on Network (useWebNotice). Mounted once, by PushHost. */
export function WebNoticePopup() {
  const { visible, words, close } = useWebNoticePopup();
  return (
    <Popup
      visible={visible}
      onClose={close}
      title={webNoticeCopy.title}
      body={words?.body}
      actions={<Button label={webNoticeCopy.close} variant="outline" block onPress={close} />}
    />
  );
}
