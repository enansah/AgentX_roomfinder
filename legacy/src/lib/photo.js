import { TYPE_COLORS } from '../data/regions.js';

// Drawn "photos" for sample rooms. They are built in code, so they cost no data.
// Real listings use the landlord's own photos.
const WALLS = {
  'Single room': '#f3e3c3',
  'Chamber & hall': '#dbe8d4',
  'Self-contained': '#d7e3f0',
  '2-bedroom apartment': '#efd9d9',
};

const SCENES = {
  room: (wall, accent) => `
<rect width="320" height="200" fill="${wall}"/><rect y="142" width="320" height="58" fill="#b9a58a"/>
<rect x="34" y="34" width="92" height="64" rx="3" fill="#fff" stroke="${accent}" stroke-width="5"/>
<line x1="80" y1="34" x2="80" y2="98" stroke="${accent}" stroke-width="4"/>
<rect x="200" y="44" width="64" height="104" rx="3" fill="${accent}"/><circle cx="252" cy="98" r="4" fill="#f6e7b0"/>
<rect x="40" y="122" width="120" height="30" rx="6" fill="${accent}" opacity=".55"/>`,
  kitchen: (wall, accent) => `
<rect width="320" height="200" fill="${wall}"/><rect y="150" width="320" height="50" fill="#c9c2b6"/>
<rect x="20" y="96" width="280" height="58" fill="#fff" stroke="#c9c2b6" stroke-width="2"/>
<rect x="20" y="88" width="280" height="10" fill="${accent}"/>
<rect x="40" y="30" width="110" height="44" rx="4" fill="${accent}" opacity=".7"/>
<circle cx="210" cy="84" r="9" fill="#555"/><circle cx="240" cy="84" r="9" fill="#555"/>
<rect x="60" y="108" width="40" height="38" rx="3" fill="${accent}" opacity=".35"/><rect x="120" y="108" width="40" height="38" rx="3" fill="${accent}" opacity=".35"/>`,
  washroom: (wall, accent) => `
<rect width="320" height="200" fill="#e9eef1"/>
<g stroke="#cfd8dd" stroke-width="2">${Array.from({ length: 8 }, (_, i) => `<line x1="${i * 40}" y1="0" x2="${i * 40}" y2="200"/>`).join('')}${Array.from({ length: 5 }, (_, i) => `<line x1="0" y1="${i * 40}" x2="320" y2="${i * 40}"/>`).join('')}</g>
<rect x="190" y="20" width="10" height="60" fill="#9aa6ad"/><circle cx="195" cy="86" r="14" fill="#9aa6ad"/>
<rect x="40" y="110" width="70" height="60" rx="10" fill="#fff" stroke="${accent}" stroke-width="4"/>
<rect x="46" y="80" width="58" height="30" rx="6" fill="#fff" stroke="${accent}" stroke-width="4"/>
<rect y="176" width="320" height="24" fill="${wall}"/>`,
  compound: (wall, accent) => `
<rect width="320" height="200" fill="#cfe6f5"/><rect y="150" width="320" height="50" fill="#c8b48e"/>
<rect x="60" y="70" width="200" height="84" fill="${wall}"/><polygon points="50,72 160,24 270,72" fill="${accent}"/>
<rect x="140" y="104" width="40" height="50" fill="${accent}" opacity=".85"/>
<rect x="80" y="92" width="36" height="28" fill="#fff"/><rect x="204" y="92" width="36" height="28" fill="#fff"/>
<rect y="132" width="40" height="24" fill="#e7dccb"/><rect x="280" y="132" width="40" height="24" fill="#e7dccb"/>`,
};

export function samplePhoto(kind, type) {
  const accent = TYPE_COLORS[type] || '#0b6e4f';
  const wall = WALLS[type] || '#f3e3c3';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 200">${(SCENES[kind] || SCENES.room)(wall, accent)}</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

// The picture to show for a listing's photo slot.
export const photoSrc = (listing, photo) => photo.src || samplePhoto(photo.kind, listing.type);
export const coverSrc = (listing) => (listing.photos?.[0] ? photoSrc(listing, listing.photos[0]) : samplePhoto('room', listing.type));

// Shrinks a photo from the phone camera before saving, so it uploads fast on slow data.
export function compressImage(file, maxSide = 1280, quality = 0.72) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not read that photo'));
    };
    img.src = url;
  });
}

export function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}
