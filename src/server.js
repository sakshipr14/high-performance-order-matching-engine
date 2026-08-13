'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const { OrderBook } = require('./order-book');

const books = new Map();
const trades = [];
const streams = new Set();
let demoSequence = 0;
let totalSubmitted = 0;
const demoSymbol = 'BTC-USD';
const getBook = (symbol) => {
  if (!symbol || !/^[A-Z0-9-]{1,20}$/.test(symbol)) throw new Error('symbol must contain uppercase letters, numbers, or hyphens');
  if (!books.has(symbol)) {
    const book = new OrderBook(symbol); books.set(symbol, book);
    if (symbol === demoSymbol) seedDemoBook(book);
  }
  return books.get(symbol);
};
const json = (res, code, body) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
const publish = (event, data) => { const message = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`; for (const res of streams) res.write(message); };
const snapshot = (symbol) => ({ symbol, book: getBook(symbol).snapshot(), stats: { totalSubmitted, tradeCount: trades.length } });
const recordOrder = (symbol, input) => {
  const result = getBook(symbol).submit(input); totalSubmitted++;
  for (const trade of result.trades) trades.unshift({ ...trade, symbol });
  if (trades.length > 1000) trades.length = 1000;
  publish('book', { ...snapshot(symbol), trades: result.trades });
  return result;
};
function seedDemoBook(book) {
  const mid = 65000;
  for (let level = 1; level <= 12; level++) {
    const size = Number((0.015 + Math.random() * 0.11).toFixed(4));
    book.submit({ id: `seed-b-${level}`, side: 'buy', type: 'limit', price: mid - level * 12.5, quantity: size });
    book.submit({ id: `seed-a-${level}`, side: 'sell', type: 'limit', price: mid + level * 12.5, quantity: size });
  }
}
function resetDemo() { books.delete(demoSymbol); trades.length = 0; totalSubmitted = 0; getBook(demoSymbol); publish('book', { ...snapshot(demoSymbol), trades: [] }); }
function runMarketSimulation() {
  const book = getBook(demoSymbol); const buy = Math.random() > .5; const opposite = buy ? book.asks[0] : book.bids[0];
  if (!opposite) return resetDemo();
  const quantity = Number((0.002 + Math.random() * 0.025).toFixed(4));
  recordOrder(demoSymbol, { id: `sim-m-${++demoSequence}`, side: buy ? 'buy' : 'sell', type: 'market', quantity });
  const replenishPrice = buy ? opposite.price + 12.5 + Math.random() * 18 : opposite.price - 12.5 - Math.random() * 18;
  recordOrder(demoSymbol, { id: `sim-l-${++demoSequence}`, side: buy ? 'sell' : 'buy', type: 'limit', price: Number(replenishPrice.toFixed(2)), quantity: Number((.02 + Math.random() * .1).toFixed(4)) });
}
const servePage = (res, filename, contentType) => fs.readFile(path.join(__dirname, '..', 'public', filename), (error, content) => {
  if (error) return json(res, 500, { error: 'dashboard asset unavailable' });
  res.writeHead(200, { 'content-type': contentType, 'cache-control': 'no-store' }); res.end(content);
});
const parseBody = (req) => new Promise((resolve, reject) => {
  let body = ''; req.on('data', (c) => { body += c; if (body.length > 1e6) req.destroy(); });
  req.on('end', () => { try { resolve(body ? JSON.parse(body) : {}); } catch { reject(new Error('invalid JSON')); } });
  req.on('error', reject);
});

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  try {
    if (req.method === 'GET' && url.pathname === '/') return servePage(res, 'index.html', 'text/html; charset=utf-8');
    if (req.method === 'GET' && url.pathname === '/app.js') return servePage(res, 'app.js', 'application/javascript; charset=utf-8');
    if (req.method === 'GET' && url.pathname === '/styles.css') return servePage(res, 'styles.css', 'text/css; charset=utf-8');
    if (req.method === 'GET' && url.pathname === '/health') return json(res, 200, { status: 'ok', books: books.size });
    if (req.method === 'GET' && url.pathname === '/v1/trades') return json(res, 200, { trades: trades.slice(0, Number(url.searchParams.get('limit')) || 20) });
    if (req.method === 'GET' && url.pathname === '/v1/market') return json(res, 200, snapshot(demoSymbol));
    if (req.method === 'POST' && url.pathname === '/v1/market/reset') { resetDemo(); return json(res, 200, snapshot(demoSymbol)); }
    if (req.method === 'GET' && url.pathname === '/v1/stream') {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
      res.write('event: connected\ndata: {}\n\n'); streams.add(res); req.on('close', () => streams.delete(res)); return;
    }
    const bookMatch = url.pathname.match(/^\/v1\/books\/([A-Z0-9-]+)$/);
    if (req.method === 'GET' && bookMatch) return json(res, 200, getBook(bookMatch[1]).snapshot(Number(url.searchParams.get('depth')) || 10));
    const orderMatch = url.pathname.match(/^\/v1\/books\/([A-Z0-9-]+)\/orders$/);
    if (req.method === 'POST' && orderMatch) {
      const symbol = orderMatch[1]; const result = recordOrder(symbol, await parseBody(req));
      return json(res, 201, result);
    }
    const cancelMatch = url.pathname.match(/^\/v1\/books\/([A-Z0-9-]+)\/orders\/([^/]+)$/);
    if (req.method === 'DELETE' && cancelMatch) {
      const symbol = cancelMatch[1];
      if (!getBook(symbol).cancel(cancelMatch[2])) return json(res, 404, { error: 'order not found' });
      publish('book', { symbol, book: getBook(symbol).snapshot(), trades: [] });
      return json(res, 204, {});
    }
    return json(res, 404, { error: 'not found' });
  } catch (error) { return json(res, 400, { error: error.message }); }
});
// Port 3000 is commonly occupied by frontend development servers; use 3001 locally.
// Hosting providers set PORT explicitly, so this does not affect deployment.
const port = Number(process.env.PORT) || 3001;
server.listen(port, '0.0.0.0', () => console.log(`matching-engine listening on ${port}`));
getBook(demoSymbol);
setInterval(runMarketSimulation, 1800).unref();
module.exports = { server };
