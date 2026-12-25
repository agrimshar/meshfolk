// What I can do in one chat besides writing: mute, report, block, remove, delete and leave. Which
// popup is open, whom or what it is about, and the words of each.
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { useToast } from '@/components';
import type { ChatDetail, NetworkContact } from '@/lib/api.types';
import { api } from '@/lib/backend';
import { errorText } from '@/lib/errors';
import { nav, routes } from '@/lib/nav';
import { queryKeys } from '@/lib/queryKeys';

import type { Thankable } from '../introduce/madeModel';
import { thankCopy } from '../introduce/madeModel';
import { useThanksHere } from '../introduce/useThanks';
import type { ReportedMessage } from '../safety/hooks';
import {
  blockApartBody,
  blockedHereLine,
  blockHereBody,
  chatCopy,
  chatPeople,
  deleteChatCopy,
  directMenu,
  focusMember,
  groupMenu,
  personMenu,
  type ChatPersonVM,
  type DirectMenuVM,
  type GroupMenuVM,
  type PersonMenuVM,
} from './model';
import type { ChatItemVM } from './thread';
import { useChatActions } from './useChatActions';

export type ChatPopup = 'menu' | 'people' | 'person' | 'report' | 'leave' | 'remove' | 'block' | 'delete' | 'thank';

type Person = { id: string; firstName: string };

/** A confirm popup's words, its action and how that went. */
export type ConfirmModel = {
  title: string;
  body: string;
  confirmLabel: string;
  cancelLabel: string;
  confirm: () => void;
  pending: boolean;
  error: string | null;
};

type MenuActions = {
  /** Muted now: the item reads "Unmute", with its own icon. */
  muted: boolean;
  toggleMute: () => void;
  openReport: () => void;
  openBlock: () => void;
  error: string | null;
};

export type ChatMenusModel = {
  popup: ChatPopup | null;
  closePopup: () => void;
  openMenu: () => void;
  openPeople: () => void;
  /** A group chat I am still in. */
  menu:
    | (GroupMenuVM & MenuActions & { openPeople: () => void; openLeave: () => void; /** "Thank Sam", while I have not. */ thank: { label: string; onPress: () => void } | null })
    | null;
  /** A direct chat I am still in. */
  directMenu: (DirectMenuVM & MenuActions & { viewProfile: () => void; openRemove: () => void; openDelete: () => void }) | null;
  people: ChatPersonVM[];
  /** A row of "People in this chat": their profile, or what I can do about them. */
  pressPerson: (person: ChatPersonVM) => void;
  /** Somebody in the group chat who is not in my network. */
  personMenu: (PersonMenuVM & { openReport: () => void; openBlock: () => void }) | null;
  openPerson: (href: string) => void;
  /** Report one message, from its own menu. */
  reportMessage: (messageId: number) => void;
  /** Whom Report, Block and Remove are about. */
  subject: Person | null;
  /** The message the report is about, or null for the person. */
  reported: ReportedMessage | null;
  /** The Block confirm's words in a group chat, and for somebody who is not in my network; else the usual ones. */
  blockBody: string | undefined;
  onBlocked: () => void;
  onRemoved: () => void;
  /** The introduction the open thank-you is about. */
  thanks: Thankable | null;
  leave: ConfirmModel;
  deleteChat: ConfirmModel;
};

export function useChatMenus(input: {
  conversationId: string;
  detail: ChatDetail | undefined;
  /** A direct chat: the other person, while they are in my network. There is a profile to open then, and something to remove. */
  contact: Pick<NetworkContact, 'kind'> | undefined;
  /** The thread, to find the words of a message that is reported. */
  items: readonly ChatItemVM[];
  /** Before I leave or delete: "stopped typing" is refused afterwards. */
  stopTyping: () => void;
}): ChatMenusModel {
  const { conversationId, detail: d, contact, items, stopTyping } = input;
  const toast = useToast();
  const [popup, setPopup] = useState<ChatPopup | null>(null);
  // Set by whatever opens a popup about somebody else than the person the chat is about.
  const [about, setAbout] = useState<{ person: Person; message: ReportedMessage | null } | null>(null);
  const [personId, setPersonId] = useState<string | null>(null);

  const focus = d && focusMember(d);
  const isMember = Boolean(d && !d.me.left_at);
  const isGroup = d?.kind === 'intro';
  const canThank = useThanksHere(conversationId, isGroup && isMember);
  const [thanks, setThanks] = useState<Thankable | null>(null);
  const focusPerson = focus ? { id: focus.id, firstName: focus.first_name } : null;

  // Asked when a menu opens, since nothing else in a group chat says that I blocked somebody in it.
  const blockedQuery = useQuery({
    queryKey: queryKeys.blocked,
    queryFn: () => api.getBlocked(),
    enabled: isGroup && (popup === 'menu' || popup === 'people'),
  });
  const blocked = (blockedQuery.data ?? []).map((p) => p.id);

  const close = () => setPopup(null);
  const openAbout = (next: 'report' | 'block', person: Person | null, message: ReportedMessage | null = null) => () => {
    if (!person) return;
    setAbout({ person, message });
    setPopup(next);
  };
  const forFocus = (next: ChatPopup) => () => {
    setAbout(null);
    setPopup(next);
  };
  const openPerson = (href: string) => {
    close();
    nav.push(href);
  };
  const { mute, leave, remove, closeChat } = useChatActions({ conversationId, stopTyping, close });

  const confirmModel = (copy: { title: string; body: string; confirm: string; cancel: string }, action: typeof leave): ConfirmModel => ({
    title: copy.title,
    body: copy.body,
    confirmLabel: copy.confirm,
    cancelLabel: copy.cancel,
    pending: action.isPending,
    error: action.error ? errorText(action.error, 'chat') : null,
    confirm: () => {
      if (!action.isPending) action.mutate();
    },
  });

  const actions: MenuActions = {
    muted: Boolean(d?.me.muted),
    toggleMute: () => {
      if (d && !mute.isPending) mute.mutate(!d.me.muted);
    },
    openReport: forFocus('report'),
    openBlock: forFocus('block'),
    error: mute.error ? errorText(mute.error, 'chat') : null,
  };
  const people = d ? chatPeople(d.members, blocked) : [];
  const member = d?.members.find((m) => m.id === personId);
  const memberPerson = member ? { id: member.id, firstName: member.first_name } : null;
  const subject = about?.person ?? focusPerson;

  return {
    popup,
    closePopup: close,
    openMenu: () => {
      mute.reset();
      setPopup('menu');
    },
    openPeople: () => setPopup('people'),
    menu:
      isGroup && focus && isMember
        ? {
            ...groupMenu(focus, { muted: actions.muted, blocked: blocked.includes(focus.id), alone: people.length === 0 }),
            ...actions,
            openPeople: () => setPopup('people'),
            openLeave: forFocus('leave'),
            thank: canThank
              ? {
                  label: thankCopy(canThank).thank,
                  onPress: () => {
                    setThanks(canThank);
                    setPopup('thank');
                  },
                }
              : null,
          }
        : null,
    directMenu:
      d?.kind === 'direct' && focus && isMember
        ? {
            ...directMenu(focus, actions.muted, Boolean(contact)),
            ...actions,
            viewProfile: () => openPerson(contact?.kind === 'introduced' ? routes.intro(focus.id) : routes.person(focus.id)),
            openRemove: forFocus('remove'),
            openDelete: forFocus('delete'),
          }
        : null,
    people,
    pressPerson: (person) => {
      if (person.href) return openPerson(person.href);
      setPersonId(person.id);
      setPopup('person');
    },
    personMenu: member
      ? {
          ...personMenu(member, blocked.includes(member.id)),
          openReport: openAbout('report', memberPerson),
          openBlock: openAbout('block', memberPerson),
        }
      : null,
    openPerson,
    reportMessage: (messageId) => {
      const item = items.find((i) => i.type === 'bubble' && i.messageId === messageId);
      if (item?.type !== 'bubble' || !item.authorId) return;
      openAbout('report', { id: item.authorId, firstName: item.author }, { id: messageId, text: item.text })();
    },
    subject,
    reported: about?.message ?? null,
    blockBody: !subject ? undefined : isGroup ? blockHereBody(subject.firstName) : contact ? undefined : blockApartBody(subject.firstName),
    onBlocked: () => {
      if (d?.kind === 'direct') return closeChat();
      if (subject) toast.show(blockedHereLine(subject.firstName));
    },
    onRemoved: closeChat,
    thanks,
    leave: confirmModel(chatCopy.leaveConfirm, leave),
    deleteChat: confirmModel(deleteChatCopy(focus?.first_name ?? ''), remove),
  };
}
