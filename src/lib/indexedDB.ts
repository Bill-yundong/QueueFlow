import { openDB, DBSchema, IDBPDatabase } from 'idb';
import { HistoricalData, RealTimeData, Attraction } from '@/types';

interface QueueFlowDB extends DBSchema {
  attractions: {
    key: string;
    value: Attraction;
    indexes: { 'by-name': string };
  };
  realTimeData: {
    key: string;
    value: RealTimeData & { id: string };
    indexes: { 'by-attraction': string; 'by-timestamp': number };
  };
  historicalData: {
    key: string;
    value: HistoricalData;
    indexes: {
      'by-attraction': string;
      'by-timestamp': number;
      'by-hour': [number, number];
      'by-day': number;
    };
  };
  syncMetadata: {
    key: string;
    value: {
      lastSync: number;
      version: number;
      pendingSync: string[];
    };
  };
}

const DB_NAME = 'queue-flow-db';
const DB_VERSION = 1;

export class IndexedDBService {
  private db: IDBPDatabase<QueueFlowDB> | null = null;
  private static instance: IndexedDBService;

  private constructor() {}

  static getInstance(): IndexedDBService {
    if (!IndexedDBService.instance) {
      IndexedDBService.instance = new IndexedDBService();
    }
    return IndexedDBService.instance;
  }

  async init(): Promise<void> {
    if (this.db) return;

    this.db = await openDB<QueueFlowDB>(DB_NAME, DB_VERSION, {
      upgrade(db, oldVersion, newVersion, transaction) {
        if (!db.objectStoreNames.contains('attractions')) {
          const attractionsStore = db.createObjectStore('attractions', {
            keyPath: 'id',
          });
          attractionsStore.createIndex('by-name', 'name', { unique: false });
        }

        if (!db.objectStoreNames.contains('realTimeData')) {
          const realTimeStore = db.createObjectStore('realTimeData', {
            keyPath: 'id',
          });
          realTimeStore.createIndex('by-attraction', 'attractionId', {
            unique: false,
          });
          realTimeStore.createIndex('by-timestamp', 'timestamp', {
            unique: false,
          });
        }

        if (!db.objectStoreNames.contains('historicalData')) {
          const historicalStore = db.createObjectStore('historicalData', {
            keyPath: 'id',
          });
          historicalStore.createIndex('by-attraction', 'attractionId', {
            unique: false,
          });
          historicalStore.createIndex('by-timestamp', 'timestamp', {
            unique: false,
          });
          historicalStore.createIndex('by-hour', ['dayOfWeek', 'hourOfDay'], {
            unique: false,
          });
          historicalStore.createIndex('by-day', 'dayOfWeek', {
            unique: false,
          });
        }

        if (!db.objectStoreNames.contains('syncMetadata')) {
          db.createObjectStore('syncMetadata');
        }
      },
    });
  }

  async saveAttractions(attractions: Attraction[]): Promise<void> {
    if (!this.db) await this.init();
    const tx = this.db!.transaction('attractions', 'readwrite');
    
    for (const attraction of attractions) {
      await tx.store.put(attraction);
    }
    
    await tx.done;
  }

  async getAttractions(): Promise<Attraction[]> {
    if (!this.db) await this.init();
    return this.db!.getAll('attractions');
  }

  async getAttractionById(id: string): Promise<Attraction | undefined> {
    if (!this.db) await this.init();
    return this.db!.get('attractions', id);
  }

  async saveRealTimeData(data: RealTimeData[]): Promise<void> {
    if (!this.db) await this.init();
    const tx = this.db!.transaction('realTimeData', 'readwrite');
    
    for (const item of data) {
      const id = `${item.attractionId}-${item.timestamp}`;
      await tx.store.put({ ...item, id });
    }
    
    await tx.done;
  }

  async getRealTimeData(attractionId?: string): Promise<(RealTimeData & { id: string })[]> {
    if (!this.db) await this.init();
    
    if (attractionId) {
      const index = this.db!.transaction('realTimeData').store.index('by-attraction');
      return index.getAll(attractionId);
    }
    
    return this.db!.getAll('realTimeData');
  }

  async getLatestRealTimeData(): Promise<(RealTimeData & { id: string })[]> {
    if (!this.db) await this.init();
    
    const allData = await this.db!.getAll('realTimeData');
    const latestByAttraction = new Map<string, RealTimeData & { id: string }>();
    
    for (const data of allData) {
      const existing = latestByAttraction.get(data.attractionId);
      if (!existing || data.timestamp > existing.timestamp) {
        latestByAttraction.set(data.attractionId, data);
      }
    }
    
    return Array.from(latestByAttraction.values());
  }

  async saveHistoricalData(data: HistoricalData[]): Promise<void> {
    if (!this.db) await this.init();
    const tx = this.db!.transaction('historicalData', 'readwrite');
    
    for (const item of data) {
      await tx.store.put(item);
    }
    
    await tx.done;
  }

  async getHistoricalDataByHour(
    dayOfWeek: number,
    hourOfDay: number
  ): Promise<HistoricalData[]> {
    if (!this.db) await this.init();
    
    const index = this.db!.transaction('historicalData').store.index('by-hour');
    return index.getAll([dayOfWeek, hourOfDay]);
  }

  async getHistoricalDataByAttraction(attractionId: string): Promise<HistoricalData[]> {
    if (!this.db) await this.init();
    
    const index = this.db!.transaction('historicalData').store.index('by-attraction');
    return index.getAll(attractionId);
  }

  async calculateAveragePeaks(attractionId: string): Promise<{
    hour: number;
    averageQueue: number;
    averageArrivalRate: number;
  }[]> {
    const historicalData = await this.getHistoricalDataByAttraction(attractionId);
    
    const groupedByHour = new Map<number, HistoricalData[]>();
    
    for (const data of historicalData) {
      if (!groupedByHour.has(data.hourOfDay)) {
        groupedByHour.set(data.hourOfDay, []);
      }
      groupedByHour.get(data.hourOfDay)!.push(data);
    }
    
    const results: {
      hour: number;
      averageQueue: number;
      averageArrivalRate: number;
    }[] = [];
    
    for (const [hour, dataPoints] of groupedByHour) {
      const avgQueue = dataPoints.reduce((sum, d) => sum + d.queueLength, 0) / dataPoints.length;
      const avgArrival = dataPoints.reduce((sum, d) => sum + d.arrivalRate, 0) / dataPoints.length;
      
      results.push({
        hour,
        averageQueue: avgQueue,
        averageArrivalRate: avgArrival,
      });
    }
    
    return results.sort((a, b) => a.hour - b.hour);
  }

  async getSyncMetadata(): Promise<{
    lastSync: number;
    version: number;
    pendingSync: string[];
  } | undefined> {
    if (!this.db) await this.init();
    return this.db!.get('syncMetadata', 'metadata');
  }

  async updateSyncMetadata(metadata: {
    lastSync?: number;
    version?: number;
    pendingSync?: string[];
  }): Promise<void> {
    if (!this.db) await this.init();
    
    const existing = await this.getSyncMetadata();
    const updated = {
      lastSync: Date.now(),
      version: 1,
      pendingSync: [],
      ...existing,
      ...metadata,
    };
    
    await this.db!.put('syncMetadata', updated, 'metadata');
  }

  async clearOldData(daysToKeep: number = 30): Promise<void> {
    if (!this.db) await this.init();
    
    const cutoffTime = Date.now() - daysToKeep * 24 * 60 * 60 * 1000;
    
    const tx = this.db!.transaction(['historicalData', 'realTimeData'], 'readwrite');
    
    const historicalIndex = tx.objectStore('historicalData').index('by-timestamp');
    let cursor = await historicalIndex.openCursor(null, 'next');
    
    while (cursor) {
      if (cursor.value.timestamp < cutoffTime) {
        await cursor.delete();
      }
      cursor = await cursor.continue();
    }
    
    const realTimeIndex = tx.objectStore('realTimeData').index('by-timestamp');
    cursor = await realTimeIndex.openCursor(null, 'next');
    
    while (cursor) {
      if (cursor.value.timestamp < cutoffTime) {
        await cursor.delete();
      }
      cursor = await cursor.continue();
    }
    
    await tx.done;
  }

  async close(): Promise<void> {
    if (this.db) {
      this.db.close();
      this.db = null;
    }
  }
}

export const dbService = IndexedDBService.getInstance();