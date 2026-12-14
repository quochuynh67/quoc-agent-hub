import React, { useMemo, useState } from 'react';

// Neurons sit on a golden-angle spiral inside the outline; each links to its two nearest neighbours.
const GOLDEN = 2.39996323;
const COLORS = { on: 'var(--accent)', error: 'var(--warn)', off: 'var(--muted)' };

function layout(count, width, height) {
  return Array.from({ length: count }, (_, index) => {
    const radius = Math.sqrt((index + 0.5) / count) * 0.86;
    const angle = index * GOLDEN;
    return {
      x: width * (0.5 + 0.44 * radius * Math.cos(angle)),
      y: height * (0.5 + 0.42 * radius * Math.sin(angle)),
    };
  });
}

function links(points) {
  const pairs = new Map();
  points.forEach((point, i) => {
    points
      .map((other, j) => ({ j, d: (other.x - point.x) ** 2 + (other.y - point.y) ** 2 }))
      .filter(({ j }) => j !== i)
      .sort((a, b) => a.d - b.d)
      .slice(0, 2)
      .forEach(({ j }) => {
        const key = [Math.min(i, j), Math.max(i, j)].join('-');
        pairs.set(key, [Math.min(i, j), Math.max(i, j)]);
      });
  });
  return [...pairs.values()];
}

export default function Brain({ nodes, activeId, onSelect }) {
  const [hover, setHover] = useState(null);
  const width = 680;
  const height = 300;
  const points = useMemo(() => layout(Math.max(nodes.length, 1), width, height), [nodes.length]);
  const edges = useMemo(() => links(points), [points]);
  const focus = hover ?? activeId;
  return (
    <div className="brain-wrap">
      <svg viewBox={`0 0 ${width} ${height}`} role="img" className="brain" aria-labelledby="brain-title brain-desc">
        <title id="brain-title">Bản đồ nguồn kiến thức</title>
        <desc id="brain-desc">{`${nodes.filter((node) => node.state === 'on').length} trên ${nodes.length} nguồn đang được đọc.`}</desc>
        <ellipse cx={width / 2} cy={height / 2} rx={width / 2 - 6} ry={height / 2 - 6} className="brain-outline" />
        {edges.map(([a, b]) => (
          <line key={`${a}-${b}`} x1={points[a].x} y1={points[a].y} x2={points[b].x} y2={points[b].y} className="synapse" />
        ))}
        {points.map((point, i) => {
          const node = nodes[i];
          if (!node) return <circle key={i} cx={point.x} cy={point.y} r={3} className="neuron-empty" />;
          const selected = focus === node.id;
          return (
            <g
              key={node.id}
              className={`neuron ${node.state} ${selected ? 'selected' : ''} ${onSelect ? 'clickable' : ''}`}
              onMouseEnter={() => setHover(node.id)}
              onMouseLeave={() => setHover(null)}
              onClick={onSelect ? () => onSelect(node.id) : undefined}
            >
              <circle cx={point.x} cy={point.y} r={selected ? 9 : 6} fill={COLORS[node.state]} />
              <title>{`${node.name} — ${node.detail}`}</title>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
