// People, as every other answer shows them.
import { lookOf, MONSTERS, THINGS } from '../look.ts';
import { int, type Infer, list, object, oneOf, type Schema, text, uuid } from './schema.ts';

const joined = int(0, MONSTERS * THINGS - 1);
const monster = int(0, MONSTERS - 1);
const thing = int(0, THINGS - 1);

/**
 * How a person looks, as one number (src/lib/look.ts): `avatar` with the `wears` beside it. A saved
 * row holds the joined number and no `wears`; so does a server from before there was anything to
 * wear, and nothing is what everybody wore then.
 */
export const look: Schema<number> = {
  expected: joined.expected,
  read(value, path, issues, beside) {
    if (beside?.wears === undefined) return joined.read(value, path, issues);
    const before = issues.length;
    const face = monster.read(value, path, issues);
    const worn = thing.read(beside.wears, path.replace(/avatar$/, 'wears'), issues);
    return issues.length === before ? lookOf(face, worn) : face;
  },
};

export const person = object({
  id: uuid,
  first_name: text,
  avatar: look,
});
/** A person as others may see them in a list. avatar is a look, 0 to 79: pass it on to <Avatar> as it is. */
export type Person = Infer<typeof person>;

/** Stored form: lowercase, "angel-investing". */
export const tags = list(text);

export const connectionKind = oneOf('met', 'introduced');
export type ConnectionKind = Infer<typeof connectionKind>;
