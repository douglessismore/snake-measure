// Natural-history plates. Size ranges are approximate keeper references; they vary
// by locality, sex and age, and each plate says so.
const S = (d, w = 2) => `stroke="${d}" stroke-width="${w}" fill="none" stroke-linecap="round" stroke-linejoin="round"`;
const INK = '#EEF0E6', LICHEN = '#B8E86A';

export const SPECIES = {
  hognose: {
    id: 'hognose',
    common: 'Western hognose', latin: 'Heterodon nasicus', author: 'Baird & Girard, 1852',
    family: 'Colubridae', status: 'Least Concern',
    measure: 'length', measureLabel: 'nose to tail tip', pronoun: 'her',
    icon: `<path d="M3 15c3 0 3-6 6-6s3 6 6 6 3-6 6-6" ${S('currentColor', 1.8)}/>`,
    callout: 'Upturned rostral scale',
    size: {
      max: 36, ticks: [0, 6, 12, 18, 24, 30, 36],
      bands: [{ label: 'adult males', from: 15, to: 24 }, { label: 'adult females', from: 24, to: 36 }],
      note: 'Females grow noticeably larger than males. Ranges are approximate, from keeper references, and vary by locality and age.',
    },
    habitat: {
      title: 'Where they live',
      text: 'Sandy and gravelly prairies of the Great Plains, from southern Canada to northern Mexico. They spend much of their time burrowed in loose soil.',
      svg: `<rect width="350" height="132" fill="#17231C"/><circle cx="286" cy="40" r="15" fill="#F5A453" fill-opacity="0.75"/>
        <path d="M0 58 C 60 50, 120 56, 180 52 S 300 50, 350 56 V74 H0Z" fill="#30482F"/>
        <g stroke="#6F8F55" stroke-width="1.4" stroke-linecap="round"><path d="M14 66l-3-12M18 66l2-14M24 66l-2-9M60 64l-4-13M64 64l1-15M70 64l3-10M118 64l-3-11M122 64l2-13M168 62l-2-12M172 62l3-14M178 62l-1-9M226 62l-4-12M230 62l1-14M276 62l-3-10M280 62l3-13M322 64l-2-12M326 64l2-10"/></g>
        <rect y="72" width="350" height="60" fill="#6B5537"/>
        <g fill="#8C7350"><circle cx="30" cy="90" r="1.6"/><circle cx="74" cy="112" r="1.4"/><circle cx="132" cy="84" r="1.5"/><circle cx="210" cy="118" r="1.6"/><circle cx="300" cy="96" r="1.5"/><circle cx="330" cy="122" r="1.4"/><circle cx="250" cy="82" r="1.3"/></g>
        <path d="M176 72 C 172 90, 186 100, 214 106 S 262 112, 268 104" stroke="#4E3D27" stroke-width="22" fill="none" stroke-linecap="round"/>
        <path d="M224 106 C 236 98, 250 112, 262 104" stroke="#EDE5D5" stroke-width="6" fill="none" stroke-linecap="round"/>
        <ellipse cx="226" cy="106" rx="4.5" ry="3.5" fill="#E3B783"/>`,
    },
    behaviour: {
      title: 'The famous bluff',
      steps: [
        { name: 'Hiss', text: 'A loud, puffed-up hiss.', svg: `<path d="M6 32c8 0 8-10 16-10s6-12 14-12" ${S(INK, 2.4)}/><path d="M40 6c3 2 3 6 0 8M43 3c5 4 5 10 0 14" ${S(LICHEN, 1.8)}/>` },
        { name: 'Hood', text: 'Flattens the neck to look bigger.', svg: `<path d="M24 6c4 0 6 3 6 6 6 3 10 10 10 18H8c0-8 4-15 10-18 0-3 2-6 6-6z" ${S(INK, 2.2)}/><path d="M24 14v16" stroke="${LICHEN}" stroke-width="1.6" stroke-dasharray="2 3"/>` },
        { name: 'Fake strike', text: 'Lunges with its mouth closed.', svg: `<path d="M6 30c6 0 10-4 14-10s8-8 14-8h4" ${S(INK, 2.4)}/><path d="M42 8l4 4-4 4M30 26h10M34 32h8" ${S(LICHEN, 1.8)}/>` },
        { name: 'Play dead', text: 'Rolls belly-up, tongue out. Flip it back and it rolls over again.', svg: `<path d="M8 26c0-10 8-16 16-16s16 6 16 14-8 10-14 8" ${S(INK, 2.4)}/><path d="M26 32l-3 5M26 32l2 5" ${S(LICHEN, 1.6)}/><path d="M14 20h4M20 16h4M28 15h4" ${S(LICHEN, 1.4)}/>` },
      ],
    },
    anatomy: {
      title: 'Built for digging, made for toads',
      text: 'The upturned, reinforced rostral scale works like a shovel in sandy soil. In the wild they eat mostly toads, plus frogs, lizards and reptile eggs. Enlarged rear teeth and mild saliva help with toads that puff up when caught. Generally harmless to people, though a rare bite can swell.',
      svg: `<path d="M30 70 C 60 72, 110 74, 160 70 C 200 66, 236 58, 262 50 C 278 45, 292 36, 300 26 C 303 22, 306 24, 305 30 C 303 42, 296 54, 284 62 C 262 76, 220 84, 170 86 C 110 88, 60 86, 30 84" ${S(INK)}/>
        <path d="M296 30 C 300 26, 303 24, 305 28" ${S(LICHEN, 3.5)}/><circle cx="262" cy="58" r="5" ${S(INK, 1.8)}/><circle cx="262" cy="58" r="2" fill="${INK}"/>
        <path d="M296 62 C 270 72, 236 76, 206 76" ${S('#A9B3A4', 1.4)}/><path d="M306 26L326 14" stroke="${LICHEN}" stroke-width="1.2"/>
        <text x="300" y="10" font-family="Inter Tight, system-ui, sans-serif" font-size="12" fill="${LICHEN}">rostral</text>`,
    },
    stats: [
      { label: 'Scales', value: '23 rows', text: 'Usually, around mid-body. Keeled, with a divided anal plate.' },
      { label: 'Lifespan in care', value: '15–20 yrs', text: 'Many fast through winter. That’s normal, so trends matter more than any one meal.' },
    ],
    notes: [
      'That upturned snout is a reinforced scale, the rostral, built for digging through sandy soil.',
      'Famous bluffers: they hiss and flatten the neck, and if that fails, roll over and play dead.',
      'Winter fasts are normal. A steady length curve says more than any single meal.',
    ],
  },

  boa: {
    id: 'boa',
    common: 'Hog Island boa', latin: 'Boa imperator', author: 'Daudin, 1803',
    family: 'Boidae', status: 'CITES App. II',
    measure: 'length', measureLabel: 'nose to tail tip', pronoun: 'your boa',
    icon: `<path d="M3 15c3 0 3-6 6-6s3 6 6 6 3-6 6-6" ${S('currentColor', 1.8)}/>`,
    callout: 'Nose',
    setupNote: 'Use the biggest plain tray or sheet you have, and stand higher so the whole coil fits.',
    size: {
      max: 84, ticks: [0, 12, 24, 36, 48, 60, 72, 84],
      bands: [{ label: 'adult males', from: 36, to: 60 }, { label: 'adult females', from: 48, to: 72 }],
      note: 'A dwarf island form: far smaller than mainland boas. Ranges are approximate, from keeper references, and vary with age and sex.',
    },
    habitat: {
      title: 'Where they live',
      text: 'The Cayos Cochinos, small islands off the Caribbean coast of Honduras, in dry forest and coastal scrub. Heavy collecting for the pet trade in the 1980s and ’90s led to their protection; nearly all in care today are captive-bred.',
      svg: `<rect width="350" height="132" fill="#13202A"/><circle cx="62" cy="34" r="14" fill="#F5A453" fill-opacity="0.7"/>
        <path d="M0 96 C 60 92, 120 98, 180 94 S 300 92, 350 96 V132 H0Z" fill="#1E4A5A"/>
        <g stroke="#2E6A7C" stroke-width="1.2" stroke-linecap="round"><path d="M20 108h26M90 116h30M170 106h22M240 118h34M300 108h24"/></g>
        <path d="M120 96 C 140 60, 200 46, 250 60 C 280 68, 300 84, 310 96Z" fill="#30482F"/>
        <path d="M196 62 C 194 44, 200 30, 204 22M204 22c-10 0-18 4-22 8M204 22c8-4 18-4 24 0M204 22c-4-6-10-8-16-8M204 22c6-6 14-8 20-6" ${S('#6F8F55', 2)}/>
        <path d="M150 88 C 160 74, 186 78, 196 86 S 224 96, 236 84" stroke="#C9A98A" stroke-width="7" fill="none" stroke-linecap="round"/>
        <path d="M150 88 C 160 74, 186 78, 196 86 S 224 96, 236 84" stroke="#8C6A4F" stroke-width="7" stroke-dasharray="6 8" fill="none" stroke-linecap="round"/>`,
    },
    behaviour: {
      title: 'How a boa hunts',
      steps: [
        { name: 'Wait', text: 'An ambush hunter: still for hours, tongue sampling the air.', svg: `<path d="M6 30c6-8 14-8 20 0s14 8 20 0" ${S(INK, 2.4)}/><path d="M40 12l4-2M40 12l4 2" ${S(LICHEN, 1.6)}/>` },
        { name: 'Strike', text: 'A fast strike to grip with many small, backward-curved teeth.', svg: `<path d="M6 32c8 0 10-12 18-14s12-6 16-10" ${S(INK, 2.4)}/><path d="M40 8l5-3M40 8l5 2" ${S(LICHEN, 1.8)}/>` },
        { name: 'Coil', text: 'Wraps prey and tightens with each exhale it makes.', svg: `<circle cx="24" cy="20" r="12" ${S(INK, 2.4)}/><circle cx="24" cy="20" r="6" ${S(LICHEN, 1.8)}/>` },
        { name: 'Stop the flow', text: 'Constriction kills by stopping blood flow, far faster than suffocation (Boback et al., 2015).', svg: `<path d="M8 20h32" ${S(INK, 2.4)}/><path d="M24 10v20" ${S(LICHEN, 2)}/><path d="M18 14l12 12" ${S(LICHEN, 1.6)}/>` },
      ],
    },
    anatomy: {
      title: 'Leftover legs',
      text: 'Either side of the vent sits a small claw-like spur: the visible remnant of a hind limb, attached to tiny pelvic bones inside. Males usually have larger spurs and use them during courtship. Boas also give birth to live young instead of laying eggs.',
      svg: `<path d="M10 40 C 80 30, 150 34, 200 44 S 300 56, 340 50" ${S(INK)}/><path d="M10 70 C 80 62, 150 66, 200 74 S 300 82, 340 76" ${S(INK)}/>
        <ellipse cx="206" cy="60" rx="10" ry="3" ${S('#A9B3A4', 1.6)}/>
        <path d="M190 72 l-6 12 M222 74 l6 12" ${S(LICHEN, 3)}/>
        <path d="M228 86L262 92" stroke="${LICHEN}" stroke-width="1.2"/>
        <text x="266" y="96" font-family="Inter Tight, system-ui, sans-serif" font-size="12" fill="${LICHEN}">spurs</text>
        <text x="186" y="30" font-family="Inter Tight, system-ui, sans-serif" font-size="12" fill="#A9B3A4">vent</text>`,
    },
    stats: [
      { label: 'Lifespan in care', value: '20–30 yrs', text: 'A long commitment. Growth slows a lot after the first few years.' },
      { label: 'Birth', value: 'Live young', text: 'No eggs: babies are born fully formed and on their own from day one.' },
    ],
    notes: [
      'The spurs beside the vent are leftover hind limbs, larger on males.',
      'Hog Island boas are an island dwarf form, much smaller than mainland boas.',
      'Constriction stops blood flow; it’s faster than suffocation.',
    ],
  },

  gecko: {
    id: 'gecko',
    common: 'Crested gecko', latin: 'Correlophus ciliatus', author: 'Guichenot, 1866',
    family: 'Diplodactylidae', status: 'Vulnerable',
    measure: 'svl', measureLabel: 'snout to vent', pronoun: 'your gecko',
    icon: `<path d="M12 4c2 0 3 2 3 4s-1 4-1 6 2 4 2 6M12 4c-2 0-3 2-3 4s1 4 1 6M7 10l-3-1M17 10l3-1M8 16l-3 2M16 16l3 2" ${S('currentColor', 1.6)}/>`,
    callout: 'Snout',
    setupNote: 'Geckos are measured snout to vent, because a dropped tail never grows back. After the photo, drag the tail marker to the vent.',
    size: {
      max: 6, ticks: [0, 1, 2, 3, 4, 5, 6],
      bands: [{ label: 'hatchlings', from: 1.5, to: 2 }, { label: 'adults', from: 4, to: 5 }],
      note: 'Snout-to-vent length (SVL). Total length with tail is roughly double. Ranges are approximate, from keeper references.',
    },
    habitat: {
      title: 'Where they live',
      text: 'Humid forest in the far south of New Caledonia, on the Isle of Pines and nearby Grande Terre, living high in shrubs and trees. Thought extinct until they were rediscovered in 1994.',
      svg: `<rect width="350" height="132" fill="#12201A"/>
        <g fill="#1F3A28"><circle cx="40" cy="30" r="34"/><circle cx="120" cy="10" r="40"/><circle cx="230" cy="20" r="44"/><circle cx="320" cy="34" r="36"/></g>
        <path d="M0 98 C 80 84, 160 92, 240 78 S 330 70, 350 72" stroke="#5A4430" stroke-width="9" fill="none" stroke-linecap="round"/>
        <g fill="#2F5A3A"><ellipse cx="70" cy="84" rx="14" ry="5" transform="rotate(-20 70 84)"/><ellipse cx="292" cy="70" rx="14" ry="5" transform="rotate(15 292 70)"/></g>
        <path d="M160 82 C 170 74, 190 72, 204 76 C 212 78, 218 76, 224 72" stroke="#D69A5C" stroke-width="8" fill="none" stroke-linecap="round"/>
        <path d="M160 82 C 150 90, 140 92, 132 88" stroke="#D69A5C" stroke-width="4" fill="none" stroke-linecap="round"/>
        <path d="M172 76l-4 8M196 74l-2 8M178 74l-4-6M200 74l2-6" ${S('#D69A5C', 2.5)}/>
        <circle cx="222" cy="71" r="1.6" fill="#12201A"/>`,
    },
    behaviour: {
      title: 'Small habits, big character',
      steps: [
        { name: 'Leap', text: 'Jumps branch to branch, landing with sticky toe pads.', svg: `<path d="M6 32 C 14 8, 30 8, 40 30" ${S(INK, 2.2)}/><path d="M36 26l4 4 4-5" ${S(LICHEN, 1.8)}/>` },
        { name: 'Lick its eyes', text: 'No eyelids: it wipes its eyes clean with its tongue.', svg: `<circle cx="20" cy="18" r="8" ${S(INK, 2.2)}/><circle cx="20" cy="18" r="3" fill="${INK}"/><path d="M30 30c4-2 6-6 4-10" ${S(LICHEN, 2)}/>` },
        { name: 'Drop the tail', text: 'Sheds its tail to escape. It never grows back.', svg: `<path d="M4 20h22" ${S(INK, 2.4)}/><path d="M32 20c4 0 6 4 10 4" ${S(LICHEN, 2.2)}/><path d="M28 14v12" stroke="#A9B3A4" stroke-width="1.4" stroke-dasharray="2 2"/>` },
        { name: 'Fire up', text: 'Colours deepen at night when it’s active.', svg: `<path d="M30 8a12 12 0 1 0 8 20 10 10 0 0 1-8-20z" ${S(INK, 2.2)}/><circle cx="14" cy="10" r="1.6" fill="${LICHEN}"/><circle cx="8" cy="20" r="1.2" fill="${LICHEN}"/>` },
      ],
    },
    anatomy: {
      title: 'Sticky feet, and a sticky tail',
      text: 'Each toe pad carries rows of lamellae covered in microscopic hairs that grip by sheer contact. The tail tip has a small pad of its own, so the tail works as a fifth hand. The “eyelash” crests that name the species run from the eyes down the back.',
      svg: `<path d="M120 80 C 120 60, 130 46, 150 40" ${S(INK)}/><path d="M150 40 C 160 26, 170 18, 186 14" ${S(INK)}/>
        <path d="M150 40 C 170 36, 190 38, 206 34" ${S(INK)}/><path d="M150 40 C 168 46, 184 56, 196 66" ${S(INK)}/>
        <g ${S(LICHEN, 1.6)}><path d="M178 18l4 4M182 15l4 4M199 32l2 5M203 31l2 5M188 58l-3 4M192 61l-3 4"/></g>
        <ellipse cx="186" cy="14" rx="7" ry="5" ${S(LICHEN, 1.8)}/><ellipse cx="206" cy="34" rx="7" ry="5" ${S(LICHEN, 1.8)}/><ellipse cx="196" cy="66" rx="7" ry="5" ${S(LICHEN, 1.8)}/>
        <path d="M214 30L250 22" stroke="${LICHEN}" stroke-width="1.2"/>
        <text x="254" y="26" font-family="Inter Tight, system-ui, sans-serif" font-size="12" fill="${LICHEN}">lamellae</text>`,
    },
    stats: [
      { label: 'Lifespan in care', value: '15–20 yrs', text: 'Hardy and long-lived when kept cool, around room temperature.' },
      { label: 'Diet', value: 'Fruit + bugs', text: 'In the wild: fruit, nectar and insects. In care: complete fruit diets plus insects.' },
    ],
    notes: [
      'Measured snout to vent, because a dropped tail never grows back.',
      'Rediscovered in 1994 after being thought extinct for over a century.',
      'No eyelids: they lick their eyes clean.',
    ],
  },
};

export const SPECIES_ORDER = ['hognose', 'boa', 'gecko'];
