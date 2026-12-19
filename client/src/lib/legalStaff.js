import { P_SERVICES } from './legal.js';

// DRAFT for the owner to review (not checked by a lawyer): terms of use and privacy policy for AGENTX staff.
// Kept apart from lib/legal.js so it loads only on the staff site (LegalBox fetches it), never on the public pages or apps.
export const STAFF_TERMS = [
  ['sparkle', 'Welcome', 'As AGENTX staff you help renters, landlords, students and hostels, check IDs and rooms, and keep AGENTX safe. These are the rules for that work.'],
  [
    'lock',
    'Keep people’s information private',
    'You see private things: Ghana Card pictures, chats, phone numbers, rent and payments. Use them only for the job in front of you. Never share them, copy them, screenshot them or take them outside AGENTX.',
  ],
  [
    'shield',
    'Your account',
    'Your account is yours alone. Use your own email, password and phone code, never share them, and never sign in for someone else. Sign out when you use a shared device. Tell your manager straight away if you think someone else got in.',
  ],
  [
    'heart',
    'With users',
    'Be polite, honest and quick. Don’t ask users for money or their passwords, and don’t make deals with them outside AGENTX. Pass anything you can’t sort out to your manager.',
  ],
  [
    'clock',
    'Online and Away',
    'You show as Online while the staff site is open on one of your devices. Help chats go to staff who are Online. Only managers can set themselves to Away.',
  ],
  [
    'cash',
    'Your pay',
    'Your manager sets your monthly pay and the support bonus, which you get in a month when your chat stars and reply times meet the rule shown on your Profile. You also earn a share (5% unless your manager sets another) of what AGENTX earns from the accounts brought by marketers you added. For Support, shares of GH₵10 or more are sent to your MoMo every Monday; smaller amounts wait for the next Monday.',
  ],
  ['list', 'We keep a record', 'What you do on the staff site (signing in, checks, changes, payouts) is saved in the staff log. You can see your own; managers can see everyone’s.'],
  [
    'logout',
    'When access ends',
    'A manager can remove your access at any time. You are signed out and can’t sign in again, and what you saw stays private after you leave. Ask your manager about any pay still owed.',
  ],
];

export const STAFF_PRIVACY = [
  ['file', 'What we keep', 'Your name, email, phone number (your pay goes to it by MoMo), your photo if you add one, your chats with users, your ratings, your pay and the staff log.'],
  ['users', 'Who sees it', 'Managers see all of it. Users see your first name in help chats. Other staff see your name and whether you are Online.'],
  P_SERVICES,
  ['shield', 'Keeping it safe', 'Your password is stored scrambled, sign-ins need a code sent to your phone, and only you and the managers can see your staff log.'],
  ['check', 'Your choices', "Ask a manager to fix your details. After you leave, a manager can delete your details for good. We follow Ghana's Data Protection Act, 2012 (Act 843)."],
];
