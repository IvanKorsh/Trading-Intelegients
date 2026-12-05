import React from 'react';

interface SparklineProps {
  data: number[];
  color?: string;
  isPositive?: boolean;
  width?: number;
  height?: number;
  showFill?: boolean;
}

export const Sparkline: React.FC<SparklineProps> = ({
  data,
  color,
  isPositive = true,
  width = 90,
  height = 28,
  showFill = true,
}) => {
  if (!data || data.length < 2) return null;

  const min = Math.min(...data);
  const max = Math.max(...data);
  const range = max - min || 1;

  const strokeColor = color || (isPositive ? '#10D6A0' : '#F65F72');
  const gradientId = `spark-grad-${Math.random().toString(36).substring(2, 9)}`;

  // Map data points to SVG coordinates with padding
  const paddingY = 4;
  const paddingX = 2;
  const usableWidth = width - paddingX * 2;
  const usableHeight = height - paddingY * 2;

  const points = data.map((val, idx) => {
    const x = paddingX + (idx / (data.length - 1)) * usableWidth;
    const y = height - paddingY - ((val - min) / range) * usableHeight;
    return { x, y };
  });

  // Generate smooth cubic bezier curve
  let pathD = `M ${points[0].x} ${points[0].y}`;
  for (let i = 0; i < points.length - 1; i++) {
    const curr = points[i];
    const next = points[i + 1];
    const cx1 = curr.x + (next.x - curr.x) / 2;
    const cy1 = curr.y;
    const cx2 = curr.x + (next.x - curr.x) / 2;
    const cy2 = next.y;
    pathD += ` C ${cx1} ${cy1}, ${cx2} ${cy2}, ${next.x} ${next.y}`;
  }

  const fillD = `${pathD} L ${points[points.length - 1].x} ${height} L ${points[0].x} ${height} Z`;

  return (
    <svg width={width} height={height} className="overflow-visible block">
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={strokeColor} stopOpacity="0.35" />
          <stop offset="100%" stopColor={strokeColor} stopOpacity="0.0" />
        </linearGradient>
      </defs>
      {showFill && <path d={fillD} fill={`url(#${gradientId})`} />}
      <path
        d={pathD}
        fill="none"
        stroke={strokeColor}
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
};

export const MiniDonut: React.FC<{
  percent: number;
  size?: number;
  strokeWidth?: number;
  color?: string;
}> = ({ percent, size = 42, strokeWidth = 5, color = '#38BDF8' }) => {
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (percent / 100) * circumference;

  return (
    <svg width={size} height={size} className="transform -rotate-90">
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        stroke="rgba(148, 163, 184, 0.15)"
        strokeWidth={strokeWidth}
        fill="transparent"
      />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        stroke={color}
        strokeWidth={strokeWidth}
        strokeDasharray={circumference}
        strokeDashoffset={offset}
        strokeLinecap="round"
        fill="transparent"
        className="transition-all duration-700 ease-out"
      />
    </svg>
  );
};

export const MiniBars: React.FC<{
  values?: number[];
  color?: string;
  height?: number;
  width?: number;
}> = ({ values = [40, 75, 100], color = '#A278F7', height = 32, width = 38 }) => {
  return (
    <div className="flex items-end gap-1.5" style={{ height, width }}>
      {values.map((v, i) => (
        <div
          key={i}
          className="flex-1 rounded-sm transition-all duration-500"
          style={{
            height: `${v}%`,
            backgroundColor: color,
            opacity: 0.6 + (i * 0.4) / values.length,
          }}
        />
      ))}
    </div>
  );
};
