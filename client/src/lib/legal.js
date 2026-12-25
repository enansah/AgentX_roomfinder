// Terms of use and privacy policies for every AGENTX side (landlords, renters, hostel managers, students, marketers).
export const LEGAL_DATE = '22 December 2026';

// privacy sections more than one side shares
const P_ID_CHECK = [
  'shield',
  'Your Ghana Card check',
  "To check you're who you say you are, we ask for a photo of your Ghana Card and a selfie. They're stored privately, used only to verify your identity, and deleted 30 days after your check is approved.",
];
const P_MESSAGES = [
  'chat',
  'Messages',
  'Your chats with landlords, tenants and AGENTX support are stored so you can read them again. Voice notes are deleted after 90 days. A message you delete is removed.',
];
const P_ALERTS = [
  'bell',
  'Alerts and email',
  'If you turn on alerts, we keep a code from your browser so we can reach that device. If you give an email for reply alerts, we use it only to tell you about new replies.',
];
const P_AI = [
  'search',
  'Ask AI',
  "When you use Ask AI to search, what you type is sent to an AI service so it can understand what you're looking for. Please don't type personal details there.",
];
const P_REVIEWS = [
  'star',
  'Reviews',
  'A review you write shows your first name, the first letter of your last name and when you stayed, never your number. It stays up while the place is on AGENTX. The AGENTX team can hide a review that breaks the rules, and keeps a note of who hid it and why.',
];
const P_AREAS = ['pin', 'Saved areas', 'If you save an area for New rooms alerts, we keep it, with the budget and room type you chose, until you remove it.'];
export const P_SERVICES = [
  'globe',
  'Services we use',
  'Paystack handles payments. Cloudinary stores photos and files. Arkesel sends our texts and Brevo our emails. Neon keeps our database, on servers outside Ghana, and Render runs the app. Cloudflare connects internet calls. AI services (Groq, Google Gemini and OpenRouter) only get the words of an AI search. Maps come from Esri (ArcGIS) and OpenStreetMap. Sentry gets error reports when something breaks, without your name, number, messages or IP address.',
];


export const LANDLORD_TERMS = [
  ['sparkle', 'Welcome', "AGENTX connects you straight to tenants, with no agents in between. Here's how it works."],
  [
    'home',
    'Your listings',
    "Only list rooms you own or have the right to rent out. Keep the price, photos and details true, and mark a room as taken once it's rented.",
  ],
  [
    'calendar',
    'Your plan',
    "Your first month is free. After that, AGENTX charges GH₵49 a month for your rooms on the map and your tenant and rent page. You can pay 1, 3, 6 or 12 months at a time with MoMo, or add a card. If you add a card, you pay one month first, and the card is then charged GH₵49 plus the payment provider's 1.95% every 30 days until you turn it off. We remind you 3 days before each charge. If a charge fails, we try again 2 and 5 days after the first try. Turn off renewal or remove the card any time in Your plan: it stops at once and the days you paid for stay. Paystack keeps the card details; AGENTX keeps only the card type, its last 4 digits, its expiry date and a code that lets us charge it. If you don't pay within 7 days of the due date, your account becomes read only until you pay: you show as offline, and you can't accept or decline room requests, reply to messages, take calls or text your tenants, and your tenant tools become view only. Your tenants can still pay you rent in the app, and your rooms may be removed from the map while it stays unpaid.",
  ],
  [
    'cash',
    'The fee',
    "When rent is paid through the app, AGENTX keeps 2%. While your monthly plan is paid, AGENTX keeps nothing. The tenant pays the payment provider's 1.95%, so it never comes out of your rent. Rent paid in cash or outside the app has no AGENTX fee. The fee shows on every receipt, and AGENTX tells you at least 30 days before it changes.",
  ],
  ['users', 'Your tenants', "Only add tenants who agree to it. Treat them fairly and follow Ghana's rent laws."],
  ['flag', 'No viewing fees', "Don't charge viewing fees or let anyone charge them for you. Listings that do may be taken down."],
  [
    'star',
    'Reviews',
    "Tenants who rented from you through AGENTX can review you after a month, or when they move out. You can reply once to each review, in public. You can't delete reviews, but you can report one that is rude, untrue or shares personal details, and the AGENTX team will check it. Never pressure or pay anyone for a review.",
  ],
];

export const LANDLORD_PRIVACY = [
  ['file', 'What we keep', 'Your name, phone number, email if you gave one, Ghana Card number, payout details and your listings. If you add a card to pay your plan, its type, last 4 digits and expiry date. We also keep the type of device you sign in on (like Chrome on Android), so you can see and sign out your devices.'],
  ['pin', 'Someone at the house', "If you ask someone at the house to add a room's location or photos, we use their name and number only to send them the link. The number is deleted when the link ends."],
  ['users', 'Who sees it', "Renters see your first name, that you're verified, and your listings. Your number is shared only when someone calls you."],
  ['users', "Your tenants' details", "You'll see the details of tenants you add. Keep them private and use them only for the tenancy."],
  ['star', 'Reviews of you', 'Reviews from your tenants, and your replies, show on your rooms for everyone to read, with the average stars once there are three.'],
  P_ID_CHECK,
  P_MESSAGES,
  P_ALERTS,
  P_AI,
  P_SERVICES,
  ['shield', 'Keeping it safe', 'We store your details securely, and only people who need them for their work at AGENTX can see them.'],
  [
    'check',
    'Your choices',
    "You can see, fix or delete your information in the app at any time, or ask us through Help & contact. We follow Ghana's Data Protection Act, 2012 (Act 843), and we never sell your information.",
  ],
];

// Terms of use and privacy policy for renters (tenants), from the prototype
export const RENTER_TERMS = [
  ['sparkle', 'Welcome', "AGENTX helps you find a room, talk to landlords directly and pay rent, with no agent fees. Here's what we ask of you in return."],
  ['user', 'Be yourself', "Sign up with your own name, phone number or email, and Ghana Card. We check them once, so landlords know they're dealing with a real person."],
  [
    'search',
    'Finding a room',
    'Landlords write their own listings. We work hard to keep them honest, but always visit a room before you pay anything. If something looks wrong, report it.',
  ],
  ['flag', 'No agent fees', "Nobody should charge you to view a room on AGENTX. If someone asks, report them and we'll look into it."],
  [
    'cash',
    'Paying rent',
    'Rent paid in the app goes through our payment provider to your landlord. The provider charges 1.95%, which you pay on top of your rent. Rent paid in cash is between you and your landlord.',
  ],
  [
    'star',
    'Reviews',
    "If you rented through AGENTX, you can review your landlord after a month, or when you move out: one review per stay, which you can change for 30 days. Write about your own stay, keep it honest and polite, and leave out phone numbers, emails and other people's private details. A review with a number or email in it stays hidden until you take it out.",
  ],
  ['heart', 'Be fair', 'Only send honest reports and reviews, and treat landlords with respect.'],
];

export const RENTER_PRIVACY = [
  ['file', 'What we keep', "Your name, phone number, email if you gave one, and Ghana Card number, to show you're a real person. Your face photo is used only for that one check. We also keep the type of device you sign in on (like Chrome on Android), so you can see and sign out your devices."],
  ['users', 'Who sees it', "Landlords see your first name and that you're verified. Your phone number is shared only when you call someone. If you ask for a room, that landlord also sees your number, or your email if you gave no number."],
  ['search', 'Your searches', "We remember the rooms you save and the areas you search so the app can help you. We don't share them with anyone."],
  P_AREAS,
  P_REVIEWS,
  P_MESSAGES,
  P_ALERTS,
  P_AI,
  P_SERVICES,
  LANDLORD_PRIVACY.at(-2), // keeping it safe
  LANDLORD_PRIVACY.at(-1), // your choices
];

// Terms of use and privacy policy for hostel managers, from the prototype
export const MANAGER_TERMS = [
  ['sparkle', 'Welcome', 'AGENTX gives you one place to run your hostel: rooms, students, fees, notices and staff. Thank you for trusting us with it.'],
  [
    'home',
    'Your hostel listing',
    "Only list or claim a hostel you really own or manage. Keep rooms, fees and photos true, because students make choices based on them. We may ask for proof, and we can hide a listing that doesn't add up.",
  ],
  [
    'calendar',
    'Your plan',
    "Your AGENTX plan and its price are on the Plan page. You always see what you'll pay before you pay it, and we tell you before anything changes. If you add a card while a bill is waiting, you pay that bill first. If no bill is waiting, you pay GH₵1 plus the provider's 1.95% to save the card, and the GH₵1 comes off your next bill, even if you remove the card or pay by MoMo. The card is then charged the price per bed for all your beds, plus the payment provider's 1.95%, each time you start a new semester, until you turn it off. We remind you 3 days before the semester ends. If a charge fails, we try again 2 and 5 days after the first try. Turn it off or remove the card any time on the Plan page: it stops at once and the semester you paid for stays. It also stops when you are no longer the hostel's manager. Paystack keeps the card details; AGENTX keeps only the card type, its last 4 digits, its expiry date and a code that lets us charge it.",
  ],
  [
    'cash',
    'Student fees',
    "Fees paid in the app go through our payment provider to your payout account. The student pays the provider's 1.95%, so you get the full fee. AGENTX takes no cut of hostel fees.",
  ],
  [
    'users',
    'Your staff',
    "You choose who becomes a porter and what they can do. You're responsible for what your staff do on AGENTX, and every payment they record shows their name.",
  ],
  ['heart', 'Treating students fairly', "Use students' details only to run the hostel. Don't share them, sell them or use them to pressure anyone."],
  [
    'star',
    'Reviews',
    "Students who stayed in your hostel can review it a month in, or at the end of the semester. You can reply once to each review, in public. You can't delete reviews, but you can report one that is rude, untrue or shares personal details, and the AGENTX team will check it. Never pressure students over a review.",
  ],
];

export const MANAGER_PRIVACY = [
  ['file', 'What we keep about you', "Your name, phone number, email if you gave one, your hostel's details, your payout account, and your plan and payments. We also keep the type of device you sign in on (like Chrome on Android), so you can see and sign out your devices."],
  [
    'users',
    "Your students' details",
    "You can see your students' details so you can run the hostel. You're looking after them on the students' behalf, so keep them inside AGENTX and only share them when the law requires it.",
  ],
  ['bank', 'Payout details', 'Your bank or mobile money details go to the payment provider so it can pay you. On screen we only show the last few digits. If you add a card to pay your plan, we keep its type, last 4 digits and expiry date.'],
  ['edit', 'Change records', 'When you, a porter or a student changes a name or number, we keep a short record so you can see who changed what, and when.'],
  ['star', 'Reviews of your hostel', "Students' reviews and your replies show on your hostel's page for everyone to read, with the average stars once there are three."],
  P_MESSAGES,
  P_ALERTS,
  P_SERVICES,
  LANDLORD_PRIVACY.at(-2),
  LANDLORD_PRIVACY.at(-1),
];

export const STUDENT_TERMS = [
  [
    'sparkle',
    'Welcome',
    "AGENTX helps you find a hostel, join it with your hostel's code, pay your fees and talk to the people who run it. These terms are the deal between you, your hostel and us. We kept them short so you can actually read them.",
  ],
  [
    'user',
    'Joining your hostel',
    "Use your own phone number and the code your hostel gave you. Your account is just for you, so please don't share your code or sign in for a friend.",
  ],
  [
    'door',
    'Your room and the rules',
    "Your hostel decides rooms, fees and house rules, not AGENTX. When you accept the rules, that's a promise between you and your hostel. If something feels unfair, talk to your manager or send a complaint in the app.",
  ],
  [
    'cash',
    'Paying fees',
    'Fees you pay in the app go through our payment provider straight to your hostel. The provider charges 1.95%, which you pay on top of your fee. AGENTX takes nothing from your fees. Cash paid at the office is recorded by staff and has no fee.',
  ],
  ['chat', 'Complaints and messages', "Be honest and kind. Report real problems, and don't post anything rude, false or about other students' private lives."],
  [
    'star',
    'Reviews',
    "You can review your hostel a month after you move in, or near the end of the semester: one review each semester, which you can change for 30 days. Keep it honest and polite, and leave out phone numbers, emails and other people's private details.",
  ],
  ['logout', 'Leaving', 'When you move out or the semester ends, your hostel can take you off its list. Your AGENTX account stays yours.'],
];

export const STUDENT_PRIVACY = [
  ['file', 'What we keep', "Your name, phone number, room and bed, the fees you've paid and the day you accepted the rules. A photo too, if you add one. We also keep the type of device you sign in on (like Chrome on Android), so you can see and sign out your devices."],
  [
    'users',
    'Who sees it',
    "Your hostel manager and porters see your name, number, room, fee status, photo and complaints, so they can look after you. Other students don't see any of it.",
  ],
  [
    'phone',
    'Your name and number',
    "You can change your number yourself after a quick code check. A new name needs your manager's okay, so the hostel's records stay right.",
  ],
  [
    'chat',
    'Texts from us',
    'Notices from your hostel may come by SMS as well as in the app. We only text you about your hostel, your fees and your account. Never adverts.',
  ],
  P_REVIEWS,
  P_MESSAGES,
  P_ALERTS,
  P_SERVICES,
  ['shield', 'Keeping it safe', 'We store your details securely, and only people who need them for their work at AGENTX can see them.'],
  [
    'check',
    'Your choices',
    "You can see, fix or delete your information in the app at any time, or ask us through Help & contact. We follow Ghana's Data Protection Act, 2012 (Act 843), and we never sell your information.",
  ],
];
