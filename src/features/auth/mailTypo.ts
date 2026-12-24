// "Did you mean gmail.com?": one slip in the name of a common mail service. An account made with
// such an address can never be recovered: the code for a new password goes to somebody else. Pure.

/** Their addresses end in .com; the same names with another ending are other places. */
const SERVICES = ['gmail', 'googlemail', 'hotmail', 'outlook', 'yahoo', 'icloud', 'protonmail'];
/** Real services one letter away from one of those. */
const REAL = ['mail', 'email', 'ymail', 'zmail', 'cloud'];
/** ".com" with one slip. */
const COM = ['com', 'con', 'co', 'cm', 'om', 'comm', 'coom', 'ccom', 'cmo', 'ocm', 'vom', 'xom', 'cim', 'cpm', 'cok'];

/** The same, or one letter missing, too many or wrong, or two swapped. */
function oneSlip(typed: string, meant: string): boolean {
  if (typed === meant) return true;
  let i = 0;
  while (typed[i] === meant[i]) i += 1;
  const rest = (skipTyped: number, skipMeant: number) => typed.slice(i + skipTyped) === meant.slice(i + skipMeant);
  return rest(1, 1) || rest(1, 0) || rest(0, 1) || (typed[i] === meant[i + 1] && typed[i + 1] === meant[i] && rest(2, 2));
}

/** "gmail.com" for "tom@gmial.com"; null when there is nothing to ask. */
export function meantDomain(email: string): string | null {
  const [, name, ending] = /^[^\s@]+@([^\s@.]+)\.([a-z]+)$/.exec(email.trim().toLowerCase()) ?? [];
  if (!name || !ending || !COM.includes(ending) || REAL.includes(name)) return null;
  const service = SERVICES.find((s) => oneSlip(name, s));
  return service && `${service}.com` !== `${name}.${ending}` ? `${service}.com` : null;
}

export function withDomain(email: string, domain: string): string {
  return `${email.trim().replace(/@[^@]*$/, '')}@${domain}`;
}
