'use strict';
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');
const { performance } = require('perf_hooks');
const { OrderBook } = require('../src/order-book');
const orders = Number(process.env.ORDERS || 100000), workers = Number(process.env.WORKERS || 2);
const pct = (v, p) => v[Math.min(v.length - 1, Math.floor(v.length * p))];
function run(count, offset) { const book = new OrderBook('BENCH'), latency = []; for (let i = 0; i < count; i++) { const start = performance.now(), sell = (i + offset) % 2 === 0; book.submit({ id: `${offset}-${i}`, side: sell ? 'sell' : 'buy', type: 'limit', price: 100 + i % 20, quantity: 1 + i % 10 }); latency.push((performance.now() - start) * 1000); } return latency; }
if (!isMainThread) parentPort.postMessage(run(workerData.count, workerData.offset));
else { const start = performance.now(), count = Math.floor(orders / workers); Promise.all([...Array(workers)].map((_, i) => new Promise((resolve, reject) => { const worker = new Worker(__filename, { workerData: { count, offset: i * count } }); worker.once('message', resolve); worker.once('error', reject); }))).then((all) => { const values = all.flat().sort((a,b) => a-b), elapsed = performance.now()-start; console.table([{ orders: values.length, workers, elapsedMs: elapsed.toFixed(1), ordersPerSecond: Math.round(values.length / elapsed * 1000), p50Us: pct(values,.5).toFixed(2), p95Us: pct(values,.95).toFixed(2), p99Us: pct(values,.99).toFixed(2), heapMb: (process.memoryUsage().heapUsed/1048576).toFixed(2) }]); }).catch((error) => { console.error(error); process.exitCode = 1; }); }
