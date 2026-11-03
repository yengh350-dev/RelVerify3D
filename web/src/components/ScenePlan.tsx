import { makeWorld } from "../../../dist/mission-engine.js";
export default function ScenePlan({ domain }: { domain: string }) {
  if (domain === "barn")
    return (
      <svg viewBox="0 0 360 200" aria-label="BARN 栅格示意">
        <rect width="360" height="200" fill="#253543" />
        {Array.from({ length: 72 }, (_, i) => {
          const x = (i * 137) % 338,
            y = (i * 71) % 178;
          return (
            <circle
              key={i}
              cx={x + 10}
              cy={y + 10}
              r={6 + (i % 4)}
              fill="#a4b0b7"
            />
          );
        })}
        <path
          d="M30 160Q80 60 145 100T310 35"
          fill="none"
          stroke="#ec9f4a"
          strokeWidth="3"
        />
      </svg>
    );
  const w = makeWorld(domain);
  const sx = 320 / w.size[0],
    sz = 160 / w.size[1];
  return (
    <svg
      viewBox="0 0 360 200"
      role="img"
      aria-label={w.kind + " 几何平面图，尺寸 " + w.size.join(" × ") + " 米"}
    >
      <rect width="360" height="200" fill="#253543" />
      <defs>
        <pattern
          id={"grid-" + domain}
          width="20"
          height="20"
          patternUnits="userSpaceOnUse"
        >
          <path d="M20 0H0V20" stroke="#496070" strokeWidth=".4" fill="none" />
        </pattern>
      </defs>
      <rect
        x="20"
        y="20"
        width="320"
        height="160"
        fill={"url(#grid-" + domain + ")"}
      />
      {w.obstacles.map((o: any, i: number) => (
        <rect
          key={i}
          x={180 + (o.x - o.sx / 2) * sx}
          y={100 + (o.z - o.sz / 2) * sz}
          width={o.sx * sx}
          height={o.sz * sz}
          rx="2"
          fill={domain === "solar" ? "#537ca1" : "#8098a6"}
          stroke="#b3c0c6"
          strokeWidth=".5"
        />
      ))}
      <polyline
        points={[w.start, ...w.goals.map((g: any) => g.pos)]
          .map((p: any) => [180 + p[0] * sx, 100 + p[2] * sz].join(","))
          .join(" ")}
        stroke="#efad63"
        strokeWidth="2"
        fill="none"
        strokeDasharray="4 4"
      />
      {w.goals.map((g: any) => (
        <g key={g.id}>
          <circle
            cx={180 + g.pos[0] * sx}
            cy={100 + g.pos[2] * sz}
            r="5"
            fill="#efad63"
          />
          <text
            x={188 + g.pos[0] * sx}
            y={103 + g.pos[2] * sz}
            fill="white"
            fontSize="10"
          >
            {g.id}
          </text>
        </g>
      ))}
      <text x="24" y="192" fill="#d6e0e7" fontSize="10">
        {w.size[0]} × {w.size[1]} m · 任务连线示意
      </text>
    </svg>
  );
}
