import { P_SERVICES } from './legal.js';

// Kept apart from lib/legal.js so it loads only on the Partners site (LegalBox fetches it), never on the public pages
// Terms of use and privacy policy for marketers (the Partners site)
export const MARKETER_TERMS = [
  ['sparkle', 'Welcome', 'As an AGENTX marketer you bring landlords and hostel owners to AGENTX, and you earn from what they pay AGENTX.'],
  [
    'cash',
    'What you earn',
    'You earn 16% of what AGENTX earns from each landlord or hostel who signs up with your code, for their first 12 months: the 2% rent fee, landlord plans and hostel plans. Hostel fees, SMS packs and boosts earn nothing.',
  ],
  ['tag', 'Your code', 'An account is tied to your code once, when it signs up. It cannot be moved to you later.'],
  ['bank', 'Getting paid', 'Ask to be paid on your page. The AGENTX team sends what you earned to your MoMo number. AGENTX covers the transfer cost.'],
  [
    'flag',
    'Be honest',
    "Tell owners the truth about AGENTX and its prices. Don't sign anyone up without their say, or use someone else's code. AGENTX can stop paying on accounts that break this.",
  ],
];

export const MARKETER_PRIVACY = [
  ['file', 'What we keep', 'Your name, MoMo number, your code, the accounts you brought and the payments to you. We also keep the type of device you sign in on (like Chrome on Android), so you can see and sign out your devices.'],
  ['users', 'Who sees it', 'The AGENTX team sees your details to pay you. The owners you bring see only your code.'],
  P_SERVICES,
  ['shield', 'Keeping it safe', 'We store your details securely, and only people who need them for their work at AGENTX can see them.'],
  [
    'check',
    'Your choices',
    "Ask the AGENTX team to fix or delete your details at any time. We follow Ghana's Data Protection Act, 2012 (Act 843), and we never sell your information.",
  ],
];
