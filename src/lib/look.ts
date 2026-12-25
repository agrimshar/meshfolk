// A look: one of the eight monsters and the thing it wears, as ONE number, 0 to 79. Every answer,
// cache and screen passes that number where it says `avatar` or `face`; only this file and the
// drawings (Avatar) take it apart. The server keeps the two in columns of their own (avatar, wears),
// because version 1 knows eight faces and nothing to wear.
//
// Below 8 a look is the bare monster, so a saved row from before there was anything to wear is right
// as it stands. Pure, without imports: the contract reads it in Node too.

/** The monsters, in "Pick your monster" order. */
export const MONSTERS = 8;
/** Nothing (0), and the nine things of assets/monsters/wears.ts. */
export const THINGS = 10;
const LOOKS = MONSTERS * THINGS;

export function lookOf(monster: number, thing: number): number {
  return monster + MONSTERS * thing;
}

/** Whole and in range, whatever comes in: a picture never crashes on bad data. */
function whole(look: number): number {
  return (((Math.trunc(look) || 0) % LOOKS) + LOOKS) % LOOKS;
}

export function monsterOf(look: number): number {
  return whole(look) % MONSTERS;
}

export function thingOf(look: number): number {
  return Math.floor(whole(look) / MONSTERS);
}

/**
 * "Another monster": the next face with another thing on. Pressing it goes through all 80 looks
 * before one comes back, the bare faces among them.
 */
export function nextLook(look: number): number {
  return (whole(look) + MONSTERS + 1) % LOOKS;
}

/** The look a new person gets, always with something on: the same each time for the same account. */
export function lookFromId(id: string | undefined): number {
  // FNV-1a. A sum of the characters would give near ids near looks.
  let hash = 0x811c9dc5;
  for (const char of id ?? '') hash = Math.imul(hash ^ char.charCodeAt(0), 0x01000193) >>> 0;
  return lookOf(hash % MONSTERS, 1 + (Math.floor(hash / MONSTERS) % (THINGS - 1)));
}

/** What each monster looks like, for somebody who does not see it. */
const monsters = [
  'Cream, two round eyes, smiling',
  'Cream, two small horns, half a smile',
  'Sandy, round ears, laughing with its eyes shut',
  'Green, three eyes, two little fangs',
  'Sandy, one big eye, smiling',
  'Pale green, raised eyebrows, surprised',
  'Cream, rosy cheeks, laughing',
  'Smooth, one antenna, sleepy eyes',
] as const;

/** Each thing by its name, and how it reads after a monster. Order: assets/monsters/wears.ts. */
const things = [
  { name: 'Nothing', worn: null },
  { name: 'Sprout', worn: 'a sprout on its head' },
  { name: 'Beanie', worn: 'in a beanie' },
  { name: 'Scarf', worn: 'in a scarf' },
  { name: 'Flower', worn: 'with a flower' },
  { name: 'Paper hat', worn: 'in a paper hat' },
  { name: 'Bow', worn: 'with a bow' },
  { name: 'Pencil', worn: 'a pencil behind its ear' },
  { name: 'Acorn cap', worn: 'in an acorn cap' },
  { name: 'Headphones', worn: 'with headphones' },
] as const;

/** "Green, three eyes, two little fangs". The thing is left out. */
export function monsterWords(look: number): string {
  return monsters[monsterOf(look)];
}

/** "Beanie". */
export function thingWords(thing: number): string {
  return things[thing].name;
}

/** "Green, three eyes, two little fangs, in a beanie". */
export function lookWords(look: number): string {
  const { worn } = things[thingOf(look)];
  return worn ? `${monsterWords(look)}, ${worn}` : monsterWords(look);
}
