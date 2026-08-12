'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { OrderBook } = require('../src/order-book');

test('matches using price-time priority', () => {
  const book = new OrderBook('BTC-USD');
  book.submit({ id: 'ask-1', side: 'sell', type: 'limit', price: 100, quantity: 5 });
  book.submit({ id: 'ask-2', side: 'sell', type: 'limit', price: 100, quantity: 5 });
  const result = book.submit({ id: 'bid-1', side: 'buy', type: 'limit', price: 101, quantity: 7 });
  assert.equal(result.filledQuantity, 7);
  assert.deepEqual(result.trades.map((t) => [t.makerOrderId, t.quantity]), [['ask-1', 5], ['ask-2', 2]]);
  assert.deepEqual(book.snapshot().asks, [{ price: 100, quantity: 3, orderCount: 1 }]);
});
test('market orders do not rest and cancellation updates depth', () => {
  const book = new OrderBook('ETH-USD');
  book.submit({ id: 'bid', side: 'buy', price: 50, quantity: 4 });
  const market = book.submit({ id: 'market', side: 'sell', type: 'market', quantity: 8 });
  assert.equal(market.status, 'partially_filled');
  book.submit({ id: 'ask', side: 'sell', price: 60, quantity: 2 });
  assert.equal(book.cancel('ask'), true);
  assert.equal(book.snapshot().activeOrders, 0);
});
