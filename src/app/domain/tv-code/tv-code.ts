/** A TV code is this many digits, all numbers: a TV remote has a number pad and little else. */
const TV_CODE_LENGTH = 6;

/** What was typed or pasted, reduced to its digits and cut at the code length (spaces, dashes and letters fall away). */
export function normalizeTvCode(input: string): string {
  return input.replace(/\D/g, '').slice(0, TV_CODE_LENGTH);
}

export function isCompleteTvCode(code: string): boolean {
  return code.length === TV_CODE_LENGTH && /^[0-9]+$/.test(code);
}

/** The code in two groups to read and type, for example `482173` becomes `482 173`. */
export function formatTvCode(code: string): string {
  const half = TV_CODE_LENGTH / 2;
  return code.length > half ? `${code.slice(0, half)} ${code.slice(half)}` : code;
}
