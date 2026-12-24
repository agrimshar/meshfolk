import { describe, expect, it } from 'vitest';

import { meantDomain, withDomain } from './mailTypo';

describe('"Did you mean gmail.com?"', () => {
  it('asks after one slip in the name of a common mail service: a letter missing, double, wrong, or two swapped', () => {
    for (const domain of ['gmial.com', 'gmai.com', 'gamil.com', 'gnail.com', 'gmaill.com', 'gmal.com', 'GMIAL.com']) {
      expect(meantDomain(`tom@${domain}`), domain).toBe('gmail.com');
    }
    expect(meantDomain('tom@hotmial.com')).toBe('hotmail.com');
    expect(meantDomain('tom@outlok.com')).toBe('outlook.com');
    expect(meantDomain('tom@yaho.com')).toBe('yahoo.com');
    expect(meantDomain('tom@iclod.com')).toBe('icloud.com');
    expect(meantDomain('tom@protonmial.com')).toBe('protonmail.com');
  });

  it('and after a slip in ".com", alone or with the one in the name', () => {
    for (const domain of ['gmail.con', 'gmail.co', 'gmail.cm', 'gmail.comm', 'gmail.vom', 'gmial.con']) {
      expect(meantDomain(`tom@${domain}`), domain).toBe('gmail.com');
    }
  });

  it('never about an address that is right, nor about a service whose own name is close to another', () => {
    const real = ['gmail.com', 'googlemail.com', 'mail.com', 'email.com', 'ymail.com', 'gmx.com', 'gmx.de', 'web.de', 'me.com', 'live.com', 'aol.com', 'cloud.com'];
    const abroad = ['hotmail.co.uk', 'hotmail.fr', 'yahoo.co.jp', 'yahoo.ca', 'yahoo.de', 'outlook.de', 'mail.ru', 'gmail.de'];
    for (const domain of [...real, ...abroad, 'meshfolk.test', 'example.org', 'camel.com']) {
      expect(meantDomain(`tom@${domain}`), domain).toBeNull();
    }
  });

  it('leaves what is no address to the form', () => {
    for (const typed of ['', 'tom', 'tom@', '@gmial.com', 'tom@gmial']) expect(meantDomain(typed), typed).toBeNull();
  });

  it('changes what is after the last @ and nothing before it', () => {
    expect(withDomain(' Tom.O+news@gmial.com ', 'gmail.com')).toBe('Tom.O+news@gmail.com');
  });
});
