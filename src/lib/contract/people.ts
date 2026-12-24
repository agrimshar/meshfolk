// People, as every other answer shows them.
import { int, type Infer, list, object, oneOf, text, uuid } from './schema.ts';

export const person = object({
  id: uuid,
  first_name: text,
  avatar: int(0, 7),
});
/** A person as others may see them in a list. avatar is a monster face, 0 to 7. */
export type Person = Infer<typeof person>;

/** Stored form: lowercase, "angel-investing". */
export const tags = list(text);

export const connectionKind = oneOf('met', 'introduced');
export type ConnectionKind = Infer<typeof connectionKind>;
