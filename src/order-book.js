'use strict';

const SIDE = Object.freeze({ BUY: 'buy', SELL: 'sell' });
const TYPE = Object.freeze({ LIMIT: 'limit', MARKET: 'market' });

class PriceLevel {
  constructor(price) {
    this.price = price;
    this.head = null;
    this.tail = null;
    this.volume = 0;
    this.count = 0;
  }

  append(order) {
    order.prev = this.tail;
    order.next = null;
    if (this.tail) this.tail.next = order;
    else this.head = order;
    this.tail = order;
    this.volume += order.remaining;
    this.count++;
  }

  remove(order) {
    if (order.prev) order.prev.next = order.next;
    else this.head = order.next;
    if (order.next) order.next.prev = order.prev;
    else this.tail = order.prev;
    this.volume -= order.remaining;
    this.count--;
    order.prev = order.next = null;
  }
}

class OrderBook {
  constructor(symbol) {
    this.symbol = symbol;
    this.bids = new Map();
    this.asks = new Map();
    this.bidPrices = [];
    this.askPrices = [];
    this.orders = new Map();
    this.sequence = 0;
  }

  submit({ id, side, type = TYPE.LIMIT, price, quantity }) {
    this._validate({ id, side, type, price, quantity });
    if (this.orders.has(id)) throw new Error(`order ${id} already exists`);
    const order = { id, side, type, price, quantity, remaining: quantity, sequence: ++this.sequence, prev: null, next: null };
    const trades = [];
    while (order.remaining > 0 && this._crosses(order)) {
      const level = this._oppositeLevels(order.side).get(this._bestOppositePrice(order.side));
      const resting = level.head;
      const fill = Math.min(order.remaining, resting.remaining);
      order.remaining -= fill;
      resting.remaining -= fill;
      level.volume -= fill;
      trades.push({ tradeId: `${order.id}-${resting.id}-${trades.length + 1}`, price: resting.price, quantity: fill, makerOrderId: resting.id, takerOrderId: order.id, timestamp: Date.now() });
      if (resting.remaining === 0) {
        level.remove(resting);
        this.orders.delete(resting.id);
        if (level.count === 0) this._deleteLevel(resting.side, level.price);
      }
    }
    if (order.remaining > 0 && order.type === TYPE.LIMIT) this._rest(order);
    return { orderId: id, status: order.remaining === 0 ? 'filled' : order.remaining < quantity ? 'partially_filled' : type === TYPE.MARKET ? 'cancelled' : 'open', filledQuantity: quantity - order.remaining, remainingQuantity: order.remaining, trades };
  }

  cancel(id) {
    const order = this.orders.get(id);
    if (!order) return false;
    const level = this._levels(order.side).get(order.price);
    level.remove(order);
    this.orders.delete(id);
    if (level.count === 0) this._deleteLevel(order.side, order.price);
    return true;
  }

  snapshot(depth = 10) {
    const make = (prices, levels) => prices.slice(0, depth).map((price) => {
      const level = levels.get(price);
      return { price, quantity: level.volume, orderCount: level.count };
    });
    return { symbol: this.symbol, bids: make(this.bidPrices, this.bids), asks: make(this.askPrices, this.asks), activeOrders: this.orders.size };
  }

  _rest(order) {
    const levels = this._levels(order.side);
    let level = levels.get(order.price);
    if (!level) {
      level = new PriceLevel(order.price);
      levels.set(order.price, level);
      const prices = order.side === SIDE.BUY ? this.bidPrices : this.askPrices;
      const index = prices.findIndex((p) => order.side === SIDE.BUY ? p < order.price : p > order.price);
      prices.splice(index === -1 ? prices.length : index, 0, order.price);
    }
    level.append(order);
    this.orders.set(order.id, order);
  }

  _crosses(order) {
    const best = this._bestOppositePrice(order.side);
    if (best === undefined) return false;
    return order.type === TYPE.MARKET || (order.side === SIDE.BUY ? order.price >= best : order.price <= best);
  }
  _bestOppositePrice(side) { return side === SIDE.BUY ? this.askPrices[0] : this.bidPrices[0]; }
  _oppositeLevels(side) { return side === SIDE.BUY ? this.asks : this.bids; }
  _levels(side) { return side === SIDE.BUY ? this.bids : this.asks; }
  _deleteLevel(side, price) {
    this._levels(side).delete(price);
    const prices = side === SIDE.BUY ? this.bidPrices : this.askPrices;
    prices.splice(prices.indexOf(price), 1);
  }
  _validate({ id, side, type, price, quantity }) {
    if (!id || typeof id !== 'string') throw new Error('id must be a non-empty string');
    if (!Object.values(SIDE).includes(side)) throw new Error('side must be buy or sell');
    if (!Object.values(TYPE).includes(type)) throw new Error('type must be limit or market');
    if (!Number.isFinite(quantity) || quantity <= 0) throw new Error('quantity must be a positive number');
    if (type === TYPE.LIMIT && (!Number.isFinite(price) || price <= 0)) throw new Error('limit price must be a positive number');
  }
}

module.exports = { OrderBook, SIDE, TYPE };
