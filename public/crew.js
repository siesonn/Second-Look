// The checker crew: one original character for each area in the health tracker.
// Each has two mouths. Add the class "worried" to a parent to show the second one.
const INK = '#14121f';
const eye = (x, y, r, dx = 0, dy = 0) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff"/><circle cx="${x + dx}" cy="${y + dy}" r="${r * 0.55}" fill="${INK}"/><circle cx="${x + dx + r * 0.2}" cy="${y + dy - r * 0.22}" r="${r * 0.17}" fill="#fff"/>`;
const smile = (x, y, w, teeth = '') => `<g class="glad"><path d="M${x - w} ${y}Q${x} ${y + w * 1.5} ${x + w} ${y}Z" fill="${INK}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>${teeth}</g><path class="sad" d="M${x - w * 0.8} ${y + w * 0.7}q${w * 0.4} ${-w * 0.6} ${w * 0.8} 0t${w * 0.8} 0" fill="none" stroke="${INK}" stroke-width="4" stroke-linecap="round"/>`;
const fang = (x, y) => `<path d="M${x} ${y}h8l-4 8z" fill="#fff"/>`;
const limb = (d, c, w = 11) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const feet = (a, b, c) => [a, b].map((x) => `<path d="M${x - 13} 176q0-13 13-13t13 13z" fill="${c}"/>`).join('');

const ART = {
  // Big ears to listen, one big eye and a magnifying glass.
  access: () => limb('M60 150v18M98 150v18', '#4a2fb8', 13) + feet(60, 98, '#4a2fb8')
    + '<path d="M52 58Q8 50 12 14Q48 8 68 42ZM106 58Q150 50 146 14Q110 8 90 42Z" fill="#7a5af0"/><path d="M48 46Q24 40 24 24Q44 24 54 40ZM110 46Q134 40 134 24Q114 24 104 40Z" fill="#c9bcff"/>'
    + '<path d="M79 30C115 30 126 58 126 92C126 130 112 158 79 158S32 130 32 92C32 58 43 30 79 30Z" fill="#7a5af0"/><ellipse cx="79" cy="134" rx="27" ry="17" fill="#a08af7"/>'
    + eye(79, 76, 25, 4, 3) + '<path d="M58 45q20-12 42 0" fill="none" stroke="#4a2fb8" stroke-width="5" stroke-linecap="round"/>'
    + smile(79, 110, 13, fang(70, 111) + fang(81, 111)) + limb('M36 104Q16 112 20 130', '#7a5af0')
    + '<path d="M133 92L125 118" stroke="#14121f" stroke-width="7" stroke-linecap="round"/><circle cx="139" cy="75" r="17" fill="#dff1ff" stroke="#14121f" stroke-width="6"/><path d="M130 73q2-7 9-8" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round"/>' + limb('M119 108Q126 118 128 108', '#7a5af0'),
  // Small, with signal-bar spikes, showing off a phone.
  phone: () => limb('M56 156v12M92 156v12', '#0d7d5b', 12) + feet(56, 92, '#0d7d5b')
    + '<path d="M40 82V68M58 72V50M76 70V36M94 74V20" stroke="#0d7d5b" stroke-width="11" stroke-linecap="round"/>'
    + '<path d="M28 100Q28 70 58 68H92Q122 70 122 100V136Q122 162 94 162H56Q28 162 28 136Z" fill="#35c796"/>'
    + eye(56, 100, 13, 3, 1) + eye(88, 100, 13, 3, 1) + smile(72, 122, 11, fang(68, 123)) + limb('M31 122Q12 118 12 100', '#35c796')
    + '<g transform="rotate(9 134 108)"><rect x="116" y="78" width="34" height="58" rx="7" fill="#14121f"/><rect x="120" y="84" width="26" height="44" rx="3" fill="#cdc2ff"/><path d="M125 93h16M125 101h11" stroke="#5637cf" stroke-width="4" stroke-linecap="round"/><rect x="125" y="110" width="16" height="10" rx="5" fill="#5637cf"/></g>' + limb('M112 138Q122 144 128 134', '#35c796'),
  // Three eyes to look every way, and a signpost.
  nav: () => limb('M50 150v18M84 150v18', '#b56a00', 13) + feet(50, 84, '#b56a00')
    + '<path d="M44 58Q40 34 32 26M67 50V18M90 58Q94 34 102 26" fill="none" stroke="#f0a51e" stroke-width="9" stroke-linecap="round"/>'
    + '<path d="M67 46Q112 50 114 112Q114 158 67 158T20 112Q22 50 67 46Z" fill="#ffc037"/><ellipse cx="67" cy="136" rx="26" ry="15" fill="#ffdc8a"/>'
    + '<g fill="#f0a51e"><circle cx="30" cy="24" r="16"/><circle cx="67" cy="18" r="17"/><circle cx="104" cy="24" r="16"/></g>' + eye(30, 24, 13, -4, 0) + eye(67, 18, 14, 0, -2) + eye(104, 24, 13, 4, 0) + smile(67, 88, 16, fang(55, 89))
    + '<path d="M138 176V74" stroke="#14121f" stroke-width="7" stroke-linecap="round"/><path d="M116 78h32l10 9-10 9h-32z" fill="#5637cf"/><path d="M156 104h-28l-9 8 9 8h28z" fill="#e2527c"/>' + limb('M110 116Q126 134 137 132', '#ffc037') + limb('M24 112Q6 122 10 140', '#ffc037'),
  // Shaggy, with a pencil.
  content: () => limb('M58 152v16M96 152v16', '#a92a58', 12) + feet(58, 96, '#a92a58')
    + '<path d="M77 34l9 9 12-6 5 12 13-1 0 13 12 4-4 13 10 8-8 11 7 11-10 8 3 13-12 4-1 13-13-1-6 11-12-5-9 9-9-9-12 5-6-11-13 1-1-13-12-4 3-13-10-8 7-11-8-11 10-8-4-13 12-4 0-13 13 1 5-12 12 6z" fill="#f582a7" stroke="#f582a7" stroke-width="5" stroke-linejoin="round"/>'
    + '<path d="M66 34Q62 18 74 12M82 34Q84 22 96 20" fill="none" stroke="#a92a58" stroke-width="6" stroke-linecap="round"/>'
    + '<circle cx="62" cy="82" r="18" fill="none" stroke="#14121f" stroke-width="4"/><circle cx="98" cy="82" r="18" fill="none" stroke="#14121f" stroke-width="4"/>' + eye(62, 82, 15, 3, 3) + eye(98, 82, 15, 3, 3) + smile(80, 111, 11, fang(76, 112))
    + '<g transform="rotate(22 138 96)"><path d="M131 58h14v66l-7 14-7-14z" fill="#ffc037"/><path d="M131 124h14l-7 14z" fill="#ffe9c4"/><path d="M135.5 133h5l-2.5 5z" fill="#14121f"/><rect x="131" y="50" width="14" height="11" rx="4" fill="#5637cf"/></g>' + limb('M118 116Q128 122 136 110', '#f582a7') + limb('M36 112Q18 108 16 92', '#f582a7'),
  // Two matching heads, two matching bow ties.
  match: () => limb('M58 154v14M102 154v14', '#1f47b8', 13) + feet(58, 102, '#1f47b8')
    + '<path d="M26 72Q26 36 52 36T78 72V84H82V72Q82 36 108 36T134 72V126Q134 160 80 160T26 126Z" fill="#4d7df2"/>'
    + [52, 108].map((x) => `<path d="M${x} 38V22" stroke="#1f47b8" stroke-width="5" stroke-linecap="round"/><circle cx="${x}" cy="17" r="7" fill="#ffc037"/>` + eye(x - 10, 66, 9.5, 2, 1) + eye(x + 10, 66, 9.5, 2, 1) + smile(x, 83, 8) + `<path d="M${x} 112l-14-8v16zM${x} 112l14-8v16z" fill="#e2527c" stroke="#e2527c" stroke-width="3" stroke-linejoin="round"/><circle cx="${x}" cy="112" r="4.5" fill="#14121f"/>`).join('')
    + limb('M30 112Q10 116 12 134', '#4d7df2') + limb('M130 112Q150 116 148 134', '#4d7df2'),
  // Sturdy, horned, with a shield.
  trust: () => limb('M52 152v16M100 152v16', '#a63d12', 17) + feet(52, 100, '#a63d12')
    + '<path d="M34 62Q10 56 12 30Q28 44 50 46ZM118 62Q142 56 140 30Q124 44 102 46Z" fill="#a8691a"/>'
    + '<path d="M26 82Q26 44 76 44T126 82V128Q126 160 98 160H54Q26 160 26 128Z" fill="#f47b45"/>'
    + eye(57, 80, 12, 0, 1) + eye(95, 80, 12, 0, 1) + '<path d="M46 63l20 2M106 63l-20 2" stroke="#a63d12" stroke-width="6" stroke-linecap="round"/>' + smile(76, 102, 15, '<path d="M63 103l4-10 4 10zM81 103l4-10 4 10z" fill="#fff"/>') + limb('M28 110Q8 114 14 134', '#f47b45', 14)
    + '<path d="M118 100l20-8 20 8V122Q158 144 138 154Q118 144 118 122Z" fill="#5637cf"/><path d="M128 122l8 9 13-16" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>' + limb('M108 130Q114 138 122 134', '#f47b45', 14),
  // Springy, with a coil for a body, sparks for hair and a ribbon to wave.
  ideas: () => feet(56, 100, '#0a6f80') + limb('M56 164l-6-10 18-6M100 164l6-10-18-6', '#0a6f80', 9)
    + '<path d="M46 44L34 22M64 34L60 10M82 32L90 8M100 40L116 20" stroke="#ffc037" stroke-width="9" stroke-linecap="round"/>'
    + '<path d="M44 150Q26 142 40 132Q22 124 38 114H118Q134 124 116 132Q130 142 112 150Z" fill="#12a3ba"/><path d="M40 132H116M42 115H114" stroke="#0a6f80" stroke-width="5" stroke-linecap="round"/>'
    + '<ellipse cx="78" cy="76" rx="48" ry="42" fill="#22c3d9"/>' + eye(58, 70, 16, 3, -3) + eye(94, 66, 12, 2, -3) + smile(77, 92, 15, fang(66, 93) + fang(80, 93))
    + limb('M34 120Q14 116 10 98', '#22c3d9') + limb('M120 118Q138 112 138 94', '#22c3d9')
    + '<path d="M138 94V58" stroke="#14121f" stroke-width="6" stroke-linecap="round"/><path d="M138 58q14-16 20 0t-8 20q-14 4-6 18" fill="none" stroke="#e2527c" stroke-width="7" stroke-linecap="round"/>',
};
export const portrait = (id) => `<svg class="pal" viewBox="0 0 164 180" aria-hidden="true" focusable="false">${ART[id]()}</svg>`;
