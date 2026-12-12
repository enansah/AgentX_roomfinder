// The AGENTX logo: a faded "AGENT" in Josefin Slab with a taller orange X drawn as an SVG (sized from the text around it)
export default function Logo({ className = '' }) {
  return (
    <span className={'logo ' + className} role="img" aria-label="AGENTX">
      <span className="lg-a">AGENT</span>
      <svg className="lg-x" viewBox="0 0 26 26" aria-hidden="true">
        <path d="M5 1L21 25M21 1L5 25" />
      </svg>
    </span>
  );
}
