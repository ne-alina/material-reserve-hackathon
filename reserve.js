(function () {
  'use strict';

  function isRecord(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  }

  function requireValid(condition, message) {
    if (!condition) throw new Error(message);
  }

  function readQuantities(value, context, min, maxEntries) {
    requireValid(isRecord(value), context + ' должен быть объектом.');
    const entries = Object.entries(value);
    requireValid(entries.length <= maxEntries, context + ': превышен лимит позиций (' + maxEntries + ').');
    for (const [material, quantity] of entries) {
      requireValid(material.trim() && Number.isSafeInteger(quantity) && quantity >= min,
        context + ': неверное количество или код материала «' + material + '».');
    }
    return Object.fromEntries(entries);
  }

  const byNumber = new Intl.Collator('ru', { numeric: true });

  function compareIds(a, b) {
    return byNumber.compare(a, b) || Number(a > b) - Number(a < b);
  }

  function createSession(input) {
    requireValid(isRecord(input), 'На верхнем уровне JSON ожидается объект.');
    const stock = readQuantities(input.stock, 'stock', 0, 100);
    requireValid(Array.isArray(input.requests) && input.requests.length <= 500,
      'requests должен быть массивом, содержащим до 500 заявок.');
    const ids = new Set();
    const requests = input.requests.map((request, index) => {
      const row = 'Заявка №' + (index + 1);
      requireValid(isRecord(request) && typeof request.id === 'string' && request.id.trim(),
        row + ': укажите непустой строковый id.');
      const { id, priority } = request;
      requireValid(!ids.has(id), 'Повторяющийся номер заявки: ' + id + '.');
      ids.add(id);
      requireValid([1, 2, 3].includes(priority), id + ': приоритет должен быть 1, 2 или 3.');
      const items = readQuantities(request.items, id + ' / items', 1, 20);
      requireValid(Object.keys(items).length > 0, id + ': добавьте хотя бы один материал.');
      for (const material of Object.keys(items)) {
        requireValid(Object.hasOwn(stock, material), id + ': материала «' + material + '» нет в stock.');
      }
      return { id, priority, items, status: 'waiting' };
    });
    requests.sort((a, b) => a.priority - b.priority || compareIds(a.id, b.id));
    const session = { requests, freeStock: { ...stock } };
    allocate(session);
    return session;
  }

  function shortages(request, freeStock) {
    return Object.fromEntries(Object.entries(request.items)
      .filter(([material, quantity]) => quantity > freeStock[material])
      .map(([material, quantity]) => [material, quantity - freeStock[material]]));
  }

  function allocate(session) {
    for (const request of session.requests) {
      if (request.status !== 'waiting') continue;
      if (Object.keys(shortages(request, session.freeStock)).length > 0) continue;
      for (const [material, quantity] of Object.entries(request.items)) {
        session.freeStock[material] -= quantity;
      }
      request.status = 'reserved';
    }
  }

  function cancelReservation(session, id) {
    const request = session.requests.find(item => item.id === id);
    if (!request || request.status !== 'reserved') return false;
    for (const [material, quantity] of Object.entries(request.items)) {
      session.freeStock[material] += quantity;
    }
    request.status = 'cancelled';
    allocate(session);
    return true;
  }

  function view(session) {
    return {
      requests: session.requests.map(({ id, priority, items, status }) => ({
        id, priority, items, status,
        shortages: status === 'waiting' ? shortages({ items }, session.freeStock) : {}
      })),
      freeStock: { ...session.freeStock }
    };
  }

  function result(session) {
    const { requests, freeStock } = view(session);
    return {
      requests: requests.sort((a, b) => compareIds(a.id, b.id))
        .map(({ id, status, shortages }) => ({ id, status, shortages })),
      free_stock: freeStock
    };
  }

  const api = { createSession, cancelReservation, view, result };
  if (typeof module !== 'undefined') module.exports = api;
  else window.Reserve = api;
})();
