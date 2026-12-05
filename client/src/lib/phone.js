// Formats a Ghana number as the user types: "0244556677" → "024 455 6677"
export function typePhone(value) {
  const d = String(value || '').replace(/\D/g, '').slice(0, 10);
  return [d.slice(0, 3), d.slice(3, 6), d.slice(6)].filter(Boolean).join(' ');
}

// true for 10 digits starting with 02, 03 or 05
export const phoneOk = (value) => /^0[235]\d{8}$/.test(String(value || '').replace(/\s/g, ''));
