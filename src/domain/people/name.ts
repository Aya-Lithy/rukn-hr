/** Words that are only half a first name: Abdel Rahman, عبد الرحمن, Abu Bakr, أبو بكر. */
const halves = new Set(['abd', 'abdel', 'abdul', 'abdal', 'abu', 'abo', 'عبد', 'أبو', 'ابو']);

/**
 * The name to greet someone with. Cutting عبد الرحمن after the first word would call him "servant", which is
 * not a mistake a person forgets.
 */
export function firstName(name: string): string {
  const [first = '', second] = name.trim().split(/\s+/);
  return second && halves.has(first.toLowerCase()) ? `${first} ${second}` : first;
}
