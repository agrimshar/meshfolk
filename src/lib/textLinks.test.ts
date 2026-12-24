import { describe, expect, it } from 'vitest';

import { linkHost, linksIn, splitLinks } from './textLinks';

const urls = (text: string) => splitLinks(text).filter((p) => p.url).map((p) => [p.text, p.url]);

describe('splitLinks', () => {
  it('leaves a text without an address in one piece', () => {
    for (const text of ['Happy to. Thursday morning works.', '', ' ', 'e.g. 10.30 or 1.2/3, a.m./p.m., and/or', 'Node.js and Vue.js', 'one\ntwo']) {
      expect(splitLinks(text)).toEqual([{ text }]);
    }
  });

  it('finds an address in a sentence and keeps every character of the text', () => {
    const text = 'Look at https://example.com/a?b=1#c, then (www.example.org).\nOr figma.com/file/1!';
    expect(splitLinks(text).map((p) => p.text).join('')).toBe(text);
    expect(urls(text)).toEqual([
      ['https://example.com/a?b=1#c', 'https://example.com/a?b=1#c'],
      ['www.example.org', 'https://www.example.org'],
      ['figma.com/file/1', 'https://figma.com/file/1'],
    ]);
  });

  it('keeps http as http, and lowercases only the scheme and the host', () => {
    expect(urls('HTTP://Example.COM/Path')).toEqual([['HTTP://Example.COM/Path', 'http://example.com/Path']]);
  });

  it('keeps a bracket the address opened, drops one it did not', () => {
    expect(urls('(https://en.wikipedia.org/wiki/Mesh_(app))')).toEqual([
      ['https://en.wikipedia.org/wiki/Mesh_(app)', 'https://en.wikipedia.org/wiki/Mesh_(app)'],
    ]);
  });

  it('takes a bare name only with a common ending, or a country ending and a path', () => {
    expect(urls('meshfolk.app hello.world youtu.be/x1 thanks.so done.it')).toEqual([
      ['meshfolk.app', 'https://meshfolk.app'],
      ['youtu.be/x1', 'https://youtu.be/x1'],
    ]);
  });

  it('never links an email address', () => {
    expect(urls('sam@example.com, mailto:sam@example.com')).toEqual([]);
  });

  it('never links an address that can pass for another one', () => {
    // A user name before the host, a Cyrillic "а", other schemes, a machine on the network.
    for (const text of ['https://bank.com@evil.com/login', 'https://bаnk.com', 'javascript:alert(1)', 'file:///etc/hosts', 'http://localhost:8081', 'http://192.168.1.1/reset', 'https://-a.com', 'https://']) {
      expect(urls(text)).toEqual([]);
    }
  });

  it('stops at a backslash and at characters that turn text around', () => {
    expect(urls('https://good.com\\@evil.com')).toEqual([['https://good.com', 'https://good.com']]);
    expect(urls('https://good.com/\u202egpj.exe')).toEqual([['https://good.com/', 'https://good.com/']]);
  });

  it('shows the address as the browser asks for it', () => {
    expect(urls('https://de.wikipedia.org/wiki/Köln')).toEqual([['https://de.wikipedia.org/wiki/Köln', 'https://de.wikipedia.org/wiki/K%C3%B6ln']]);
    expect(urls('https://example.com/%20a/\ud83d')).toEqual([['https://example.com/%20a/\ud83d', 'https://example.com/%20a/%EF%BF%BD']]);
  });

  it('is quick on a full message with no spaces', () => {
    const started = performance.now();
    for (const text of ['a'.repeat(2000), 'a.'.repeat(1000), `https://${'a-'.repeat(996)}`, `https://a.com/${')'.repeat(1980)}`]) splitLinks(text);
    expect(performance.now() - started).toBeLessThan(500);
  });
});

it('linksIn: each address once, in order', () => {
  expect(linksIn('b.com a.com b.com')).toEqual(['https://b.com', 'https://a.com']);
  expect(linksIn('none')).toEqual([]);
});

it('linkHost: the site, for a menu line', () => {
  expect(linkHost('https://www.example.com:8080/a?b')).toBe('example.com');
  expect(linkHost('http://docs.example.com?x')).toBe('docs.example.com');
});
