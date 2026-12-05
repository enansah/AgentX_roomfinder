// Ghana phone numbers: 10 digits starting with 0, e.g. 0244556677.
// Turns "024 455 6677" or "+233244556677" into "0244556677", or returns null if it isn't valid.
export function cleanPhone(input) {
  let p = String(input || '').replace(/[\s-]/g, '');
  if (p.startsWith('+233')) p = '0' + p.slice(4);
  else if (p.startsWith('233') && p.length === 12) p = '0' + p.slice(3);
  return /^0[235]\d{8}$/.test(p) ? p : null;
}
