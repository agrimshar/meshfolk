import { describe, expect, it } from 'vitest';

import type { ContactProfile, NetworkContact } from '@/lib/api.types';

import { pageOf, personVM, profileFromNetwork } from './personModel';

const contact: NetworkContact = {
  id: 's',
  first_name: 'Sam',
  avatar: 1,
  tags: ['product-design', 'figma'],
  kind: 'met',
  connected_at: '2026-11-12T18:00:00Z',
  introduced_by_name: null,
  last_active_at: '2026-11-12T18:00:00Z',
  closeness_rank: 1,
  note: 'Design Night',
};

describe('the page of a person', () => {
  it('says what somebody I met can help with, the tags I share filled', () => {
    const sam: ContactProfile = { ...profileFromNetwork(contact), bio: ' Product designer. ' } as ContactProfile;
    const vm = personVM(sam, ['figma']);
    expect(vm).toMatchObject({ firstName: 'Sam', weakTie: false, introducedLine: null });
    expect(vm.help).toMatchObject({ title: 'Come to Sam for', sentence: 'Product designer.' });
    expect(vm.help?.tags.map((t) => [t.label, t.tone])).toEqual([
      ['Product design', 'outline'],
      ['Figma', 'match'],
    ]);
  });
  it('says who introduced us, or nothing when they are gone', () => {
    const jia = profileFromNetwork({ ...contact, kind: 'introduced', introduced_by_name: 'Dev' });
    expect(personVM(jia, [])).toMatchObject({ weakTie: true, introducedLine: 'Introduced by Dev' });
    expect(personVM({ ...jia, introduced_by_name: null } as ContactProfile, []).introducedLine).toBeNull();
  });
  it('keeps a place for their sentence while it may still come', () => {
    const waiting = (over: Partial<NetworkContact>, loading: boolean) => personVM(profileFromNetwork({ ...contact, ...over }), [], loading).help?.waiting;
    expect(waiting({}, true)).toBe(true);
    expect(waiting({}, false)).toBe(false);
    // The page of somebody I was introduced to has no sentence at all.
    expect(waiting({ kind: 'introduced' }, true)).toBe(false);
  });
  it('has no empty section', () => {
    expect(personVM(profileFromNetwork({ ...contact, tags: [] }), []).help).toBeNull();
  });
  it('draws from the network list, my note with it, until the page has loaded', () => {
    expect(profileFromNetwork(contact)).toMatchObject({ kind: 'met', can_introduce: true, bio: null, note: 'Design Night' });
    expect(profileFromNetwork({ ...contact, kind: 'introduced' })).toMatchObject({ kind: 'introduced', can_introduce: false });
  });
});

describe('what the page draws', () => {
  const known = profileFromNetwork(contact);
  const loaded = { ...known, bio: 'Product designer.' } as ContactProfile;
  const failed = (code: string, data?: ContactProfile) => ({ data, isError: true, error: { code } });
  it('the page once it is here, else the person as the network list has them', () => {
    expect(pageOf({ data: loaded, isError: false, error: null }, known, true)).toEqual({ status: 'ready', data: loaded });
    expect(pageOf({ isError: false, error: null }, known, true)).toEqual({ status: 'ready', data: known });
    expect(pageOf({ isError: false, error: null }, undefined, true)).toEqual({ status: 'loading' });
  });
  it('still them when the page cannot load, so words being written stay', () => {
    expect(pageOf(failed('network'), known, true)).toEqual({ status: 'ready', data: known });
    expect(pageOf(failed('unknown'), undefined, true)).toEqual({ status: 'error' });
  });
  it('nobody I may not see, whatever this phone still has', () => {
    expect(pageOf(failed('not_allowed', loaded), known, true)).toEqual({ status: 'unavailable' });
    expect(pageOf({ isError: false, error: null }, undefined, false)).toEqual({ status: 'unavailable' });
  });
});
