// (0.45.0) An agent mark's form, checked where it is registered (the element's registerAgentMarks, before its stack part has
// loaded, and the engine's own): SVG markup for the inside of a 24 × 24 box (an icon's viewBox="0 0 24 24", without the <svg>
// itself), and, where its inks need it, a variant for dark mode in the same form.

export type AgentMark = string | { light: string; dark?: string };
const NAME = /^[A-Za-z][\w-]*$/;

/** the marks as the engine keeps them ({ light, dark? } by name), or an Error naming what is wrong with one */
export function agentMarksOf(marks: Record<string, AgentMark>): Record<string, { light: string; dark?: string }> {
  if (!marks || typeof marks !== 'object' || Array.isArray(marks)) throw new Error('registerAgentMarks: { name: markup } or { name: { light, dark? } }');
  const out: Record<string, { light: string; dark?: string }> = {};
  for (const [name, m] of Object.entries(marks)) {
    if (!NAME.test(name)) throw new Error(`registerAgentMarks: "${name}" is not a mark's name (letters, digits, - and _, starting with a letter)`);
    const v = typeof m === 'string' ? { light: m } : m;
    if (!v || typeof v !== 'object' || typeof v.light !== 'string' || (v.dark !== undefined && typeof v.dark !== 'string')) throw new Error(`registerAgentMarks: "${name}" is markup, or { light: markup, dark?: markup }`);
    for (const [which, s] of [['light', v.light], ['dark', v.dark]] as const) {
      if (s === undefined) continue;
      if (!s.trim()) throw new Error(`registerAgentMarks: "${name}" (${which}) is empty`);
      if (/<svg[\s>]/i.test(s)) throw new Error(`registerAgentMarks: "${name}" (${which}) is a whole <svg>: give what goes inside it, drawn in a 24 × 24 box (an icon of another size: in a <g transform="scale(…)"> to 24 × 24)`);
      // (the pattern written so: a bundle may not hold that tag's opening, so that a page can inline it)
      if (/<scr[i]pt[\s>]|<foreignObject[\s>]|\son\w+\s*=/i.test(s)) throw new Error(`registerAgentMarks: "${name}" (${which}) holds a script, an event handler or foreign content: a mark is drawing only`);
    }
    out[name] = v.dark === undefined ? { light: v.light } : { light: v.light, dark: v.dark };
  }
  return out;
}
