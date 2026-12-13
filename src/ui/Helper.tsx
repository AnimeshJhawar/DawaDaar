import { useId } from 'react';

/**
 * DawaDaar's helper: the shop's trusted assistant, at his medicine shelves in an arched window. One still drawing,
 * the brand's face in the chat and the corner (the logo stays the logo). His apron reads the shop's language.
 * face: head and shoulders, for the chat's small avatars. Without it, the whole window, for the corner.
 */
export function Helper({ lang, face = false, className, label }: { lang: 'hi' | 'en'; face?: boolean; className?: string; label?: string }) {
  // Two on one screen (chat header and a reply) must not share clip ids, or one crops the other.
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const clip = `helper-clip-${id}`;
  const grain = `helper-grain-${id}`;
  const a11y = label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true as const };
  const inside = (
    <>
      <rect width="200" height="232" fill="#0b6e4f" />
      <Shelves />
      <Figure lang={lang} />
    </>
  );
  if (face) {
    return (
      <svg viewBox="0 0 36 40" className={className} {...a11y}>
        <defs><clipPath id={clip}><path d="M2 40 L2 18 A16 16 0 0 1 34 18 L34 40 Z" /></clipPath></defs>
        <path d="M0 40 L0 18 A18 18 0 0 1 36 18 L36 40 Z" fill="#f2a33a" />
        <g clipPath={`url(#${clip})`}><rect width="36" height="40" fill="#0b6e4f" /><svg x="0" y="2" width="36" height="40" viewBox="40 40 120 132">{inside}</svg></g>
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 200 232" className={className} {...a11y}>
      <defs>
        <clipPath id={clip}><path d="M14 232 L14 104 A86 86 0 0 1 186 104 L186 232 Z" /></clipPath>
        <filter id={grain} x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves={2} seed={4} result="n" />
          <feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 0.16 0" />
          <feComposite in2="SourceGraphic" operator="in" />
        </filter>
      </defs>
      <path d="M8 232 L8 104 A92 92 0 0 1 192 104 L192 232 Z" fill="#f2a33a" />
      <g clipPath={`url(#${clip})`}>{inside}<rect width="200" height="232" fill="#000" filter={`url(#${grain})`} /></g>
    </svg>
  );
}

/** Medicine boxes on two shelves behind him: "chemist" at a glance. */
function Shelves() {
  const boxes: [number, number, number, number, string][] = [
    [20, 52, 12, 18, '#f2a33a'], [34, 57, 10, 13, '#fbf8f2'], [46, 49, 9, 21, '#e8792b'], [146, 54, 11, 16, '#fbf8f2'], [159, 50, 12, 20, '#f2a33a'], [173, 58, 9, 12, '#8fb4ff'],
    [18, 103, 14, 17, '#fbf8f2'], [34, 99, 10, 21, '#8fb4ff'], [46, 106, 12, 14, '#f2a33a'], [144, 101, 12, 19, '#e8792b'], [158, 106, 11, 14, '#fbf8f2'], [171, 100, 12, 20, '#f2a33a'],
  ];
  return (
    <g>
      <rect x="10" y="70" width="180" height="4" fill="#08553d" />
      <rect x="10" y="120" width="180" height="4" fill="#08553d" />
      {boxes.map(([x, y, w, h, c], i) => <rect key={i} x={x} y={y} width={w} height={h} rx="1.5" fill={c} />)}
    </g>
  );
}

/** The helper himself: glasses, neat moustache, green apron with the name badge, pen in the pocket. */
function Figure({ lang }: { lang: 'hi' | 'en' }) {
  const ink = '#221c17';
  return (
    <g>
      <path d="M26 232 C30 176 62 156 100 156 C138 156 170 176 174 232 Z" fill="#fbf8f2" />
      <path d="M100 156 C138 156 170 176 174 232 L140 232 C140 196 126 168 100 160 Z" fill="#ebe4d6" />
      <path d="M86 128 h28 v34 c-8 8 -20 8 -28 0 Z" fill="#a96a42" />
      <path d="M84 156 L100 174 L116 156" fill="none" stroke="#e0d7c6" strokeWidth="3" strokeLinejoin="round" />
      <path d="M60 232 L64 180 C76 172 124 172 136 180 L140 232 Z" fill="#0b6e4f" />
      <path d="M72 178 L86 158 M128 178 L114 158" stroke="#0b6e4f" strokeWidth="6" strokeLinecap="round" />
      <rect x="114" y="196" width="18" height="16" rx="3" fill="#085a40" />
      <rect x="119" y="185" width="3.5" height="15" rx="1.5" fill="#f2a33a" />
      <rect x="68" y="192" width="38" height="10" rx="2.5" fill="#f2a33a" />
      <text x="87" y="199.6" fontSize={lang === 'hi' ? 7 : 6.4} textAnchor="middle" fill="#1d1b16" fontWeight="800">{lang === 'hi' ? 'दवादार' : 'DawaDaar'}</text>
      <circle cx="64" cy="98" r="8" fill="#b97a4e" /><circle cx="136" cy="98" r="8" fill="#b97a4e" />
      <circle cx="64" cy="98" r="3.5" fill="#a96a42" /><circle cx="136" cy="98" r="3.5" fill="#a96a42" />
      <path d="M66 94 C66 60 82 48 100 48 C118 48 134 60 134 94 C134 122 120 138 100 138 C80 138 66 122 66 94 Z" fill="#b97a4e" />
      <path d="M118 52 C130 60 134 76 134 94 C134 122 120 138 100 138 C112 132 122 118 124 96 C126 78 124 62 118 52 Z" fill="#a96a42" opacity="0.55" />
      <path d="M64 92 C58 50 86 36 106 38 C128 40 142 56 136 90 C132 74 126 66 118 62 C104 70 84 70 74 64 C70 72 66 80 64 92 Z" fill={ink} />
      <path d="M74 64 C88 54 108 52 124 58 C110 56 92 58 74 64 Z" fill="#3b322a" />
      <path d="M78 84 Q86 80 94 83 M106 83 Q114 80 122 84" stroke={ink} strokeWidth="3" fill="none" strokeLinecap="round" />
      <rect x="76" y="88" width="20" height="15" rx="6" fill="#ffffff" fillOpacity="0.25" stroke={ink} strokeWidth="2.4" />
      <rect x="104" y="88" width="20" height="15" rx="6" fill="#ffffff" fillOpacity="0.25" stroke={ink} strokeWidth="2.4" />
      <path d="M96 94 Q100 91 104 94" stroke={ink} strokeWidth="2.4" fill="none" />
      <circle cx="86" cy="96" r="2.8" fill={ink} /><circle cx="114" cy="96" r="2.8" fill={ink} />
      <path d="M98 100 Q100 110 96 112 Q100 114 104 112" stroke="#8f5733" strokeWidth="2" fill="none" strokeLinecap="round" />
      <path d="M86 119 C92 114 98 116 100 118 C102 116 108 114 114 119 C108 120 104 121 100 120 C96 121 92 120 86 119 Z" fill={ink} />
      <path d="M90 125 Q100 131 110 125" stroke="#6b2b16" strokeWidth="2.4" fill="none" strokeLinecap="round" />
    </g>
  );
}
