// The drawings of the two helper birds and their nest. Moods and movements are
// in helper.css.
import "./helper.css";

const INK = "#2b1d1a";

const LOOKS = {
  chiku: {
    body: "#ffd652", edge: "#e7ac1a", belly: "#fff2bd", wing: "#f9c233", beak: "#f5821f", feet: "#ef7d1a", cheek: "#ff8f8f",
    shape: "M100 40C146 40 170 76 170 116C170 156 141 176 100 176C59 176 30 156 30 116C30 76 54 40 100 40Z",
    eye: { r: 14.5, shine: 5.5 },
  },
  momo: {
    body: "#b08763", edge: "#8a6444", belly: "#f4e3c9", wing: "#916b4b", beak: "#f6a623", feet: "#e8941a", cheek: "#ff8d84",
    shape:
      "M100 50C114 50 128 48 146 30C150 46 152 56 158 66C167 82 172 98 172 118C172 158 142 177 100 177C58 177 28 158 28 118C28 98 33 82 42 66C48 56 50 46 54 30C72 48 86 50 100 50Z",
    eye: { r: 17, shine: 6.5 },
  },
};

const Foot = ({ side, x, colour }) => (
  <path className={`foot-${side}`} d={`M${x} 170v10M${x} 180l-10 6M${x} 180v8M${x} 180l10 6`} fill="none" stroke={colour} strokeWidth="6" strokeLinecap="round" />
);

const Eye = ({ x, size }) => (
  <g className="pupil">
    <ellipse cx={x} cy="101" rx={size.r} ry={size.r + 1.5} fill={INK} />
    <circle cx={x - 5} cy="94" r={size.shine} fill="#fff" />
    <circle cx={x + 6} cy="108" r="2.6" fill="#fff" />
  </g>
);

const Tuft = ({ kind, look }) =>
  kind === "chiku" ? (
    <path d="M100 44C97 26 86 20 79 24M101 44C101 22 109 14 118 17M103 44C110 32 120 31 126 35" fill="none" stroke={look.edge} strokeWidth="6" strokeLinecap="round" />
  ) : (
    <path d="M92 52C94 40 100 36 100 36C100 36 106 40 108 52Z" fill={look.edge} />
  );

// mood: happy, walk, fly, worried, sleep, party, stretch, look, peck, sit, pull, dragleft, dragright, dance, carry. point: "left" or "right"
// going: the way it is walking, "left" or "right"
const BirdArt = ({ kind, mood = "happy", point = "", going = "", running = false }) => {
  const look = LOOKS[kind] || LOOKS.chiku;
  return (
    <svg className={`helper-art h-${mood}${point ? ` h-point-${point}` : ""}${going ? ` h-go-${going}` : ""}${running ? " h-run" : ""}`} viewBox="0 0 200 200" aria-hidden="true" focusable="false">
      <Foot side="l" x={78} colour={look.feet} />
      <Foot side="r" x={122} colour={look.feet} />
      <g className="all">
        <g className="tuft">
          <Tuft kind={kind} look={look} />
        </g>
        {/* raised wings, to hold something above its head; behind the body */}
        <path className="reach" d="M48 120C14 100 16 44 62 14M152 120C186 100 184 44 138 14" fill="none" stroke={look.wing} strokeWidth="19" strokeLinecap="round" />
        <path d={look.shape} fill={look.body} stroke={look.edge} strokeWidth="3.5" strokeLinejoin="round" />
        <ellipse cx="100" cy="146" rx="42" ry="27" fill={look.belly} />
        {kind === "momo" && (
          <>
            <circle cx="72" cy="100" r="29" fill="#fff6e8" />
            <circle cx="128" cy="100" r="29" fill="#fff6e8" />
            <path d="M78 146l7 7 7-7M108 146l7 7 7-7M93 160l7 7 7-7" fill="none" stroke={look.edge} strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
          </>
        )}
        <ellipse cx="56" cy="124" rx="12" ry="7.5" fill={look.cheek} opacity=".62" />
        <ellipse cx="144" cy="124" rx="12" ry="7.5" fill={look.cheek} opacity=".62" />
        <g className="look">
          <g className="eyes-open">
            <Eye x={74} size={look.eye} />
            <Eye x={126} size={look.eye} />
          </g>
        </g>
        <g className="eyes-happy" fill="none" stroke={INK} strokeWidth="6.5" strokeLinecap="round">
          <path d="M61 106Q74 88 87 106" />
          <path d="M113 106Q126 88 139 106" />
        </g>
        <g className="eyes-shut" fill="none" stroke={INK} strokeWidth="5.5" strokeLinecap="round">
          <path d="M61 101Q74 113 87 101" />
          <path d="M113 101Q126 113 139 101" />
        </g>
        <g className="brows" fill="none" stroke={INK} strokeWidth="4.5" strokeLinecap="round">
          <path d="M58 80Q70 79 82 71" />
          <path d="M142 80Q130 79 118 71" />
        </g>
        <g className="beak-shut">
          <path d="M89 114Q100 106 111 114Q106 127 100 127Q94 127 89 114Z" fill={look.beak} />
          <path d="M91 116Q100 120 109 116" fill="none" stroke="#a54a0a" strokeWidth="2" strokeLinecap="round" />
        </g>
        <g className="beak-open">
          <path d="M90 115Q100 142 110 115Z" fill="#a8402a" />
          <ellipse cx="100" cy="127" rx="5" ry="3.5" fill="#ff8f8f" />
          <path d="M87 115Q100 103 113 115Q100 120 87 115Z" fill={look.beak} />
        </g>
        <path className="wing-l" d="M42 114C22 118 14 146 30 158C46 156 54 136 42 114Z" fill={look.wing} />
        <path className="wing-r" d="M158 114C178 118 186 146 170 158C154 156 146 136 158 114Z" fill={look.wing} />
      </g>
      <g className="zzz" fill="#5b7bd5" fontWeight="700">
        <text x="146" y="66" fontSize="24">z</text>
        <text x="160" y="48" fontSize="30">z</text>
        <text x="174" y="30" fontSize="36">z</text>
      </g>
      <g className="notes" fill="#8b5cf6" fontSize="38" fontWeight="700">
        <text x="6" y="64">♪</text>
        <text x="168" y="42">♫</text>
      </g>
      <g className="confetti">
        <rect x="20" y="40" width="9" height="14" rx="2" fill="#2f9be0" />
        <circle cx="46" cy="18" r="6" fill="#e8457c" />
        <rect x="84" y="4" width="14" height="8" rx="2" fill="#35b37e" />
        <circle cx="140" cy="14" r="6" fill="#ffb300" />
        <rect x="170" y="36" width="9" height="14" rx="2" fill="#8b5cf6" />
        <circle cx="14" cy="84" r="5" fill="#ffb300" />
        <circle cx="188" cy="82" r="5" fill="#35b37e" />
      </g>
    </svg>
  );
};

// the twigs are fixed numbers, so the nest looks the same every time
const TONES = ["#8a5a34", "#a8743f", "#c4934f", "#6f4527"];
const TWIGS = {
  back: [
    [16, 22, 34, 6, -4], [30, 18, 40, -8, 3], [62, 15, 44, -6, 6], [96, 18, 34, -5, 8], [22, 28, 30, 7, 2],
    [58, 27, 46, 9, -3], [104, 26, 32, 6, -6], [40, 14, 36, -7, 2],
  ],
  front: [
    [16, 40, 38, 10, 6], [26, 48, 46, 8, 2], [44, 43, 52, 12, -2], [70, 50, 48, 9, -6], [96, 44, 40, 8, -8],
    [20, 52, 34, 6, 8], [38, 58, 50, 8, -1], [78, 58, 40, 5, -7], [58, 63, 44, 3, -2], [104, 50, 30, 4, -9],
    [32, 44, 40, 4, 10], [84, 40, 42, 8, 1], [50, 52, 40, -6, 4], [66, 40, 34, 9, 5],
  ],
};

export const Nest = ({ layer }) => (
  <svg className={`helper-nest helper-nest-${layer}`} viewBox="0 0 160 70" aria-hidden="true" focusable="false">
    {layer === "back" ? (
      <>
        <ellipse cx="80" cy="30" rx="66" ry="18" fill="#6f4527" />
        <ellipse cx="80" cy="32" rx="56" ry="13" fill="#543219" />
      </>
    ) : (
      <path d="M14 32C26 48 134 48 146 32C142 58 118 68 80 68C42 68 18 58 14 32Z" fill="#9a6838" />
    )}
    {TWIGS[layer].map(([x, y, w, bend, tilt], i) => (
      <path key={`${x}-${y}`} d={`M${x} ${y}q${w / 2} ${bend} ${w} ${tilt}`} fill="none" stroke={TONES[(i * 3 + 1) % TONES.length]} strokeWidth={2 + (i % 3) * 0.7} strokeLinecap="round" />
    ))}
  </svg>
);

export default BirdArt;
