const demo = {"stock":{"CORD":6,"ONT":6,"ADAPTER":4},"requests":[{"id":"R104","priority":3,"items":{"ADAPTER":2}},{"id":"R102","priority":2,"items":{"CORD":4,"ONT":4,"ADAPTER":1}},{"id":"R103","priority":1,"items":{"CORD":2,"ONT":1,"ADAPTER":1}},{"id":"R101","priority":2,"items":{"CORD":2,"ONT":3}}]};

const byId = id => document.getElementById(id);
const labels = { reserved: 'В резерве', waiting: 'Ожидает', cancelled: 'Отменена' };
let session = null;
let importVersion = 0;
let pendingCancellation = null;

function message(text, isError = false) {
  const notice = byId('notice');
  notice.classList.toggle('error', isError);
  notice.textContent = text;
  notice.hidden = false;
}

function quantityLines(container, quantities) {
  for (const [material, amount] of Object.entries(quantities)) {
    const line = document.createElement('div');
    line.textContent = material + ' × ' + amount;
    container.append(line);
  }
  if (!container.childElementCount) container.textContent = '—';
}

function render() {
  const { requests, freeStock } = Reserve.view(session);
  const counts = { reserved: 0, waiting: 0, cancelled: 0 };
  const rows = document.createDocumentFragment();

  for (const request of requests) {
    counts[request.status]++;
    const row = document.createElement('tr');
    row.insertCell().textContent = request.id;
    row.insertCell().textContent = request.priority;
    quantityLines(row.insertCell(), request.items);
    const badge = document.createElement('span');
    badge.className = 'badge ' + request.status;
    badge.textContent = labels[request.status];
    row.insertCell().append(badge);
    const shortageCell = row.insertCell();
    shortageCell.className = request.status === 'waiting' ? 'shortage' : 'muted';
    quantityLines(shortageCell, request.shortages);
    const action = row.insertCell();
    if (request.status === 'reserved') {
      const button = document.createElement('button');
      button.className = 'secondary';
      button.textContent = 'Отменить';
      button.setAttribute('aria-label', 'Отменить резерв ' + request.id);
      button.addEventListener('click', () => confirmCancellation(request));
      action.append(button);
    } else {
      action.textContent = '—';
    }
    rows.append(row);
  }

  byId('rows').replaceChildren(rows);
  byId('summary').hidden = false;
  byId('total').textContent = requests.length;
  for (const [status, count] of Object.entries(counts)) byId(status).textContent = count;
  byId('table-wrap').hidden = requests.length === 0;
  byId('empty').hidden = requests.length > 0;
  byId('empty').textContent = 'В загруженном наборе нет заявок.';

  const stock = byId('stock');
  stock.replaceChildren();
  for (const [material, amount] of Object.entries(freeStock)) {
    const row = document.createElement('div');
    row.className = 'stock-row';
    const name = document.createElement('dt');
    const quantity = document.createElement('dd');
    name.textContent = material;
    quantity.textContent = amount;
    row.append(name, quantity);
    stock.append(row);
  }
  stock.hidden = stock.childElementCount === 0;
  byId('stock-empty').hidden = !stock.hidden;
  byId('stock-empty').textContent = 'В загруженном наборе нет материалов.';
  byId('export').disabled = false;
}

function openDataset(data, name) {
  const nextSession = Reserve.createSession(data);
  session = nextSession;
  render();
  message('Загружен набор «' + name + '». Заявок: ' + session.requests.length + '.');
}

function confirmCancellation(request) {
  pendingCancellation = { id: request.id, session };
  byId('cancel-description').textContent = 'В свободный остаток вернутся материалы заявки ' +
    request.id + '. Приложение повторно проверит ожидающие заявки.';
  const released = byId('released');
  released.replaceChildren();
  for (const [material, quantity] of Object.entries(request.items)) {
    const item = document.createElement('li');
    item.textContent = material + ' × ' + quantity;
    released.append(item);
  }
  const dialog = byId('cancel-dialog');
  dialog.returnValue = '';
  dialog.showModal();
}

byId('cancel-dialog').addEventListener('close', event => {
  const pending = pendingCancellation;
  pendingCancellation = null;
  if (event.target.returnValue !== 'cancel' || pending?.session !== session) return;
  const { id } = pending;
  if (!Reserve.cancelReservation(session, id)) return;
  render();
  message('Резерв ' + id + ' отменён. Ожидающие заявки проверены повторно.');
  byId('export').focus();
});

byId('demo').addEventListener('click', () => {
  importVersion++;
  openDataset(demo, 'Демо');
});

byId('import').addEventListener('click', () => byId('file').click());

byId('file').addEventListener('change', async event => {
  const [file] = event.target.files;
  event.target.value = '';
  if (!file) return;
  const version = ++importVersion;
  try {
    const bytes = await file.arrayBuffer();
    if (version !== importVersion) return;
    let data;
    try {
      data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    } catch (error) {
      if (error instanceof SyntaxError) throw new Error('В файле неверный синтаксис JSON.');
      throw new Error('Файл должен быть сохранён в UTF-8.');
    }
    openDataset(data, file.name);
  } catch (error) {
    if (version === importVersion) message('Ошибка импорта. ' + error.message, true);
  }
});

byId('export').addEventListener('click', () => {
  const data = JSON.stringify(Reserve.result(session), null, 2) + '\n';
  const url = URL.createObjectURL(new Blob([data], { type: 'application/json;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'reserve-result.json';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  message('Выгрузка подготовлена.');
});
