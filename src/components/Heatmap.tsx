'use client';

import { motion, AnimatePresence } from 'framer-motion';
import { PressureLevel } from '@/types';
import { getPressureColor, getPressureGradient } from '@/lib/wasm';

interface HeatmapProps {
  heatmapData: number[][];
  width: number;
  height: number;
  cellSize?: number;
  onCellHover?: (x: number, y: number, intensity: number) => void;
  interactive?: boolean;
}

export function Heatmap({
  heatmapData,
  width,
  height,
  cellSize = 20,
  onCellHover,
  interactive = true,
}: HeatmapProps) {
  const gridSize = heatmapData.length;
  const displayCellSize = Math.min(cellSize, width / gridSize, height / gridSize);

  return (
    <div
      className="relative overflow-hidden rounded-lg"
      style={{ width, height }}
    >
      <svg
        width={width}
        height={height}
        className="absolute inset-0"
      >
        <defs>
          <filter id="blur">
            <feGaussianBlur stdDeviation="4" />
          </filter>
        </defs>
      </svg>

      <div
        className="absolute inset-0"
        style={{
          display: 'grid',
          gridTemplateColumns: `repeat(${gridSize}, 1fr)`,
          gridTemplateRows: `repeat(${gridSize}, 1fr)`,
        }}
      >
        {heatmapData.map((row, y) =>
          row.map((intensity, x) => (
            <motion.div
              key={`${x}-${y}`}
              className="w-full h-full"
              initial={{ opacity: 0, scale: 0.5 }}
              animate={{
                opacity: intensity > 0 ? 1 : 0,
                scale: intensity > 0 ? 1 : 0.5,
              }}
              transition={{
                duration: 0.3,
                delay: (x + y) * 0.01,
              }}
              style={{
                backgroundColor: getPressureGradient(intensity),
              }}
              onMouseEnter={() => {
                if (interactive && onCellHover) {
                  onCellHover(x, y, intensity);
                }
              }}
            />
          ))
        )}
      </div>

      <div className="absolute inset-0 pointer-events-none">
        {heatmapData.map((row, y) =>
          row.map((intensity, x) => (
            <motion.div
              key={`pulse-${x}-${y}`}
              className="absolute rounded-full"
              style={{
                left: `${(x / gridSize) * 100}%`,
                top: `${(y / gridSize) * 100}%`,
                width: displayCellSize * 2,
                height: displayCellSize * 2,
                backgroundColor: intensity > 0.5 ? getPressureGradient(intensity) : 'transparent',
                transform: 'translate(-50%, -50%)',
              }}
              animate={{
                opacity: intensity > 0.5 ? [0.3, 0.6, 0.3] : 0,
                scale: intensity > 0.5 ? [1, 1.3, 1] : 1,
              }}
              transition={{
                duration: 2,
                repeat: Infinity,
                delay: (x + y) * 0.2,
              }}
            />
          ))
        )}
      </div>
    </div>
  );
}

interface PressureIndicatorProps {
  level: PressureLevel;
  showAnimation?: boolean;
  size?: 'sm' | 'md' | 'lg';
}

export function PressureIndicator({
  level,
  showAnimation = true,
  size = 'md',
}: PressureIndicatorProps) {
  const sizeClasses = {
    sm: 'w-3 h-3',
    md: 'w-4 h-4',
    lg: 'w-6 h-6',
  };

  const levelLabels = {
    Low: '畅通',
    Medium: '适中',
    High: '拥挤',
    Critical: '严重',
  };

  return (
    <div className="flex items-center gap-2">
      <motion.div
        className={`${sizeClasses[size]} rounded-full`}
        style={{ backgroundColor: getPressureColor(level) }}
        animate={
          showAnimation && (level === 'High' || level === 'Critical')
            ? {
                scale: [1, 1.2, 1],
                opacity: [1, 0.7, 1],
              }
            : {}
        }
        transition={{
          duration: 1.5,
          repeat: Infinity,
        }}
      />
      <span
        className="text-sm font-medium"
        style={{ color: getPressureColor(level) }}
      >
        {levelLabels[level]}
      </span>
    </div>
  );
}

interface AttractionMarkerProps {
  x: number;
  y: number;
  name: string;
  waitTime: number;
  pressureLevel: PressureLevel;
  onClick?: () => void;
  isSelected?: boolean;
}

export function AttractionMarker({
  x,
  y,
  name,
  waitTime,
  pressureLevel,
  onClick,
  isSelected = false,
}: AttractionMarkerProps) {
  return (
    <motion.div
      className="absolute transform -translate-x-1/2 -translate-y-1/2 cursor-pointer"
      style={{ left: x, top: y }}
      onClick={onClick}
      whileHover={{ scale: 1.1, zIndex: 10 }}
      whileTap={{ scale: 0.95 }}
      initial={{ opacity: 0, y: 20 }}
      animate={{
        opacity: 1,
        y: 0,
        zIndex: isSelected ? 20 : 1,
      }}
      transition={{ duration: 0.3 }}
    >
      <div className="relative">
        <motion.div
          className="absolute -inset-1 rounded-full"
          style={{ backgroundColor: getPressureColor(pressureLevel) }}
          animate={
            pressureLevel === 'High' || pressureLevel === 'Critical'
              ? {
                  opacity: [0.3, 0.6, 0.3],
                  scale: [1, 1.3, 1],
                }
              : { opacity: 0.2 }
          }
          transition={{
            duration: 2,
            repeat: Infinity,
          }}
        />

        <div
          className={`relative w-12 h-12 rounded-full flex items-center justify-center text-white font-bold text-sm shadow-lg border-2 ${
            isSelected ? 'border-white scale-110' : 'border-transparent'
          }`}
          style={{ backgroundColor: getPressureColor(pressureLevel) }}
        >
          {waitTime > 0 ? `${Math.round(waitTime)}分钟` : '畅通'}
        </div>

        <AnimatePresence>
          {isSelected && (
            <motion.div
              className="absolute top-full mt-2 left-1/2 transform -translate-x-1/2 bg-gray-800 text-white px-3 py-2 rounded-lg shadow-xl whitespace-nowrap text-sm z-50"
              initial={{ opacity: 0, y: -10, scale: 0.9 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -10, scale: 0.9 }}
              transition={{ duration: 0.2 }}
            >
              <div className="font-semibold">{name}</div>
              <div className="text-gray-400 text-xs mt-1">
                预计等待 {waitTime > 0 ? `${Math.round(waitTime)}分钟` : '无需等待'}
              </div>
              <div className="absolute -top-2 left-1/2 transform -translate-x-1/2 w-0 h-0 border-l-8 border-r-8 border-b-8 border-transparent border-b-gray-800" />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.div>
  );
}

interface WaitTimeChartProps {
  data: { hour: number; averageQueue: number; averageArrivalRate: number }[];
  height?: number;
}

export function WaitTimeChart({ data, height = 200 }: WaitTimeChartProps) {
  const maxQueue = Math.max(...data.map(d => d.averageQueue), 1);
  const maxArrival = Math.max(...data.map(d => d.averageArrivalRate), 1);

  return (
    <div className="relative" style={{ height }}>
      <svg className="w-full h-full" viewBox={`0 0 ${data.length * 50} ${height}`}>
        <defs>
          <linearGradient id="queueGradient" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#ef4444" stopOpacity="0.8" />
            <stop offset="100%" stopColor="#ef4444" stopOpacity="0.1" />
          </linearGradient>
        </defs>

        {data.map((d, i) => (
          <motion.rect
            key={`bar-${i}`}
            x={i * 50 + 10}
            y={height - (d.averageQueue / maxQueue) * (height - 20) - 10}
            width={30}
            height={(d.averageQueue / maxQueue) * (height - 20)}
            fill="url(#queueGradient)"
            rx={4}
            initial={{ height: 0, y: height - 10 }}
            animate={{
              height: (d.averageQueue / maxQueue) * (height - 20),
              y: height - (d.averageQueue / maxQueue) * (height - 20) - 10,
            }}
            transition={{ duration: 0.5, delay: i * 0.05 }}
          />
        ))}

        <motion.path
          d={`M ${data.map((d, i) => {
            const x = i * 50 + 25;
            const y = height - (d.averageArrivalRate / maxArrival) * (height - 20) - 10;
            return `${i === 0 ? 'M' : 'L'} ${x} ${y}`;
          }).join(' ')}`}
          fill="none"
          stroke="#3b82f6"
          strokeWidth={2}
          initial={{ pathLength: 0, opacity: 0 }}
          animate={{ pathLength: 1, opacity: 1 }}
          transition={{ duration: 1, delay: data.length * 0.05 }}
        />

        {data.map((d, i) => (
          <motion.circle
            key={`point-${i}`}
            cx={i * 50 + 25}
            cy={height - (d.averageArrivalRate / maxArrival) * (height - 20) - 10}
            r={4}
            fill="#3b82f6"
            initial={{ scale: 0, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 0.3, delay: data.length * 0.05 + 0.8 + i * 0.05 }}
          />
        ))}
      </svg>

      <div className="absolute bottom-0 left-0 right-0 flex justify-between px-2">
        {data.map((d, i) => (
          <motion.span
            key={`label-${i}`}
            className="text-xs text-gray-500"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: data.length * 0.05 + 0.5 }}
          >
            {d.hour}:00
          </motion.span>
        ))}
      </div>
    </div>
  );
}