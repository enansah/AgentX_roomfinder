// The Ghana Post GPS address box, with a small "Get my GPS address" link inside it.
// The link opens the free Ghana Post GPS map website on any device (no app needed); the person copies their code and types it here.
const GET_GPS = 'https://www.ghanapostgps.com/map/';

export default function GpsBox({ value, onChange, placeholder }) {
  return (
    <span className="gps-box">
      <input className="in" value={value} onChange={onChange} placeholder={placeholder} autoCapitalize="characters" />
      <a className="gps-get" href={GET_GPS} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>
        Get my GPS address
      </a>
    </span>
  );
}
