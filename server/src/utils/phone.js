// Normalises phone numbers to E.164. Sri Lankan local formats become +94.
//   0771234567  -> +94771234567
//   771234567   -> +94771234567
//   94771234567 -> +94771234567
//   +447700900123 stays as it is
export function normalizePhone(input) {
  if (!input) return null;
  const s = String(input).trim();
  let d = s.replace(/\D/g, '');
  if (!d) return null;
  if (s.startsWith('+')) return d.length >= 8 && d.length <= 15 ? `+${d}` : null;
  if (d.startsWith('00')) d = d.slice(2);
  if (d.length === 10 && d.startsWith('0')) return `+94${d.slice(1)}`;
  if (d.length === 9 && d.startsWith('7')) return `+94${d}`;
  if (d.length === 11 && d.startsWith('94')) return `+${d}`;
  return d.length >= 8 && d.length <= 15 ? `+${d}` : null;
}
