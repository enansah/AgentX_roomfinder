// small helpers shared by the staff pages

// "Kwesi Asante" -> "KA"
export const staffInitials = (name) =>
  String(name || '')
    .trim()
    .split(/\s+/)
    .map((w) => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

// "12 Dec, 14:05"
export const staffWhen = (t) => new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

// Manager or Support team, with the chip colours
export const roleLook = (role) => (role === 'manager' ? { text: 'Manager', cls: 'mgr' } : { text: 'Support team', cls: 'sup' });
