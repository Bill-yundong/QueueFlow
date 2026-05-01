'use client';

import { useEffect, useState, useCallback } from 'react';
import { motion } from 'framer-motion';
import {
  Attraction,
  RealTimeData,
  QueuePrediction,
  PathOptimizationResult,
} from '@/types';
import { sampleAttractions, generateRealTimeData, generateHistoricalData } from '@/lib/sampleData';
import { batchPredict, optimizePath, calculateHeatmap, initWasm, getPressureColor } from '@/lib/wasm';
import { dbService } from '@/lib/indexedDB';
import { Heatmap, AttractionMarker, PressureIndicator, WaitTimeChart } from '@/components/Heatmap';
import { PathOptimizer } from '@/components/PathOptimizer';

const MAP_WIDTH = 800;
const MAP_HEIGHT = 500;
const GRID_SIZE = 20;

export default function Home() {
  const [attractions] = useState<Attraction[]>(sampleAttractions);
  const [realTimeData, setRealTimeData] = useState<RealTimeData[]>([]);
  const [predictions, setPredictions] = useState<QueuePrediction[]>([]);
  const [heatmapData, setHeatmapData] = useState<number[][]>([]);
  const [optimizationResult, setOptimizationResult] = useState<PathOptimizationResult | null>(null);
  const [selectedAttraction, setSelectedAttraction] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isOptimizing, setIsOptimizing] = useState(false);
  const [historicalChartData, setHistoricalChartData] = useState<{
    hour: number;
    averageQueue: number;
    averageArrivalRate: number;
  }[]>([]);
  const [selectedWeather, setSelectedWeather] = useState<'sunny' | 'cloudy' | 'rainy'>('sunny');
  const [currentHour, setCurrentHour] = useState(14);
  const [lastUpdateTime, setLastUpdateTime] = useState<Date | null>(null);

  const updatePredictions = useCallback(
    async (rtData: RealTimeData[], atts: Attraction[]) => {
      try {
        const preds = await batchPredict(atts, rtData);
        setPredictions(preds);

        const hmap = await calculateHeatmap(
          atts,
          rtData,
          GRID_SIZE,
          MAP_WIDTH,
          MAP_HEIGHT
        );
        setHeatmapData(hmap);
      } catch (error) {
        console.error('Error updating predictions:', error);
      }
    },
    []
  );

  const handleOptimize = useCallback(
    async (maxAttractions: number, timeBudget: number) => {
      setIsOptimizing(true);
      try {
        const result = await optimizePath(
          attractions,
          realTimeData,
          50,
          MAP_HEIGHT - 50,
          maxAttractions,
          timeBudget
        );
        setOptimizationResult(result);
      } catch (error) {
        console.error('Error optimizing path:', error);
      } finally {
        setIsOptimizing(false);
      }
    },
    [attractions, realTimeData]
  );

  useEffect(() => {
    const init = async () => {
      setIsLoading(true);
      
      try {
        await initWasm();
        await dbService.init();

        const existingAttractions = await dbService.getAttractions();
        if (existingAttractions.length === 0) {
          await dbService.saveAttractions(sampleAttractions);
        }

        const historicalData = generateHistoricalData(sampleAttractions, 7);
        await dbService.saveHistoricalData(historicalData);

        const rtData = generateRealTimeData(sampleAttractions, currentHour, selectedWeather);
        setRealTimeData(rtData);
        await dbService.saveRealTimeData(rtData);
        setLastUpdateTime(new Date());

        await updatePredictions(rtData, sampleAttractions);

        const avgPeaks = await dbService.calculateAveragePeaks(sampleAttractions[0].id);
        setHistoricalChartData(avgPeaks);
      } catch (error) {
        console.error('Error initializing:', error);
      } finally {
        setIsLoading(false);
      }
    };

    init();
  }, [updatePredictions]);

  useEffect(() => {
    const interval = setInterval(() => {
      const rtData = generateRealTimeData(attractions, currentHour, selectedWeather);
      setRealTimeData(rtData);
      setLastUpdateTime(new Date());
      updatePredictions(rtData, attractions);
    }, 5000);

    return () => clearInterval(interval);
  }, [attractions, currentHour, selectedWeather, updatePredictions]);

  const predictionMap = new Map(predictions.map(p => [p.attractionId, p]));

  const overallStats = {
    totalWait: predictions.reduce((sum, p) => sum + p.predictedWaitTime, 0),
    avgWait: predictions.length > 0 
      ? predictions.reduce((sum, p) => sum + p.predictedWaitTime, 0) / predictions.length 
      : 0,
    criticalCount: predictions.filter(p => p.pressureLevel === 'Critical').length,
    highCount: predictions.filter(p => p.pressureLevel === 'High').length,
    mediumCount: predictions.filter(p => p.pressureLevel === 'Medium').length,
    lowCount: predictions.filter(p => p.pressureLevel === 'Low').length,
  };

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-950">
        <div className="text-center">
          <motion.div
            className="w-16 h-16 border-4 border-purple-500 border-t-transparent rounded-full mx-auto mb-4"
            animate={{ rotate: 360 }}
            transition={{ duration: 1, repeat: Infinity, ease: 'linear' }}
          />
          <p className="text-gray-400">初始化 QueueFlow 系统...</p>
          <p className="text-gray-500 text-sm mt-2">正在加载 Wasm 模块和数据</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-950 text-gray-100">
      <header className="bg-gray-900 border-b border-gray-800 sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <motion.div
                className="w-10 h-10 bg-gradient-to-br from-purple-600 to-blue-600 rounded-lg flex items-center justify-center"
                animate={{ rotate: [0, 5, -5, 0] }}
                transition={{ duration: 2, repeat: Infinity }}
              >
                <span className="text-white font-bold text-lg">Q</span>
              </motion.div>
              <div>
                <h1 className="text-xl font-bold gradient-text">QueueFlow</h1>
                <p className="text-xs text-gray-500">智能排队优化系统</p>
              </div>
            </div>

            <div className="flex items-center gap-6">
              <div className="text-right">
                <div className="text-sm text-gray-400">实时数据更新</div>
                <div className="text-xs text-gray-500">
                  {lastUpdateTime?.toLocaleTimeString('zh-CN') || '--'}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <motion.div
                  className="w-2 h-2 rounded-full bg-green-500"
                  animate={{ opacity: [1, 0.5, 1] }}
                  transition={{ duration: 1.5, repeat: Infinity }}
                />
                <span className="text-sm text-green-500">在线</span>
              </div>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 py-6">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
          <motion.div
            className="bg-gray-800 rounded-xl p-4"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 }}
          >
            <div className="text-sm text-gray-400 mb-1">平均等待时间</div>
            <div className="text-2xl font-bold text-purple-400">
              {Math.round(overallStats.avgWait)} 分钟
            </div>
          </motion.div>

          <motion.div
            className="bg-gray-800 rounded-xl p-4"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.2 }}
          >
            <div className="text-sm text-gray-400 mb-1">高压力景点</div>
            <div className="text-2xl font-bold text-red-400">
              {overallStats.criticalCount + overallStats.highCount}
            </div>
          </motion.div>

          <motion.div
            className="bg-gray-800 rounded-xl p-4"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.3 }}
          >
            <div className="text-sm text-gray-400 mb-1">景点总数</div>
            <div className="text-2xl font-bold text-blue-400">{attractions.length}</div>
          </motion.div>

          <motion.div
            className="bg-gray-800 rounded-xl p-4"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.4 }}
          >
            <div className="text-sm text-gray-400 mb-1">畅通景点</div>
            <div className="text-2xl font-bold text-green-400">{overallStats.lowCount}</div>
          </motion.div>
        </div>

        <div className="bg-gray-800 rounded-xl p-4 mb-6">
          <div className="flex flex-wrap items-center gap-6">
            <div>
              <label className="block text-sm text-gray-400 mb-2">天气状况</label>
              <div className="flex gap-2">
                {(['sunny', 'cloudy', 'rainy'] as const).map((weather) => (
                  <button
                    key={weather}
                    onClick={() => setSelectedWeather(weather)}
                    className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                      selectedWeather === weather
                        ? 'bg-purple-600 text-white'
                        : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
                    }`}
                  >
                    {weather === 'sunny' ? '☀️ 晴天' : weather === 'cloudy' ? '☁️ 多云' : '🌧️ 雨天'}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-sm text-gray-400 mb-2">时间段</label>
              <div className="flex gap-2">
                <input
                  type="range"
                  min="9"
                  max="21"
                  value={currentHour}
                  onChange={(e) => setCurrentHour(parseInt(e.target.value))}
                  className="w-32"
                />
                <span className="text-sm text-gray-300 min-w-16">{currentHour}:00</span>
              </div>
            </div>

            <div className="flex items-center gap-4 ml-auto">
              <div className="flex items-center gap-2">
                <div className="w-3 h-3 rounded-full bg-green-500" />
                <span className="text-xs text-gray-400">畅通</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="w-3 h-3 rounded-full bg-yellow-500" />
                <span className="text-xs text-gray-400">适中</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="w-3 h-3 rounded-full bg-red-500" />
                <span className="text-xs text-gray-400">拥挤</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="w-3 h-3 rounded-full bg-red-900" />
                <span className="text-xs text-gray-400">严重</span>
              </div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            <div className="bg-gray-800 rounded-xl p-6">
              <h2 className="text-lg font-semibold mb-4 gradient-text">
                人群压力热力图
              </h2>
              <div className="relative bg-gray-900 rounded-lg overflow-hidden" style={{ height: MAP_HEIGHT }}>
                <div className="absolute inset-0 opacity-10">
                  <div className="w-full h-full" style={{
                    backgroundImage: 'radial-gradient(circle at 50% 50%, rgba(255,255,255,0.1) 0%, transparent 50%)',
                  }} />
                </div>

                {heatmapData.length > 0 && (
                  <Heatmap
                    heatmapData={heatmapData}
                    width={MAP_WIDTH}
                    height={MAP_HEIGHT}
                    cellSize={MAP_WIDTH / GRID_SIZE}
                  />
                )}

                {attractions.map((attraction) => {
                  const prediction = predictionMap.get(attraction.id);
                  if (!prediction) return null;

                  return (
                    <AttractionMarker
                      key={attraction.id}
                      x={attraction.x}
                      y={attraction.y}
                      name={attraction.name}
                      waitTime={prediction.predictedWaitTime}
                      pressureLevel={prediction.pressureLevel}
                      onClick={() => setSelectedAttraction(
                        selectedAttraction === attraction.id ? null : attraction.id
                      )}
                      isSelected={selectedAttraction === attraction.id}
                    />
                  );
                })}

                <div className="absolute bottom-4 left-4 flex items-center gap-2 bg-gray-800 bg-opacity-90 px-3 py-2 rounded-lg">
                  <div className="w-6 h-6 bg-green-600 rounded-full flex items-center justify-center text-white text-xs font-bold">
                    入
                  </div>
                  <span className="text-xs text-gray-300">入口位置</span>
                </div>
              </div>
            </div>

            {historicalChartData.length > 0 && (
              <div className="bg-gray-800 rounded-xl p-6">
                <h2 className="text-lg font-semibold mb-4 gradient-text">
                  历史等待时间趋势
                </h2>
                <div className="flex items-center gap-4 mb-4">
                  {attractions.map((a) => (
                    <button
                      key={a.id}
                      onClick={async () => {
                        const data = await dbService.calculateAveragePeaks(a.id);
                        setHistoricalChartData(data);
                      }}
                      className={`px-3 py-1 rounded text-sm transition-colors ${
                        selectedAttraction === a.id || (attractions[0].id === a.id && !selectedAttraction)
                          ? 'bg-purple-600 text-white'
                          : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
                      }`}
                    >
                      {a.name}
                    </button>
                  ))}
                </div>
                <WaitTimeChart data={historicalChartData} height={200} />
                <div className="flex items-center justify-center gap-6 mt-4 text-sm">
                  <div className="flex items-center gap-2">
                    <div className="w-4 h-4 bg-gradient-to-b from-red-500 to-red-900 rounded opacity-30" />
                    <span className="text-gray-400">平均排队人数</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="w-3 h-3 rounded-full bg-blue-500" />
                    <span className="text-gray-400">到达率</span>
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="space-y-6">
            <div className="bg-gray-800 rounded-xl p-6">
              <h2 className="text-lg font-semibold mb-4 gradient-text">
                景点实时状态
              </h2>
              <div className="space-y-3 max-h-96 overflow-y-auto">
                {attractions.map((attraction, index) => {
                  const prediction = predictionMap.get(attraction.id);
                  const realTime = realTimeData.find(r => r.attractionId === attraction.id);

                  return (
                    <motion.div
                      key={attraction.id}
                      className={`p-3 rounded-lg cursor-pointer transition-colors ${
                        selectedAttraction === attraction.id
                          ? 'bg-gray-700 ring-1 ring-purple-500'
                          : 'bg-gray-900 hover:bg-gray-700'
                      }`}
                      onClick={() => setSelectedAttraction(
                        selectedAttraction === attraction.id ? null : attraction.id
                      )}
                      initial={{ opacity: 0, x: 20 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: index * 0.05 }}
                    >
                      <div className="flex items-center justify-between mb-1">
                        <span className="font-medium text-sm">{attraction.name}</span>
                        {prediction && (
                          <PressureIndicator
                            level={prediction.pressureLevel}
                            size="sm"
                          />
                        )}
                      </div>
                      <div className="flex items-center justify-between text-xs text-gray-400">
                        <span>
                          排队: {realTime?.currentQueue ?? 0}人
                        </span>
                        <span>
                          预计等待: {prediction ? `${Math.round(prediction.predictedWaitTime)}分钟` : '--'}
                        </span>
                      </div>
                      {prediction && (
                        <div className="mt-2">
                          <div className="flex justify-between text-xs text-gray-500 mb-1">
                            <span>压力指数</span>
                            <span>{Math.round(prediction.factors.utilization * 100)}%</span>
                          </div>
                          <div className="h-1.5 bg-gray-700 rounded-full overflow-hidden">
                            <motion.div
                              className="h-full rounded-full"
                              style={{
                                backgroundColor: getPressureColor(prediction.pressureLevel),
                                width: `${Math.min(prediction.factors.utilization * 100, 100)}%`,
                              }}
                              initial={{ width: 0 }}
                              animate={{
                                width: `${Math.min(prediction.factors.utilization * 100, 100)}%`,
                              }}
                              transition={{ duration: 0.5 }}
                            />
                          </div>
                        </div>
                      )}
                    </motion.div>
                  );
                })}
              </div>
            </div>

            <div className="bg-gray-800 rounded-xl p-6">
              <h2 className="text-lg font-semibold mb-4 gradient-text">
                系统信息
              </h2>
              <div className="space-y-3 text-sm">
                <div className="flex justify-between">
                  <span className="text-gray-400">Wasm 引擎</span>
                  <span className="text-green-400">已加载</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-400">IndexedDB</span>
                  <span className="text-green-400">已连接</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-400">数据更新</span>
                  <span className="text-blue-400">每 5 秒</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-400">预测模型</span>
                  <span className="text-purple-400">M/M/c 排队论</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="mt-6">
          <div className="bg-gray-800 rounded-xl p-6">
            <h2 className="text-lg font-semibold mb-4 gradient-text">
              智能路径优化
            </h2>
            <PathOptimizer
              attractions={attractions}
              predictions={predictions}
              optimizationResult={optimizationResult}
              isOptimizing={isOptimizing}
              onOptimize={handleOptimize}
              startPosition={{ x: 50, y: MAP_HEIGHT - 50 }}
            />
          </div>
        </div>
      </main>

      <footer className="bg-gray-900 border-t border-gray-800 mt-8">
        <div className="max-w-7xl mx-auto px-4 py-6 text-center text-sm text-gray-500">
          <p>QueueFlow - 基于人群压力建模的智能排队优化系统</p>
          <p className="mt-1">Next.js + Framer Motion + Rust Wasm + IndexedDB</p>
        </div>
      </footer>
    </div>
  );
}