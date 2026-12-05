// All 16 regions of Ghana, with their capital and some towns/areas.
// Coordinates are approximate town centres ([lat, lng]).
// gps = first letter of Ghana Post GPS addresses in that region.

export const REGIONS = [
  {
    name: 'Greater Accra', capital: 'Accra', gps: 'G',
    areas: [
      ['East Legon', 5.635, -0.161], ['Madina', 5.673, -0.166], ['Osu', 5.556, -0.182],
      ['Dansoman', 5.54, -0.265], ['Spintex', 5.634, -0.109], ['Tema', 5.67, -0.017],
      ['Adenta', 5.706, -0.155], ['Achimota', 5.615, -0.229], ['Kaneshie', 5.566, -0.237],
      ['Lapaz', 5.608, -0.25],
    ],
  },
  {
    name: 'Ashanti', capital: 'Kumasi', gps: 'A',
    areas: [
      ['Adum', 6.693, -1.625], ['Kwadaso', 6.695, -1.665], ['Ayeduase (KNUST)', 6.675, -1.565],
      ['Bantama', 6.703, -1.637], ['Asokwa', 6.665, -1.61], ['Ejisu', 6.723, -1.466],
      ['Suame', 6.724, -1.628], ['Obuasi', 6.202, -1.666],
    ],
  },
  {
    name: 'Western', capital: 'Sekondi-Takoradi', gps: 'W',
    areas: [
      ['Takoradi', 4.899, -1.76], ['Sekondi', 4.943, -1.704], ['Anaji', 4.923, -1.78],
      ['Tarkwa', 5.301, -1.993], ['Axim', 4.866, -2.24],
    ],
  },
  {
    name: 'Western North', capital: 'Sefwi Wiawso', gps: 'W',
    areas: [
      ['Sefwi Wiawso', 6.208, -2.486], ['Bibiani', 6.463, -2.319], ['Juaboso', 6.333, -2.833],
      ['Enchi', 5.82, -2.82],
    ],
  },
  {
    name: 'Central', capital: 'Cape Coast', gps: 'C',
    areas: [
      ['Cape Coast', 5.105, -1.247], ['UCC area', 5.115, -1.29], ['Kasoa', 5.534, -0.424],
      ['Winneba', 5.351, -0.623], ['Mankessim', 5.27, -1.016],
    ],
  },
  {
    name: 'Eastern', capital: 'Koforidua', gps: 'E',
    areas: [
      ['Koforidua', 6.094, -0.259], ['Nkawkaw', 6.551, -0.766], ['Nsawam', 5.808, -0.35],
      ['Aburi', 5.848, -0.175], ['Somanya', 6.104, -0.015],
    ],
  },
  {
    name: 'Volta', capital: 'Ho', gps: 'V',
    areas: [
      ['Ho', 6.601, 0.471], ['Hohoe', 7.152, 0.473], ['Keta', 5.918, 0.987],
      ['Aflao', 6.115, 1.19], ['Kpando', 6.995, 0.293],
    ],
  },
  {
    name: 'Oti', capital: 'Dambai', gps: 'V',
    areas: [
      ['Dambai', 8.07, 0.179], ['Nkwanta', 8.26, 0.52], ['Jasikan', 7.403, 0.463],
      ['Kadjebi', 7.53, 0.48],
    ],
  },
  {
    name: 'Northern', capital: 'Tamale', gps: 'N',
    areas: [
      ['Tamale Central', 9.401, -0.839], ['Kalpohin', 9.43, -0.865], ['Yendi', 9.442, -0.009],
      ['Savelugu', 9.624, -0.825],
    ],
  },
  {
    name: 'Savannah', capital: 'Damongo', gps: 'N',
    areas: [
      ['Damongo', 9.083, -1.817], ['Bole', 9.033, -2.483], ['Salaga', 8.55, -0.52],
      ['Larabanga', 9.22, -1.86],
    ],
  },
  {
    name: 'North East', capital: 'Nalerigu', gps: 'N',
    areas: [
      ['Nalerigu', 10.527, -0.37], ['Walewale', 10.35, -0.8], ['Gambaga', 10.53, -0.44],
      ['Chereponi', 10.13, 0.28],
    ],
  },
  {
    name: 'Upper East', capital: 'Bolgatanga', gps: 'U',
    areas: [
      ['Bolgatanga', 10.786, -0.851], ['Navrongo', 10.895, -1.092], ['Bawku', 11.06, -0.24],
      ['Zebilla', 10.93, -0.48],
    ],
  },
  {
    name: 'Upper West', capital: 'Wa', gps: 'X',
    areas: [
      ['Wa', 10.06, -2.51], ['Tumu', 10.88, -1.98], ['Lawra', 10.65, -2.9], ['Jirapa', 10.53, -2.7],
    ],
  },
  {
    name: 'Bono', capital: 'Sunyani', gps: 'B',
    areas: [
      ['Sunyani', 7.335, -2.312], ['Berekum', 7.453, -2.584], ['Dormaa Ahenkro', 7.28, -2.87],
      ['Wenchi', 7.74, -2.1],
    ],
  },
  {
    name: 'Bono East', capital: 'Techiman', gps: 'B',
    areas: [
      ['Techiman', 7.591, -1.934], ['Kintampo', 8.056, -1.73], ['Atebubu', 7.75, -0.98],
      ['Nkoranza', 7.57, -1.7],
    ],
  },
  {
    name: 'Ahafo', capital: 'Goaso', gps: 'B',
    areas: [
      ['Goaso', 6.804, -2.517], ['Kenyasi', 6.99, -2.38], ['Duayaw Nkwanta', 7.17, -2.1],
      ['Bechem', 7.09, -2.02],
    ],
  },
];

// Well-known places people give directions by: [name, lat, lng, kind].
// Positions are approximate. kind sets the icon on the map.
export const LANDMARKS = [
  // Trotro / lorry stations
  ["Circle (Kwame Nkrumah Interchange) station", 5.57, -0.215, "station"], ["Tema Station, Accra", 5.548, -0.207, "station"],
  ["Madina Station", 5.6775, -0.165, "station"], ["Kaneshie Station", 5.5665, -0.238, "station"],
  ["37 Station", 5.588, -0.182, "station"], ["Achimota Station", 5.6195, -0.2275, "station"],
  ["Kejetia Lorry Station", 6.6995, -1.624, "station"], ["Asafo Station, Kumasi", 6.687, -1.615, "station"],
  ["Takoradi Station", 4.896, -1.756, "station"], ["Kotokuraba Station, Cape Coast", 5.108, -1.247, "station"],
  ["Kasoa Station", 5.532, -0.423, "station"], ["Tamale Central Lorry Station", 9.404, -0.839, "station"],
  ["Ho Station", 6.601, 0.472, "station"], ["Koforidua Station", 6.092, -0.258, "station"],
  ["Bolgatanga Station", 10.785, -0.852, "station"], ["Sunyani Station", 7.34, -2.327, "station"],
  // Markets
  ["Makola Market", 5.548, -0.208, "market"], ["Madina Market", 5.679, -0.167, "market"],
  ["Kaneshie Market", 5.569, -0.235, "market"], ["Kejetia Market", 6.698, -1.623, "market"],
  ["Takoradi Market Circle", 4.899, -1.757, "market"], ["Kasoa Market", 5.534, -0.42, "market"],
  ["Techiman Market", 7.586, -1.938, "market"], ["Bolgatanga Market", 10.786, -0.851, "market"],
  // Universities
  ["University of Ghana, Legon", 5.6508, -0.187, "school"], ["KNUST main gate", 6.6745, -1.5716, "school"],
  ["University of Cape Coast", 5.115, -1.29, "school"], ["University of Education, Winneba", 5.364, -0.628, "school"],
  ["UDS Tamale", 9.431, -0.874, "school"], ["UHAS, Ho", 6.622, 0.463, "school"],
  // Hospitals
  ["Korle Bu Teaching Hospital", 5.537, -0.227, "hospital"], ["Komfo Anokye Hospital", 6.697, -1.629, "hospital"],
  ["Ho Teaching Hospital", 6.611, 0.47, "hospital"], ["Tamale Teaching Hospital", 9.415, -0.828, "hospital"],
  // Airports and harbours
  ["Kotoka Airport", 5.6052, -0.1668, "transport"], ["Tema Harbour", 5.638, 0.01, "transport"],
  ["Kumasi Airport", 6.7146, -1.5908, "transport"],
  // Malls
  ["Accra Mall", 5.622, -0.173, "mall"], ["Achimota Mall", 5.621, -0.222, "mall"], ["West Hills Mall", 5.552, -0.317, "mall"],
  // Other landmarks
  ["Madina Zongo Junction", 5.682, -0.168, "place"], ["Osu Oxford Street", 5.556, -0.18, "place"],
  ["Independence Square", 5.547, -0.192, "place"], ["Manhyia Palace", 6.711, -1.615, "place"],
  ["Cape Coast Castle", 5.103, -1.241, "place"], ["Koforidua Jackson Park", 6.09, -0.26, "place"],
  ["Tamale Central Mosque", 9.403, -0.842, "place"], ["Wa Naa Palace", 10.057, -2.504, "place"],
  ["Sunyani Coronation Park", 7.338, -2.327, "place"],
];

export const LANDMARK_ICONS = {
  station: "🚐", market: "🛒", school: "🎓", hospital: "🏥", transport: "✈️", mall: "🛍️", place: "📍",
};

// One colour per room type, used for pins, bubbles and the key.
export const TYPE_COLORS = {
  "Single room": "#c2702a",
  "Chamber & hall": "#1f8a5b",
  "Self-contained": "#2f6db3",
  "2-bedroom apartment": "#8a3fa8",
};
export const TYPE_SHORT = {
  "Single room": "Single", "Chamber & hall": "C&H", "Self-contained": "S/C", "2-bedroom apartment": "2-bed",
};

// Flat list of every area with its region, handy for search and the nearest-place lookup.
export const AREAS = REGIONS.flatMap((r) =>
  r.areas.map(([name, lat, lng]) => ({ name, lat, lng, region: r.name }))
);

export const GHANA_BOUNDS = [
  [4.6, -3.3],
  [11.2, 1.25],
];

export const ROOM_TYPES = ['Single room', 'Chamber & hall', 'Self-contained', '2-bedroom apartment'];
