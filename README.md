# High-Performance Order Matching Engine

In-memory, price-time-priority engine for market and limit orders.

## Run

```powershell
cd matching-engine
npm test
npm start
```

Open `http://localhost:3001/health`. Set `PORT` if you need another local port.

Endpoints: `GET /health`, `GET /v1/books/:symbol?depth=10`, `POST /v1/books/:symbol/orders`, and `DELETE /v1/books/:symbol/orders/:id`.

## Benchmark

```powershell
$env:ORDERS=100000; $env:WORKERS=4; npm run benchmark
npm run profile
```

The worker benchmark reports throughput, p50/p95/p99 order-submit latency in microseconds, and heap use.

## Free deployment

Push this folder to GitHub, then in Render select **New → Blueprint**, connect the repository, and approve the service defined in `render.yaml`. Its free service publishes the Docker app and checks `/health`; it will spin down while idle.

This app intentionally holds book state in memory. A production exchange should add durable storage, event replay, auth/rate limits, integer price/quantity values, and audit logs.
