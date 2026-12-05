import { TYPE_COLOR } from '../lib/rooms.js';

// Drawn room picture used when a room has no photo yet: a wall, a window and a door in the room type's colour
export default function RoomArt({ type, className = '' }) {
  const c = TYPE_COLOR[type] || '#0e6e8c';
  return (
    <svg className={'room-art ' + className} viewBox="0 0 96 96" aria-hidden="true">
      <rect width="96" height="96" fill={`color-mix(in srgb, ${c} 14%, #fff)`} />
      <rect y="70" width="96" height="26" fill="#c9b79c" />
      <rect x="10" y="18" width="30" height="26" rx="2" fill="#fff" stroke={c} strokeWidth="3" />
      <path d="M25 18v26" stroke={c} strokeWidth="3" />
      <rect x="10" y="58" width="34" height="10" rx="3" fill={`color-mix(in srgb, ${c} 45%, #fff)`} />
      <rect x="58" y="30" width="24" height="40" rx="2" fill={c} />
      <circle cx="77" cy="51" r="1.8" fill="#fff" />
    </svg>
  );
}
