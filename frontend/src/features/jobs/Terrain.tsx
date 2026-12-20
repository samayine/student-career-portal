// A line drawing of successive ridges. The peaks move slightly with distance.
function ridge(layer: number) {
  const points = []
  for (let x = 0; x <= 800; x += 4) {
    const peak = (center: number, width: number) => Math.exp(-(((x - center) / width) ** 2))
    const wave = Math.sin(x / 35 + layer / 6) * 9 + Math.cos(x / 14 - layer / 5) * 3
    const y = 280 + 3.6 * layer + wave
      - peak(415 + layer * 3, 87 + layer * 2) * (155 - layer * 1.9)
      - peak(262 - layer * 3, 90) * (65 + layer * 0.6)
      - peak(700 - layer * 3, 115) * (97 + layer * 0.8)
    points.push(`${x} ${y.toFixed(1)}`)
  }
  return "M" + points.join("L")
}

const ridges = Array.from({ length: 58 }, (_, i) => ridge(i))

export default function Terrain() {
  return (
    <svg aria-hidden viewBox="0 0 800 480" className="[mask-image:linear-gradient(to_right,transparent,black_25%)] pointer-events-none absolute -right-28 top-0 hidden h-full w-[69%] lg:block" preserveAspectRatio="xMidYMid slice">
      <defs>
        <linearGradient id="sun" x2="0" y2="1">
          <stop stopColor="#b3ffdb" /><stop offset="1" stopColor="#267b86" />
        </linearGradient>
        <linearGradient id="ridge" x2="0" y2="1">
          <stop stopColor="#89ffcd" /><stop offset="1" stopColor="#4589d9" />
        </linearGradient>
        <linearGradient id="fade">
          <stop stopColor="white" stopOpacity="0" /><stop offset=".45" stopColor="white" />
        </linearGradient>
        <mask id="terrain-mask"><rect width="800" height="480" fill="url(#fade)" /></mask>
      </defs>
      <g mask="url(#terrain-mask)">
        {[132, 166, 200].map(radius => <circle key={radius} cx="501" cy="170" r={radius} stroke="#9fe8dc" strokeOpacity=".16" fill="none" strokeDasharray="2 5" />)}
        <circle cx="501" cy="170" r="103" fill="url(#sun)" />
        <path d={ridges[0] + "V480H0Z"} fill="hsl(var(--background))" />
        {ridges.map((d, i) => <path key={i} d={d} stroke="url(#ridge)" fill="none" strokeOpacity={0.85 - i / 78} strokeWidth={i % 7 ? 0.85 : 1.5} />)}
        <path stroke="#a5ffdb" d="M280 100h12m-6-6v12M665 76h14m-7-7v14M341 46h6m-3-3v6M610 154h8m-4-4v8" />
      </g>
    </svg>
  )
}
