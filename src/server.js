'use strict';
const http = require('http');
const { OrderBook } = require('./order-book');

const books = new Map();
const getBook = (symbol) => {
  if (!symbol || !/^[A-Z0-9-]{1,20}$/.test(symbol)) throw new Error('symbol must contain uppercase letters, numbers, or hyphens');
  if (!books.has(symbol)) books.set(symbol, new OrderBook(symbol));
  return books.get(symbol);
};
const json = (res, code, body) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
const parseBody = (req) => new Promise((resolve, reject) => {
  let body = ''; req.on('data', (c) => { body += c; if (body.length > 1e6) req.destroy(); });
  req.on('end', () => { try { resolve(body ? JSON.parse(body) : {}); } catch { reject(new Error('invalid JSON')); } });
  req.on('error', reject);
});

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  try {
    if (req.method === 'GET' && url.pathname === '/health') return json(res, 200, { status: 'ok', books: books.size });
    const bookMatch = url.pathname.match(/^\/v1\/books\/([A-Z0-9-]+)$/);
    if (req.method === 'GET' && bookMatch) return json(res, 200, getBook(bookMatch[1]).snapshot(Number(url.searchParams.get('depth')) || 10));
    const orderMatch = url.pathname.match(/^\/v1\/books\/([A-Z0-9-]+)\/orders$/);
    if (req.method === 'POST' && orderMatch) return json(res, 201, getBook(orderMatch[1]).submit(await parseBody(req)));
    const cancelMatch = url.pathname.match(/^\/v1\/books\/([A-Z0-9-]+)\/orders\/([^/]+)$/);
    if (req.method === 'DELETE' && cancelMatch) return getBook(cancelMatch[1]).cancel(cancelMatch[2]) ? json(res, 204, {}) : json(res, 404, { error: 'order not found' });
    return json(res, 404, { error: 'not found' });
  } catch (error) { return json(res, 400, { error: error.message }); }
});
// Port 3000 is commonly occupied by frontend development servers; use 3001 locally.
// Hosting providers set PORT explicitly, so this does not affect deployment.
const port = Number(process.env.PORT) || 3001;
server.listen(port, () => console.log(`matching-engine listening on ${port}`));
module.exports = { server };
