use wasm_bindgen::prelude::*;
use serde::{Deserialize, Serialize};
use rand::prelude::*;
use rand_chacha::ChaCha20Rng;
use std::f64::consts::E;

#[derive(Clone, Serialize, Deserialize)]
pub struct Attraction {
    pub id: String,
    pub name: String,
    pub x: f64,
    pub y: f64,
    pub capacity: usize,
    pub service_rate: f64,
    pub base_duration: f64,
}

#[derive(Clone, Serialize, Deserialize)]
pub struct RealTimeData {
    pub attraction_id: String,
    pub current_queue: usize,
    pub arrival_rate: f64,
    pub timestamp: f64,
    pub weather_factor: f64,
    pub time_factor: f64,
}

#[derive(Clone, Serialize, Deserialize)]
pub struct QueuePrediction {
    pub attraction_id: String,
    pub predicted_wait_time: f64,
    pub predicted_queue_length: f64,
    pub confidence: f64,
    pub pressure_level: PressureLevel,
    pub factors: PredictionFactors,
}

#[derive(Clone, Serialize, Deserialize)]
pub struct PredictionFactors {
    pub arrival_rate: f64,
    pub service_rate: f64,
    pub utilization: f64,
    pub weather_impact: f64,
    pub time_impact: f64,
}

#[derive(Clone, Copy, Serialize, Deserialize, PartialEq)]
pub enum PressureLevel {
    Low,
    Medium,
    High,
    Critical,
}

#[derive(Clone, Serialize, Deserialize)]
pub struct PathOptimizationResult {
    pub path: Vec<String>,
    pub total_estimated_time: f64,
    pub total_wait_time: f64,
    pub score: f64,
}

#[wasm_bindgen]
pub struct QueueEngine {
    rng: ChaCha20Rng,
}

#[wasm_bindgen]
impl QueueEngine {
    #[wasm_bindgen(constructor)]
    pub fn new(seed: Option<u64>) -> QueueEngine {
        let rng = match seed {
            Some(s) => ChaCha20Rng::seed_from_u64(s),
            None => ChaCha20Rng::from_entropy(),
        };
        QueueEngine { rng }
    }

    pub fn predict_wait_time(
        &self,
        current_queue: usize,
        arrival_rate: f64,
        service_rate: f64,
        num_servers: usize,
        weather_factor: f64,
        time_factor: f64,
    ) -> JsValue {
        let adjusted_arrival = arrival_rate * weather_factor * time_factor;
        let adjusted_service = service_rate / weather_factor;
        
        let (wait_time, queue_length, utilization) = 
            self.mmc_model(adjusted_arrival, adjusted_service, num_servers, current_queue);
        
        let confidence = self.calculate_confidence(adjusted_arrival, adjusted_service, num_servers);
        let pressure_level = self.determine_pressure_level(wait_time, utilization);
        
        let prediction = QueuePrediction {
            attraction_id: String::new(),
            predicted_wait_time: wait_time,
            predicted_queue_length: queue_length + current_queue as f64,
            confidence,
            pressure_level,
            factors: PredictionFactors {
                arrival_rate: adjusted_arrival,
                service_rate: adjusted_service,
                utilization,
                weather_impact: weather_factor,
                time_impact: time_factor,
            },
        };
        
        serde_wasm_bindgen::to_value(&prediction).unwrap()
    }

    pub fn batch_predict(
        &self,
        attractions_js: JsValue,
        real_time_data_js: JsValue,
    ) -> JsValue {
        let attractions: Vec<Attraction> = serde_wasm_bindgen::from_value(attractions_js).unwrap();
        let real_time_data: Vec<RealTimeData> = serde_wasm_bindgen::from_value(real_time_data_js).unwrap();
        
        let mut predictions: Vec<QueuePrediction> = Vec::new();
        
        for rt in &real_time_data {
            if let Some(attraction) = attractions.iter().find(|a| a.id == rt.attraction_id) {
                let prediction = self.predict_for_attraction(attraction, rt);
                predictions.push(prediction);
            }
        }
        
        serde_wasm_bindgen::to_value(&predictions).unwrap()
    }

    pub fn optimize_path(
        &self,
        attractions_js: JsValue,
        real_time_data_js: JsValue,
        start_x: f64,
        start_y: f64,
        max_attractions: usize,
        time_budget: f64,
    ) -> JsValue {
        let attractions: Vec<Attraction> = serde_wasm_bindgen::from_value(attractions_js).unwrap();
        let real_time_data: Vec<RealTimeData> = serde_wasm_bindgen::from_value(real_time_data_js).unwrap();
        
        let predictions: std::collections::HashMap<String, QueuePrediction> = real_time_data
            .iter()
            .filter_map(|rt| {
                attractions.iter()
                    .find(|a| a.id == rt.attraction_id)
                    .map(|a| (a.id.clone(), self.predict_for_attraction(a, rt)))
            })
            .collect();
        
        let result = self.genetic_optimize(
            &attractions,
            &predictions,
            start_x,
            start_y,
            max_attractions,
            time_budget,
        );
        
        serde_wasm_bindgen::to_value(&result).unwrap()
    }

    pub fn calculate_heatmap(
        &self,
        attractions_js: JsValue,
        real_time_data_js: JsValue,
        grid_size: usize,
        width: f64,
        height: f64,
    ) -> JsValue {
        let attractions: Vec<Attraction> = serde_wasm_bindgen::from_value(attractions_js).unwrap();
        let real_time_data: Vec<RealTimeData> = serde_wasm_bindgen::from_value(real_time_data_js).unwrap();
        
        let predictions: std::collections::HashMap<String, QueuePrediction> = real_time_data
            .iter()
            .filter_map(|rt| {
                attractions.iter()
                    .find(|a| a.id == rt.attraction_id)
                    .map(|a| (a.id.clone(), self.predict_for_attraction(a, rt)))
            })
            .collect();
        
        let mut heatmap: Vec<Vec<f64>> = Vec::with_capacity(grid_size);
        
        for y in 0..grid_size {
            let mut row: Vec<f64> = Vec::with_capacity(grid_size);
            for x in 0..grid_size {
                let px = (x as f64 / grid_size as f64) * width;
                let py = (y as f64 / grid_size as f64) * height;
                
                let mut intensity = 0.0;
                
                for attraction in &attractions {
                    if let Some(pred) = predictions.get(&attraction.id) {
                        let distance = ((px - attraction.x).powi(2) + (py - attraction.y).powi(2)).sqrt();
                        let pressure_score = self.pressure_to_score(pred.pressure_level);
                        let decay = E.powf(-distance / 50.0);
                        intensity += pressure_score * decay;
                    }
                }
                
                row.push(intensity.min(1.0));
            }
            heatmap.push(row);
        }
        
        serde_wasm_bindgen::to_value(&heatmap).unwrap()
    }
}

impl QueueEngine {
    fn mmc_model(
        &self,
        arrival_rate: f64,
        service_rate: f64,
        num_servers: usize,
        current_queue: usize,
    ) -> (f64, f64, f64) {
        let rho = arrival_rate / (service_rate * num_servers as f64);
        
        if rho >= 1.0 {
            return (f64::INFINITY, f64::INFINITY, 1.0);
        }
        
        let c = num_servers as f64;
        let a = arrival_rate / service_rate;
        
        let mut sum_0_n = 1.0;
        for n in 1..num_servers {
            sum_0_n += a.powi(n as i32) / factorial(n);
        }
        
        let p_0 = 1.0 / (
            sum_0_n + 
            (a.powi(num_servers as i32) / factorial(num_servers)) / (1.0 - rho)
        );
        
        let l_q = (p_0 * a.powi(num_servers as i32) * rho) / 
                  (factorial(num_servers) * (1.0 - rho).powi(2));
        
        let w_q = l_q / arrival_rate;
        
        (w_q * 60.0, l_q + current_queue as f64, rho)
    }

    fn calculate_confidence(&self, arrival_rate: f64, service_rate: f64, num_servers: usize) -> f64 {
        let rho = arrival_rate / (service_rate * num_servers as f64);
        
        if rho > 0.95 {
            0.5
        } else if rho > 0.8 {
            0.7
        } else if rho > 0.6 {
            0.85
        } else {
            0.95
        }
    }

    fn determine_pressure_level(&self, wait_time: f64, utilization: f64) -> PressureLevel {
        if wait_time > 60.0 || utilization > 0.95 {
            PressureLevel::Critical
        } else if wait_time > 30.0 || utilization > 0.85 {
            PressureLevel::High
        } else if wait_time > 15.0 || utilization > 0.7 {
            PressureLevel::Medium
        } else {
            PressureLevel::Low
        }
    }

    fn pressure_to_score(&self, level: PressureLevel) -> f64 {
        match level {
            PressureLevel::Low => 0.2,
            PressureLevel::Medium => 0.5,
            PressureLevel::High => 0.8,
            PressureLevel::Critical => 1.0,
        }
    }

    fn predict_for_attraction(&self, attraction: &Attraction, rt: &RealTimeData) -> QueuePrediction {
        let num_servers = attraction.capacity / 10;
        let num_servers = if num_servers < 1 { 1 } else { num_servers };
        
        let (wait_time, queue_length, utilization) = self.mmc_model(
            rt.arrival_rate,
            attraction.service_rate,
            num_servers,
            rt.current_queue,
        );
        
        let confidence = self.calculate_confidence(rt.arrival_rate, attraction.service_rate, num_servers);
        let pressure_level = self.determine_pressure_level(wait_time, utilization);
        
        QueuePrediction {
            attraction_id: attraction.id.clone(),
            predicted_wait_time: wait_time,
            predicted_queue_length: queue_length,
            confidence,
            pressure_level,
            factors: PredictionFactors {
                arrival_rate: rt.arrival_rate,
                service_rate: attraction.service_rate,
                utilization,
                weather_impact: rt.weather_factor,
                time_impact: rt.time_factor,
            },
        }
    }

    fn genetic_optimize(
        &self,
        attractions: &[Attraction],
        predictions: &std::collections::HashMap<String, QueuePrediction>,
        start_x: f64,
        start_y: f64,
        max_attractions: usize,
        time_budget: f64,
    ) -> PathOptimizationResult {
        const POPULATION_SIZE: usize = 100;
        const GENERATIONS: usize = 50;
        const MUTATION_RATE: f64 = 0.1;
        
        let mut rng = self.rng.clone();
        
        let valid_attractions: Vec<&Attraction> = attractions
            .iter()
            .filter(|a| predictions.contains_key(&a.id))
            .collect();
        
        if valid_attractions.is_empty() {
            return PathOptimizationResult {
                path: Vec::new(),
                total_estimated_time: 0.0,
                total_wait_time: 0.0,
                score: 0.0,
            };
        }
        
        let mut population: Vec<Vec<usize>> = Vec::with_capacity(POPULATION_SIZE);
        for _ in 0..POPULATION_SIZE {
            let mut individual: Vec<usize> = (0..valid_attractions.len()).collect();
            individual.shuffle(&mut rng);
            let take_count = max_attractions.min(individual.len());
            population.push(individual.into_iter().take(take_count).collect());
        }
        
        for _ in 0..GENERATIONS {
            let fitnesses: Vec<f64> = population
                .iter()
                .map(|ind| self.fitness(ind, &valid_attractions, predictions, start_x, start_y, time_budget))
                .collect();
            
            let total_fitness: f64 = fitnesses.iter().sum();
            
            let mut new_population: Vec<Vec<usize>> = Vec::with_capacity(POPULATION_SIZE);
            
            while new_population.len() < POPULATION_SIZE {
                let parent1 = self.select(&population, &fitnesses, total_fitness, &mut rng);
                let parent2 = self.select(&population, &fitnesses, total_fitness, &mut rng);
                
                let (child1, child2) = self.crossover(parent1, parent2, &mut rng);
                
                self.mutate(&mut child1.clone(), MUTATION_RATE, &mut rng);
                self.mutate(&mut child2.clone(), MUTATION_RATE, &mut rng);
                
                new_population.push(child1);
                if new_population.len() < POPULATION_SIZE {
                    new_population.push(child2);
                }
            }
            
            population = new_population;
        }
        
        let best_individual = population
            .iter()
            .max_by(|a, b| {
                let fa = self.fitness(a, &valid_attractions, predictions, start_x, start_y, time_budget);
                let fb = self.fitness(b, &valid_attractions, predictions, start_x, start_y, time_budget);
                fa.partial_cmp(&fb).unwrap()
            })
            .unwrap();
        
        let path: Vec<String> = best_individual
            .iter()
            .map(|&idx| valid_attractions[idx].id.clone())
            .collect();
        
        let (total_time, wait_time, score) = self.calculate_path_metrics(
            best_individual,
            &valid_attractions,
            predictions,
            start_x,
            start_y,
        );
        
        PathOptimizationResult {
            path,
            total_estimated_time: total_time,
            total_wait_time: wait_time,
            score,
        }
    }

    fn fitness(
        &self,
        individual: &[usize],
        attractions: &[&Attraction],
        predictions: &std::collections::HashMap<String, QueuePrediction>,
        start_x: f64,
        start_y: f64,
        time_budget: f64,
    ) -> f64 {
        let (total_time, wait_time, score) = self.calculate_path_metrics(
            individual,
            attractions,
            predictions,
            start_x,
            start_y,
        );
        
        if total_time > time_budget {
            return 0.0;
        }
        
        let time_score = 1.0 - (wait_time / total_time).min(1.0);
        let count_score = individual.len() as f64 / attractions.len() as f64;
        
        time_score * 0.6 + count_score * 0.4
    }

    fn calculate_path_metrics(
        &self,
        path: &[usize],
        attractions: &[&Attraction],
        predictions: &std::collections::HashMap<String, QueuePrediction>,
        start_x: f64,
        start_y: f64,
    ) -> (f64, f64, f64) {
        let mut total_time = 0.0;
        let mut total_wait = 0.0;
        let mut prev_x = start_x;
        let mut prev_y = start_y;
        
        for &idx in path {
            let attraction = attractions[idx];
            
            let distance = ((prev_x - attraction.x).powi(2) + (prev_y - attraction.y).powi(2)).sqrt();
            let walk_time = distance / 80.0;
            
            let wait_time = predictions
                .get(&attraction.id)
                .map(|p| p.predicted_wait_time)
                .unwrap_or(0.0);
            
            total_time += walk_time + wait_time + attraction.base_duration;
            total_wait += wait_time;
            
            prev_x = attraction.x;
            prev_y = attraction.y;
        }
        
        let score = if total_time > 0.0 {
            1.0 - (total_wait / total_time)
        } else {
            0.0
        };
        
        (total_time, total_wait, score)
    }

    fn select(
        &self,
        population: &[Vec<usize>],
        fitnesses: &[f64],
        total_fitness: f64,
        rng: &mut ChaCha20Rng,
    ) -> Vec<usize> {
        if total_fitness <= 0.0 {
            return population[rng.gen_range(0..population.len())].clone();
        }
        
        let mut r = rng.gen::<f64>() * total_fitness;
        
        for (i, &fitness) in fitnesses.iter().enumerate() {
            r -= fitness;
            if r <= 0.0 {
                return population[i].clone();
            }
        }
        
        population.last().unwrap().clone()
    }

    fn crossover(
        &self,
        parent1: &[usize],
        parent2: &[usize],
        rng: &mut ChaCha20Rng,
    ) -> (Vec<usize>, Vec<usize>) {
        if parent1.is_empty() || parent2.is_empty() {
            return (parent1.to_vec(), parent2.to_vec());
        }
        
        let min_len = parent1.len().min(parent2.len());
        if min_len < 2 {
            return (parent1.to_vec(), parent2.to_vec());
        }
        
        let point = rng.gen_range(1..min_len);
        
        let child1: Vec<usize> = parent1[0..point]
            .iter()
            .chain(parent2.iter().filter(|&x| !parent1[0..point].contains(x)))
            .cloned()
            .collect();
        
        let child2: Vec<usize> = parent2[0..point]
            .iter()
            .chain(parent1.iter().filter(|&x| !parent2[0..point].contains(x)))
            .cloned()
            .collect();
        
        (child1, child2)
    }

    fn mutate(&self, individual: &mut Vec<usize>, mutation_rate: f64, rng: &mut ChaCha20Rng) {
        if individual.len() < 2 {
            return;
        }
        
        if rng.gen::<f64>() < mutation_rate {
            let i = rng.gen_range(0..individual.len());
            let j = rng.gen_range(0..individual.len());
            if i != j {
                individual.swap(i, j);
            }
        }
    }
}

fn factorial(n: usize) -> f64 {
    (1..=n).product::<usize>() as f64
}

#[wasm_bindgen(start)]
pub fn main() {
    console_error_panic_hook::set_once();
}

pub mod console_error_panic_hook {
    use wasm_bindgen::prelude::*;
    
    pub fn set_once() {
        static SET: std::sync::Once = std::sync::Once::new();
        SET.call_once(|| {
            std::panic::set_hook(Box::new(|info| {
                let msg = format!("{}", info);
                web_sys::console::error_1(&JsValue::from_str(&msg));
            }));
        });
    }
}