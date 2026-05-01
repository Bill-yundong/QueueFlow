'use client';

import { motion, AnimatePresence } from 'framer-motion';
import { PathOptimizationResult, Attraction, QueuePrediction } from '@/types';
import { getPressureColor } from '@/lib/wasm';

interface PathOptimizerProps {
  attractions: Attraction[];
  predictions: QueuePrediction[];
  optimizationResult: PathOptimizationResult | null;
  isOptimizing: boolean;
  onOptimize: (maxAttractions: number, timeBudget: number) => void;
  startPosition: { x: number; y: number };
}

export function PathOptimizer({
  attractions,
  predictions,
  optimizationResult,
  isOptimizing,
  onOptimize,
  startPosition,
}: PathOptimizerProps) {
  const predictionMap = new Map(predictions.map(p => [p.attractionId, p]));
  const attractionMap = new Map(attractions.map(a => [a.id, a]));

  const formatTime = (minutes: number): string => {
    if (minutes < 60) return `${Math.round(minutes)}分钟`;
    const hours = Math.floor(minutes / 60);
    const mins = Math.round(minutes % 60);
    return mins > 0 ? `${hours}小时${mins}分钟` : `${hours}小时`;
  };

  return (
    <div className="space-y-6">
      <div className="bg-gray-800 rounded-xl p-6">
        <h3 className="text-lg font-semibold mb-4 gradient-text">路径优化参数</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm text-gray-400 mb-2">最大景点数</label>
            <input
              type="range"
              min="1"
              max={attractions.length}
              defaultValue={Math.min(5, attractions.length)}
              className="w-full"
              id="max-attractions"
            />
            <div className="text-center text-sm text-gray-300 mt-1">
              <span id="max-attractions-value">{Math.min(5, attractions.length)}</span> 个
            </div>
          </div>
          <div>
            <label className="block text-sm text-gray-400 mb-2">时间预算（分钟）</label>
            <input
              type="range"
              min="60"
              max="480"
              step="30"
              defaultValue="240"
              className="w-full"
              id="time-budget"
            />
            <div className="text-center text-sm text-gray-300 mt-1">
              <span id="time-budget-value">240</span> 分钟
            </div>
          </div>
        </div>
        <motion.button
          className="mt-4 w-full bg-gradient-to-r from-purple-600 to-blue-600 text-white py-3 px-6 rounded-lg font-semibold"
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.98 }}
          onClick={() => {
            const maxAttractions = parseInt(
              (document.getElementById('max-attractions') as HTMLInputElement).value
            );
            const timeBudget = parseInt(
              (document.getElementById('time-budget') as HTMLInputElement).value
            );
            onOptimize(maxAttractions, timeBudget);
          }}
          disabled={isOptimizing}
        >
          {isOptimizing ? (
            <motion.div
              className="flex items-center justify-center gap-2"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
            >
              <motion.div
                className="w-5 h-5 border-2 border-white border-t-transparent rounded-full"
                animate={{ rotate: 360 }}
                transition={{ duration: 1, repeat: Infinity, ease: 'linear' }}
              />
              优化中...
            </motion.div>
          ) : (
            '智能优化路径'
          )}
        </motion.button>
      </div>

      <AnimatePresence mode="wait">
        {optimizationResult && optimizationResult.path.length > 0 && (
          <motion.div
            className="bg-gray-800 rounded-xl p-6"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            transition={{ duration: 0.3 }}
          >
            <div className="flex justify-between items-center mb-6">
              <h3 className="text-lg font-semibold gradient-text">推荐游玩路径</h3>
              <div className="flex gap-4 text-sm">
                <div className="text-center">
                  <div className="text-2xl font-bold text-purple-400">
                    {formatTime(optimizationResult.totalEstimatedTime)}
                  </div>
                  <div className="text-gray-500">总预计时间</div>
                </div>
                <div className="text-center">
                  <div className="text-2xl font-bold text-yellow-400">
                    {formatTime(optimizationResult.totalWaitTime)}
                  </div>
                  <div className="text-gray-500">排队等待时间</div>
                </div>
                <div className="text-center">
                  <div className="text-2xl font-bold text-green-400">
                    {Math.round(optimizationResult.score * 100)}%
                  </div>
                  <div className="text-gray-500">优化评分</div>
                </div>
              </div>
            </div>

            <div className="relative">
              <div className="flex items-center gap-4 overflow-x-auto pb-2">
                <motion.div
                  className="flex-shrink-0 flex flex-col items-center"
                  initial={{ opacity: 0, x: -20 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.1 }}
                >
                  <div className="w-12 h-12 rounded-full bg-green-600 flex items-center justify-center text-white font-bold">
                    起
                  </div>
                  <span className="text-xs text-gray-400 mt-1">入口</span>
                </motion.div>

                {optimizationResult.path.map((id, index) => {
                  const attraction = attractionMap.get(id);
                  const prediction = predictionMap.get(id);
                  if (!attraction) return null;

                  return (
                    <motion.div
                      key={id}
                      className="flex items-center gap-4"
                      initial={{ opacity: 0, x: -20 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: (index + 2) * 0.1 }}
                    >
                      <motion.svg
                        width="40"
                        height="2"
                        initial={{ pathLength: 0, opacity: 0 }}
                        animate={{ pathLength: 1, opacity: 1 }}
                        transition={{ duration: 0.5, delay: (index + 2) * 0.1 }}
                      >
                        <line
                          x1="0"
                          y1="1"
                          x2="40"
                          y2="1"
                          stroke={prediction ? getPressureColor(prediction.pressureLevel) : '#666'}
                          strokeWidth="2"
                          strokeDasharray="5,3"
                        />
                      </motion.svg>

                      <motion.div
                        className="flex-shrink-0 flex flex-col items-center"
                        whileHover={{ scale: 1.05 }}
                      >
                        <div
                          className="w-14 h-14 rounded-full flex items-center justify-center text-white font-bold shadow-lg"
                          style={{
                            backgroundColor: prediction
                              ? getPressureColor(prediction.pressureLevel)
                              : '#666',
                          }}
                        >
                          {index + 1}
                        </div>
                        <span className="text-xs text-gray-300 mt-1 max-w-16 text-center truncate">
                          {attraction.name}
                        </span>
                        {prediction && (
                          <span
                            className="text-xs mt-0.5"
                            style={{ color: getPressureColor(prediction.pressureLevel) }}
                          >
                            {prediction.predictedWaitTime > 0
                              ? `${Math.round(prediction.predictedWaitTime)}分钟`
                              : '畅通'}
                          </span>
                        )}
                      </motion.div>
                    </motion.div>
                  );
                })}
              </div>
            </div>

            <div className="mt-6 pt-6 border-t border-gray-700">
              <h4 className="text-sm font-medium text-gray-400 mb-3">详细行程</h4>
              <div className="space-y-2">
                {optimizationResult.path.map((id, index) => {
                  const attraction = attractionMap.get(id);
                  const prediction = predictionMap.get(id);
                  if (!attraction) return null;

                  return (
                    <motion.div
                      key={id}
                      className="flex items-center gap-4 p-3 bg-gray-900 rounded-lg"
                      initial={{ opacity: 0, x: -20 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: (optimizationResult.path.length + index) * 0.05 }}
                    >
                      <div
                        className="w-8 h-8 rounded-full flex items-center justify-center text-white text-sm font-bold"
                        style={{
                          backgroundColor: prediction
                            ? getPressureColor(prediction.pressureLevel)
                            : '#666',
                        }}
                      >
                        {index + 1}
                      </div>
                      <div className="flex-1">
                        <div className="font-medium">{attraction.name}</div>
                        <div className="text-xs text-gray-500">
                          游玩时间: {attraction.baseDuration}分钟
                        </div>
                      </div>
                      {prediction && (
                        <div className="text-right">
                          <div
                            className="font-medium"
                            style={{ color: getPressureColor(prediction.pressureLevel) }}
                          >
                            {prediction.predictedWaitTime > 0
                              ? `等待 ${Math.round(prediction.predictedWaitTime)} 分钟`
                              : '无需等待'}
                          </div>
                          <div className="text-xs text-gray-500">
                            置信度: {Math.round(prediction.confidence * 100)}%
                          </div>
                        </div>
                      )}
                    </motion.div>
                  );
                })}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}