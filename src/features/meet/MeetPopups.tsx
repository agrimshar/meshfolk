import { useEffect } from 'react';

import { usePopupSwitch, useToast } from '@/components';
import { WaitingPopups } from '@/components/openPopups';

import { ReportPopup } from '@/features/safety/popups/ReportPopup';

import { useMeetPopups } from './hooks';
import { ConnectedPopup } from './popups/ConnectedPopup';
import { LinkAskPopup } from './popups/LinkAskPopup';
import { MetAgainPopup } from './popups/MetAgainPopup';

/**
 * What meeting someone brings up by itself, over whatever screen is open: Connected, Good to see
 * you again, and "Nora scanned your code" with its Report. Mounted once, beside the navigator (app/_layout.tsx).
 * One at a time, and never on top of a popup the person opened (useMeetPopups).
 */
export function MeetPopups() {
  const { popup, keyOf, over, overShown } = useMeetPopups();
  const { mounted, visible } = usePopupSwitch(popup, keyOf);
  const toast = useToast();

  useEffect(() => {
    if (!over) return;
    toast.show(over);
    overShown();
  }, [over, overShown, toast]);

  if (!mounted) return null;
  const key = keyOf(mounted);
  return (
    <WaitingPopups.Provider value>
      {mounted.kind === 'connected' ? <ConnectedPopup key={key} popup={mounted} visible={visible} /> : null}
      {mounted.kind === 'again' ? <MetAgainPopup key={key} popup={mounted} visible={visible} /> : null}
      {mounted.kind === 'ask' ? <LinkAskPopup key={key} popup={mounted} visible={visible} /> : null}
      {mounted.kind === 'report' ? (
        <ReportPopup key={key} visible={visible} person={mounted.person} linkAsk onReported={mounted.reported} onClose={mounted.close} />
      ) : null}
    </WaitingPopups.Provider>
  );
}
