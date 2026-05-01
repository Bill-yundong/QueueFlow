import { Attraction, RealTimeData, HistoricalData } from '@/types';

export const sampleAttractions: Attraction[] = [
  {
    id: 'roller-coaster',
    name: '极速过山车',
    x: 150,
    y: 120,
    capacity: 50,
    serviceRate: 0.8,
    baseDuration: 5,
  },
  {
    id: 'ferris-wheel',
    name: '摩天轮',
    x: 400,
    y: 80,
    capacity: 80,
    serviceRate: 0.5,
    baseDuration: 15,
  },
  {
    id: 'water-slide',
    name: '激流勇进',
    x: 600,
    y: 200,
    capacity: 60,
    serviceRate: 0.6,
    baseDuration: 8,
  },
  {
    id: 'haunted-house',
    name: '鬼屋探险',
    x: 250,
    y: 300,
    capacity: 30,
    serviceRate: 0.4,
    baseDuration: 12,
  },
  {
    id: 'carousel',
    name: '旋转木马',
    x: 500,
    y: 350,
    capacity: 40,
    serviceRate: 1.0,
    baseDuration: 5,
  },
  {
    id: 'bungee-jump',
    name: '蹦极跳',
    x: 100,
    y: 400,
    capacity: 5,
    serviceRate: 0.2,
    baseDuration: 3,
  },
  {
    id: 'virtual-reality',
    name: 'VR体验馆',
    x: 350,
    y: 200,
    capacity: 20,
    serviceRate: 0.3,
    baseDuration: 10,
  },
  {
    id: 'theater',
    name: '4D影院',
    x: 650,
    y: 400,
    capacity: 100,
    serviceRate: 0.25,
    baseDuration: 20,
  },
];

export function generateRealTimeData(
  attractions: Attraction[],
  timeOfDay: number = new Date().getHours(),
  weatherCondition: 'sunny' | 'cloudy' | 'rainy' = 'sunny'
): RealTimeData[] {
  const weatherFactor = weatherCondition === 'rainy' ? 0.6 : weatherCondition === 'cloudy' ? 0.9 : 1.2;
  
  const timeFactor = timeOfDay >= 10 && timeOfDay <= 12 
    ? 1.5 
    : timeOfDay >= 13 && timeOfDay <= 17 
    ? 1.2 
    : timeOfDay >= 18 && timeOfDay <= 20 
    ? 0.8 
    : 0.5;

  return attractions.map((attraction, index) => {
    const baseQueue = Math.floor(10 + Math.random() * 40);
    const popularityMultiplier = [1.5, 1.2, 1.3, 0.8, 0.7, 1.6, 1.1, 0.9][index];
    
    return {
      attractionId: attraction.id,
      currentQueue: Math.floor(baseQueue * popularityMultiplier * timeFactor * weatherFactor),
      arrivalRate: 0.2 + Math.random() * 0.8,
      timestamp: Date.now(),
      weatherFactor,
      timeFactor,
    };
  });
}

export function generateHistoricalData(
  attractions: Attraction[],
  days: number = 7
): HistoricalData[] {
  const data: HistoricalData[] = [];
  const weatherConditions = ['sunny', 'cloudy', 'rainy'];
  
  for (let day = 0; day < days; day++) {
    const date = new Date();
    date.setDate(date.getDate() - day);
    const dayOfWeek = date.getDay();
    const weather = weatherConditions[Math.floor(Math.random() * weatherConditions.length)];
    
    for (let hour = 9; hour <= 21; hour++) {
      const timeMultiplier = hour >= 10 && hour <= 12 
        ? 1.5 
        : hour >= 13 && hour <= 17 
        ? 1.2 
        : hour >= 18 && hour <= 20 
        ? 0.8 
        : 0.5;
      
      const weatherMultiplier = weather === 'rainy' ? 0.5 : weather === 'cloudy' ? 0.8 : 1.1;
      const weekdayMultiplier = dayOfWeek === 0 || dayOfWeek === 6 ? 1.3 : 1.0;
      
      attractions.forEach((attraction, index) => {
        const baseQueue = 5 + Math.random() * 50;
        const popularityMultiplier = [1.5, 1.2, 1.3, 0.8, 0.7, 1.6, 1.1, 0.9][index];
        
        const queueLength = Math.floor(
          baseQueue * popularityMultiplier * timeMultiplier * weatherMultiplier * weekdayMultiplier
        );
        
        const timestamp = new Date(date);
        timestamp.setHours(hour, Math.floor(Math.random() * 60), 0, 0);
        
        data.push({
          id: `${attraction.id}-${timestamp.getTime()}`,
          attractionId: attraction.id,
          timestamp: timestamp.getTime(),
          queueLength,
          arrivalRate: 0.1 + Math.random() * 0.9,
          weatherCondition: weather,
          dayOfWeek,
          hourOfDay: hour,
        });
      });
    }
  }
  
  return data;
}

export function getTimeOfDayCategory(hour: number): string {
  if (hour >= 6 && hour < 10) return 'morning';
  if (hour >= 10 && hour < 14) return 'lunch';
  if (hour >= 14 && hour < 18) return 'afternoon';
  if (hour >= 18 && hour < 22) return 'evening';
  return 'night';
}

export const weatherIcons: Record<string, string> = {
  sunny: '☀️',
  cloudy: '☁️',
  rainy: '🌧️',
};

export const attractionCategories: Record<string, string> = {
  'roller-coaster': '刺激',
  'ferris-wheel': '观光',
  'water-slide': '水上',
  'haunted-house': '惊险',
  'carousel': '亲子',
  'bungee-jump': '极限',
  'virtual-reality': '科技',
  'theater': '表演',
};