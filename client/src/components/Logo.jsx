// The AGENTX logo: "AGENT" in Josefin Slab with an orange X drawn as an SVG
export default function Logo({ className = '' }) {
  return (
    <span className={'logo ' + className} role="img" aria-label="AGENTX">
      <span>AGENT</span>
      <svg viewBox="0 0 26 26" aria-hidden="true">
        <path d="M5 1L21 25M21 1L5 25" />
      </svg>
    </span>
  );
}
