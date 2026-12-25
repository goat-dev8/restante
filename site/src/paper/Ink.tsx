/** Filters shared by everything that is stamped or typed. They make an edge uneven, the way ink on paper is. */
export function Ink() {
  return (
    <svg width="0" height="0" aria-hidden style={{ position: 'absolute' }}>
      <filter id="ink" x="-5%" y="-5%" width="110%" height="110%">
        <feTurbulence type="fractalNoise" baseFrequency="0.045 0.06" numOctaves="3" seed="4" result="big" />
        <feDisplacementMap in="SourceGraphic" in2="big" scale="2.6" result="shape" />
        <feTurbulence type="fractalNoise" baseFrequency="0.7" numOctaves="2" seed="9" result="fine" />
        <feColorMatrix in="fine" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -7 4.6" result="holes" />
        <feComposite in="shape" in2="holes" operator="in" />
      </filter>
      <filter id="type" x="-3%" y="-8%" width="106%" height="116%">
        <feTurbulence type="fractalNoise" baseFrequency="0.09" numOctaves="2" seed="7" result="n" />
        <feDisplacementMap in="SourceGraphic" in2="n" scale="1.7" />
      </filter>
    </svg>
  );
}
