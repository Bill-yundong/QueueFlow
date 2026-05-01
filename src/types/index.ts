export interface Attraction {
  id: string;
  name: string;
  x: number;
  y: number;
  capacity: number;
  serviceRate: number;
  baseDuration: number;
}

export interface RealTimeData {
  attractionId: string;
  currentQueue: number;
  arrivalRate: number;
  timestamp: number;
  weatherFactor: number;
  timeFactor: number;
}

export type PressureLevel = 'Low' | 'Medium' | 'High' | 'Critical';

export interface PredictionFactors {
  arrivalRate: number;
  serviceRate: number;
  utilization: number;
  weatherImpact: number;
  timeImpact: number;
}

export interface QueuePrediction {
  attractionId: string;
  predictedWaitTime: number;
  predictedQueueLength: number;
  confidence: number;
  pressureLevel: PressureLevel;
  factors: PredictionFactors;
}

export interface PathOptimizationResult {
  path: string[];
  totalEstimatedTime: number;
  totalWaitTime: number;
  score: number;
}

export interface HistoricalData {
  id: string;
  attractionId: string;
  timestamp: number;
  queueLength: number;
  arrivalRate: number;
  weatherCondition: string;
  dayOfWeek: number;
  hourOfDay: number;
}

export interface HeatmapCell {
  x: number;
  y: number;
  intensity: number;
}