import { usePathname } from 'expo-router';
import { TabList, Tabs, TabSlot, TabTrigger } from 'expo-router/ui';

import { TabBar, TabBarItem } from '@/components';
import { useInboxHasNew } from '@/features/inbox/hooks';
import { TipLayer } from '@/features/tips/TipLayer';

/**
 * The three tabs, each a stack. The glass tab bar floats over every screen in here and
 * hides on the camera. Screens outside app/(tabs) (person, intro, chat, profile) have no
 * tab bar.
 */
export default function TabsLayout() {
  const pathname = usePathname();
  const inboxHasNew = useInboxHasNew();
  return (
    <Tabs>
      <TipLayer>
        <TabSlot />
      </TipLayer>
      <TabList asChild>
        <TabBar hidden={pathname === '/meet/scan'}>
          <TabTrigger name="network" href="/network" asChild>
            <TabBarItem tab="network" />
          </TabTrigger>
          <TabTrigger name="meet" href="/meet" asChild>
            <TabBarItem tab="meet" />
          </TabTrigger>
          <TabTrigger name="inbox" href="/inbox" asChild>
            {/* No dot while Inbox is open (frames 22, 24, 30): its segments carry the dots there. */}
            <TabBarItem tab="inbox" dot={inboxHasNew && !pathname.startsWith('/inbox')} />
          </TabTrigger>
        </TabBar>
      </TabList>
    </Tabs>
  );
}
