import {
  Attraction,
  RealTimeData,
  QueuePrediction,
  PathOptimizationResult,
  PressureLevel,
} from '@/types';

type WasmQueueEngine = {
  new(seed?: number): WasmQueueEngine;
  predictWaitTime(
    currentQueue: number,
    arrivalRate: number,
    serviceRate: number,
    numServers: number,
    weatherFactor: number,
    timeFactor: number
  ): QueuePrediction;
  batchPredict(
    attractions: Attraction[],
    realTimeData: RealTimeData[]
  ): QueuePrediction[];
  optimizePath(
    attractions: Attraction[],
    realTimeData: RealTimeData[],
    startX: number,
    startY: number,
    maxAttractions: number,
    timeBudget: number
  ): PathOptimizationResult;
  calculateHeatmap(
    attractions: Attraction[],
    realTimeData: RealTimeData[],
    gridSize: number,
    width: number,
    height: number
  ): number[][];
};

let wasmModule: any = null;
let QueueEngine: WasmQueueEngine | null = null;
let engineInstance: InstanceType<WasmQueueEngine> | null = null;
let initializationPromise: Promise<void> | null = null;

async function tryLoadWasm(): Promise<boolean> {
  try {
    if (typeof window === 'undefined') {
      return false;
    }

    const wasmPath = '/wasm/queue_flow_wasm.js';
    
    try {
      const response = await fetch(wasmPath, { method: 'HEAD' });
      if (!response.ok) {
        return false;
      }
    } catch {
      return false;
    }

    const wasm = await import(
      /* webpackIgnore: true */
      wasmPath
    );
    await wasm.default();
    
    wasmModule = wasm;
    QueueEngine = wasm.QueueEngine as WasmQueueEngine;
    engineInstance = new QueueEngine!();
    
    console.log('Wasm module initialized successfully');
    return true;
  } catch (error) {
    console.warn('Failed to load Wasm module, using fallback implementation:', error);
    return false;
  }
}

export async function initWasm(): Promise<void> {
  if (engineInstance) return;

  if (initializationPromise) {
    await initializationPromise;
    return;
  }

  initializationPromise = (async () => {
    const wasmLoaded = await tryLoadWasm();
    
    if (!wasmLoaded) {
      console.log('Using JavaScript fallback implementation');
      QueueEngine = createFallbackEngine();
      engineInstance = new (QueueEngine as any)();
    }
  })();

  await initializationPromise;
}

function createFallbackEngine(): WasmQueueEngine {
  class FallbackQueueEngine {
    private rng: () => number;

    constructor(seed?: number) {
      let s = seed ?? Date.now();
      this.rng = () => {
        s = Math.sin(s) * 10000;
        return s - Math.floor(s);
      };
    }

    predictWaitTime(
      currentQueue: number,
      arrivalRate: number,
      serviceRate: number,
      numServers: number,
      weatherFactor: number,
      timeFactor: number
    ): QueuePrediction {
      const adjustedArrival = arrivalRate * weatherFactor * timeFactor;
      const adjustedService = serviceRate / weatherFactor;
      
      const rho = adjustedArrival / (adjustedService * numServers);
      
      let waitTime: number;
      let queueLength: number;
      let confidence: number;
      
      if (rho >= 1.0) {
        waitTime = Infinity;
        queueLength = Infinity;
        confidence = 0.3;
      } else {
        const c = numServers;
        const a = adjustedArrival / adjustedService;
        
        const p0 = this.calculateP0(a, c, rho);
        const lq = (p0 * Math.pow(a, c) * rho) / (this.factorial(c) * Math.pow(1 - rho, 2));
        const wq = lq / adjustedArrival;
        
        waitTime = wq * 60;
        queueLength = lq + currentQueue;
        confidence = this.calculateConfidence(rho);
      }
      
      const pressureLevel = this.determinePressureLevel(waitTime, rho);
      
      return {
        attractionId: '',
        predictedWaitTime: waitTime,
        predictedQueueLength: queueLength,
        confidence,
        pressureLevel,
        factors: {
          arrivalRate: adjustedArrival,
          serviceRate: adjustedService,
          utilization: rho,
          weatherImpact: weatherFactor,
          timeImpact: timeFactor,
        },
      };
    }

    batchPredict(
      attractions: Attraction[],
      realTimeData: RealTimeData[]
    ): QueuePrediction[] {
      const predictions: QueuePrediction[] = [];
      
      for (const rt of realTimeData) {
        const attraction = attractions.find(a => a.id === rt.attractionId);
        if (attraction) {
          const numServers = Math.max(1, Math.floor(attraction.capacity / 10));
          const pred = this.predictWaitTime(
            rt.currentQueue,
            rt.arrivalRate,
            attraction.serviceRate,
            numServers,
            rt.weatherFactor,
            rt.timeFactor
          );
          predictions.push({ ...pred, attractionId: attraction.id });
        }
      }
      
      return predictions;
    }

    optimizePath(
      attractions: Attraction[],
      realTimeData: RealTimeData[],
      startX: number,
      startY: number,
      maxAttractions: number,
      timeBudget: number
    ): PathOptimizationResult {
      const predictions = this.batchPredict(attractions, realTimeData);
      const predMap = new Map(predictions.map(p => [p.attractionId, p]));
      
      const validAttractions = attractions.filter(a => predMap.has(a.id));
      
      if (validAttractions.length === 0) {
        return {
          path: [],
          totalEstimatedTime: 0,
          totalWaitTime: 0,
          score: 0,
        };
      }
      
      const populationSize = 50;
      const generations = 30;
      
      let population: string[][] = [];
      for (let i = 0; i < populationSize; i++) {
        const shuffled = [...validAttractions].sort(() => this.rng() - 0.5);
        const takeCount = Math.min(maxAttractions, shuffled.length);
        population.push(shuffled.slice(0, takeCount).map(a => a.id));
      }
      
      for (let gen = 0; gen < generations; gen++) {
        const fitnesses = population.map(ind => 
          this.calculateFitness(ind, attractions, predMap, startX, startY, timeBudget)
        );
        
        const totalFitness = fitnesses.reduce((a, b) => a + b, 0);
        
        const newPopulation: string[][] = [];
        
        while (newPopulation.length < populationSize) {
          const parent1 = this.select(population, fitnesses, totalFitness);
          const parent2 = this.select(population, fitnesses, totalFitness);
          
          const [child1, child2] = this.crossover(parent1, parent2);
          
          this.mutate(child1);
          this.mutate(child2);
          
          newPopulation.push(child1);
          if (newPopulation.length < populationSize) {
            newPopulation.push(child2);
          }
        }
        
        population = newPopulation;
      }
      
      let bestPath: string[] = [];
      let bestFitness = -Infinity;
      
      for (const individual of population) {
        const fitness = this.calculateFitness(individual, attractions, predMap, startX, startY, timeBudget);
        if (fitness > bestFitness) {
          bestFitness = fitness;
          bestPath = individual;
        }
      }
      
      const metrics = this.calculateMetrics(bestPath, attractions, predMap, startX, startY);
      
      return {
        path: bestPath,
        totalEstimatedTime: metrics.totalTime,
        totalWaitTime: metrics.totalWait,
        score: bestFitness,
      };
    }

    calculateHeatmap(
      attractions: Attraction[],
      realTimeData: RealTimeData[],
      gridSize: number,
      width: number,
      height: number
    ): number[][] {
      const predictions = this.batchPredict(attractions, realTimeData);
      const predMap = new Map(predictions.map(p => [p.attractionId, p]));
      
      const heatmap: number[][] = [];
      
      for (let y = 0; y < gridSize; y++) {
        const row: number[] = [];
        for (let x = 0; x < gridSize; x++) {
          const px = (x / gridSize) * width;
          const py = (y / gridSize) * height;
          
          let intensity = 0;
          
          for (const attraction of attractions) {
            const pred = predMap.get(attraction.id);
            if (pred) {
              const distance = Math.sqrt(
                Math.pow(px - attraction.x, 2) + Math.pow(py - attraction.y, 2)
              );
              const pressureScore = this.pressureToScore(pred.pressureLevel);
              const decay = Math.exp(-distance / 50);
              intensity += pressureScore * decay;
            }
          }
          
          row.push(Math.min(intensity, 1));
        }
        heatmap.push(row);
      }
      
      return heatmap;
    }

    private calculateP0(a: number, c: number, rho: number): number {
      let sum = 0;
      for (let n = 0; n < c; n++) {
        sum += Math.pow(a, n) / this.factorial(n);
      }
      sum += (Math.pow(a, c) / this.factorial(c)) / (1 - rho);
      return 1 / sum;
    }

    private factorial(n: number): number {
      if (n <= 1) return 1;
      let result = 1;
      for (let i = 2; i <= n; i++) {
        result *= i;
      }
      return result;
    }

    private calculateConfidence(rho: number): number {
      if (rho > 0.95) return 0.5;
      if (rho > 0.8) return 0.7;
      if (rho > 0.6) return 0.85;
      return 0.95;
    }

    private determinePressureLevel(waitTime: number, utilization: number): PressureLevel {
      if (waitTime > 60 || utilization > 0.95) return 'Critical';
      if (waitTime > 30 || utilization > 0.85) return 'High';
      if (waitTime > 15 || utilization > 0.7) return 'Medium';
      return 'Low';
    }

    private pressureToScore(level: PressureLevel): number {
      switch (level) {
        case 'Low': return 0.2;
        case 'Medium': return 0.5;
        case 'High': return 0.8;
        case 'Critical': return 1.0;
      }
    }

    private calculateFitness(
      path: string[],
      attractions: Attraction[],
      predictions: Map<string, QueuePrediction>,
      startX: number,
      startY: number,
      timeBudget: number
    ): number {
      const metrics = this.calculateMetrics(path, attractions, predictions, startX, startY);
      
      if (metrics.totalTime > timeBudget) return 0;
      
      const timeScore = 1 - Math.min(metrics.totalWait / metrics.totalTime, 1);
      const countScore = path.length / attractions.length;
      
      return timeScore * 0.6 + countScore * 0.4;
    }

    private calculateMetrics(
      path: string[],
      attractions: Attraction[],
      predictions: Map<string, QueuePrediction>,
      startX: number,
      startY: number
    ): { totalTime: number; totalWait: number } {
      let totalTime = 0;
      let totalWait = 0;
      let prevX = startX;
      let prevY = startY;
      
      const attractionMap = new Map(attractions.map(a => [a.id, a]));
      
      for (const id of path) {
        const attraction = attractionMap.get(id);
        if (!attraction) continue;
        
        const distance = Math.sqrt(
          Math.pow(prevX - attraction.x, 2) + Math.pow(prevY - attraction.y, 2)
        );
        const walkTime = distance / 80;
        
        const waitTime = predictions.get(id)?.predictedWaitTime ?? 0;
        
        totalTime += walkTime + waitTime + attraction.baseDuration;
        totalWait += waitTime;
        
        prevX = attraction.x;
        prevY = attraction.y;
      }
      
      return { totalTime, totalWait };
    }

    private select(
      population: string[][],
      fitnesses: number[],
      totalFitness: number
    ): string[] {
      if (totalFitness <= 0) {
        return population[Math.floor(this.rng() * population.length)];
      }
      
      let r = this.rng() * totalFitness;
      for (let i = 0; i < population.length; i++) {
        r -= fitnesses[i];
        if (r <= 0) {
          return population[i];
        }
      }
      
      return population[population.length - 1];
    }

    private crossover(parent1: string[], parent2: string[]): [string[], string[]] {
      if (parent1.length < 2 || parent2.length < 2) {
        return [[...parent1], [...parent2]];
      }
      
      const minLen = Math.min(parent1.length, parent2.length);
      const point = Math.floor(this.rng() * (minLen - 1)) + 1;
      
      const child1 = [
        ...parent1.slice(0, point),
        ...parent2.filter(x => !parent1.slice(0, point).includes(x)),
      ];
      
      const child2 = [
        ...parent2.slice(0, point),
        ...parent1.filter(x => !parent2.slice(0, point).includes(x)),
      ];
      
      return [child1, child2];
    }

    private mutate(individual: string[]): void {
      if (individual.length < 2) return;
      
      if (this.rng() < 0.1) {
        const i = Math.floor(this.rng() * individual.length);
        const j = Math.floor(this.rng() * individual.length);
        if (i !== j) {
          [individual[i], individual[j]] = [individual[j], individual[i]];
        }
      }
    }
  }

  return FallbackQueueEngine as unknown as WasmQueueEngine;
}

export async function predictWaitTime(
  currentQueue: number,
  arrivalRate: number,
  serviceRate: number,
  numServers: number,
  weatherFactor: number = 1,
  timeFactor: number = 1
): Promise<QueuePrediction> {
  await initWasm();
  return engineInstance!.predictWaitTime(
    currentQueue,
    arrivalRate,
    serviceRate,
    numServers,
    weatherFactor,
    timeFactor
  );
}

export async function batchPredict(
  attractions: Attraction[],
  realTimeData: RealTimeData[]
): Promise<QueuePrediction[]> {
  await initWasm();
  return engineInstance!.batchPredict(attractions, realTimeData);
}

export async function optimizePath(
  attractions: Attraction[],
  realTimeData: RealTimeData[],
  startX: number,
  startY: number,
  maxAttractions: number,
  timeBudget: number
): Promise<PathOptimizationResult> {
  await initWasm();
  return engineInstance!.optimizePath(
    attractions,
    realTimeData,
    startX,
    startY,
    maxAttractions,
    timeBudget
  );
}

export async function calculateHeatmap(
  attractions: Attraction[],
  realTimeData: RealTimeData[],
  gridSize: number,
  width: number,
  height: number
): Promise<number[][]> {
  await initWasm();
  return engineInstance!.calculateHeatmap(
    attractions,
    realTimeData,
    gridSize,
    width,
    height
  );
}

export function getPressureColor(level: PressureLevel): string {
  switch (level) {
    case 'Low':
      return '#10b981';
    case 'Medium':
      return '#f59e0b';
    case 'High':
      return '#ef4444';
    case 'Critical':
      return '#7c2d12';
  }
}

export function getPressureGradient(intensity: number): string {
  if (intensity < 0.25) {
    return `rgba(16, 185, 129, ${intensity * 2})`;
  } else if (intensity < 0.5) {
    return `rgba(245, 158, 11, ${intensity * 1.5})`;
  } else if (intensity < 0.75) {
    return `rgba(239, 68, 68, ${intensity})`;
  } else {
    return `rgba(124, 45, 18, ${intensity})`;
  }
}