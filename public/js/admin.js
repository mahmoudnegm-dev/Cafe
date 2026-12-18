/* Fresh Coffee - admin dashboard */
(function () {
  'use strict';

  const state = {
    view: 'overview',
    categories: [],
    items: [],
    orders: [],
    orderFilter: 'active',
    reservations: [],
    messages: [],
    editingId: null
  };

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const money = (value) => Number(value).toLocaleString('en-EG');
  const esc = (value) =>
    String(value == null ? '' : value).replace(/[&<>"']/g, (char) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }[char]));

  const loginView = $('[data-login-view]');
  const appView = $('[data-app-view]');
  const panels = $('[data-panels]');

  let toastTimer;
  function toast(message) {
    let node = $('.toast');
    if (!node) {
      node = document.createElement('div');
      node.className = 'toast';
      document.body.appendChild(node);
    }
    node.textContent = message;
    node.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => node.classList.remove('is-on'), 2400);
  }

  async function api(path, options = {}) {
    const response = await fetch(path, {
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      ...options,
      body: options.body ? JSON.stringify(options.body) : undefined
    });
    const payload = await response.json().catch(() => ({}));
    if (response.status === 401 && !options.keepStatus) {
      showLogin();
      throw new Error('Session expired. Sign in again.');
    }
    if (!response.ok) throw new Error(payload.error || 'Request failed.');
    return payload;
  }

  // -------------------------------------------------------------- auth flow

  function showLogin() {
    loginView.hidden = false;
    appView.hidden = true;
  }

  function showApp(username) {
    loginView.hidden = true;
    appView.hidden = false;
    $('[data-admin-name]').textContent = username;
    load();
  }

  $('[data-login-form]').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const status = $('[data-login-status]');
    const button = form.querySelector('button[type="submit"]');
    const data = new FormData(form);

    status.className = 'form-status';
    button.disabled = true;
    button.textContent = 'Signing in…';
    try {
      const result = await api('/api/admin/login', {
        method: 'POST',
        keepStatus: true,
        body: { username: data.get('username'), password: data.get('password') }
      });
      form.reset();
      showApp(result.username);
    } catch (error) {
      status.className = 'form-status is-error';
      status.textContent = error.message;
    } finally {
      button.disabled = false;
      button.textContent = 'Sign in';
    }
  });

  $('[data-logout]').addEventListener('click', async () => {
    await fetch('/api/admin/logout', { method: 'POST', credentials: 'same-origin' });
    showLogin();
  });

  // ------------------------------------------------------------ navigation

  $$('[data-nav] button').forEach((button) => {
    button.addEventListener('click', () => {
      state.view = button.dataset.view;
      $$('[data-nav] button').forEach((other) => other.classList.toggle('is-active', other === button));
      $('[data-view-title]').textContent = button.textContent.replace(/\d+/g, '').trim();
      load();
    });
  });

  function load() {
    if (state.view === 'overview') return renderOverview();
    if (state.view === 'menu') return renderMenu();
    if (state.view === 'orders') return renderOrders();
    if (state.view === 'reservations') return renderReservations();
    if (state.view === 'messages') return renderMessages();
    return undefined;
  }

  function setBadge(selector, count) {
    const node = $(selector);
    if (!node) return;
    node.hidden = !count;
    node.textContent = String(count);
  }

  // -------------------------------------------------------------- overview

  async function renderOverview() {
    panels.innerHTML = '<div class="panel"><p class="empty">Loading…</p></div>';
    const data = await api('/api/admin/overview');
    const { stats, recentOrders, nextReservations } = data;

    setBadge('[data-badge-orders]', stats.openOrders);
    setBadge('[data-badge-res]', stats.reservationsToday);
    setBadge('[data-badge-msg]', stats.unreadMessages);

    panels.innerHTML = `
      <div class="stats">
        <div class="stat"><span>Orders today</span><strong>${stats.ordersToday}</strong></div>
        <div class="stat"><span>Revenue today</span><strong>${money(stats.revenueToday)} <small style="font-size:.8rem">EGP</small></strong></div>
        <div class="stat"><span>Open orders</span><strong>${stats.openOrders}</strong></div>
        <div class="stat"><span>Bookings today</span><strong>${stats.reservationsToday}</strong></div>
        <div class="stat"><span>Unread messages</span><strong>${stats.unreadMessages}</strong></div>
      </div>
      <div class="grid-2">
        <div class="panel">
          <div class="panel__head"><h2>Latest orders</h2><p>${recentOrders.length} shown</p></div>
          ${
            recentOrders.length
              ? `<table class="table table--stack"><thead><tr><th>Code</th><th>Guest</th><th>Total</th><th>Status</th></tr></thead><tbody>
                  ${recentOrders
                    .map(
                      (order) => `<tr>
                        <td class="num"><span class="name">${esc(order.code)}</span><span class="sub">${esc(order.fulfilment)}</span></td>
                        <td>${esc(order.customer_name)}</td>
                        <td class="num">${money(order.total)} EGP</td>
                        <td><span class="badge badge--${order.status}">${order.status}</span></td>
                      </tr>`
                    )
                    .join('')}
                </tbody></table>`
              : '<p class="empty">No orders yet. They will show up here the moment one is placed.</p>'
          }
        </div>
        <div class="panel">
          <div class="panel__head"><h2>Next bookings</h2><p>Today and later</p></div>
          ${
            nextReservations.length
              ? `<table class="table table--stack"><thead><tr><th>When</th><th>Guest</th><th>Party</th><th>Status</th></tr></thead><tbody>
                  ${nextReservations
                    .map(
                      (booking) => `<tr>
                        <td class="num"><span class="name">${esc(booking.date)}</span><span class="sub">${esc(booking.time)}</span></td>
                        <td>${esc(booking.name)}<span class="sub">${esc(booking.phone)}</span></td>
                        <td class="num">${booking.party_size}</td>
                        <td><span class="badge badge--${booking.status}">${booking.status}</span></td>
                      </tr>`
                    )
                    .join('')}
                </tbody></table>`
              : '<p class="empty">No bookings yet.</p>'
          }
        </div>
      </div>`;
  }

  // ------------------------------------------------------------------ menu

  async function renderMenu() {
    panels.innerHTML = '<div class="panel"><p class="empty">Loading…</p></div>';
    const data = await api('/api/admin/items');
    state.categories = data.categories;
    state.items = data.items;

    const rows = state.items
      .map(
        (item) => `<tr>
          <td><span class="name">${esc(item.name)}</span><span class="sub">${esc(item.description || '')}</span></td>
          <td>${esc(item.categoryName)}</td>
          <td class="num">${money(item.price)} EGP</td>
          <td>${item.available ? '<span class="badge badge--ready">live</span>' : '<span class="badge badge--cancelled">hidden</span>'}</td>
          <td class="num">${item.signature ? '★' : ''}</td>
          <td>
            <div class="table__actions">
              <button class="btn btn--tiny" type="button" data-toggle="${item.id}">${item.available ? 'Hide' : 'Show'}</button>
              <button class="btn btn--tiny" type="button" data-edit="${item.id}">Edit</button>
              <button class="btn btn--tiny btn--danger" type="button" data-delete="${item.id}">Delete</button>
            </div>
          </td>
        </tr>`
      )
      .join('');

    panels.innerHTML = `
      <div class="panel">
        <div class="panel__head">
          <div><h2>The menu</h2><p>${state.items.length} items across ${state.categories.length} sections</p></div>
          <button class="btn btn--solid" type="button" data-new-item>+ New item</button>
        </div>
        <table class="table table--stack">
          <thead><tr><th>Item</th><th>Section</th><th>Price</th><th>Visible</th><th>Home</th><th></th></tr></thead>
          <tbody>${rows || '<tr><td colspan="6" class="empty">No items yet.</td></tr>'}</tbody>
        </table>
      </div>`;

    $('[data-new-item]').addEventListener('click', () => openItemModal(null));
    panels.addEventListener('click', async (event) => {
      const toggle = event.target.closest('[data-toggle]');
      const edit = event.target.closest('[data-edit]');
      const remove = event.target.closest('[data-delete]');

      if (toggle) {
        const item = state.items.find((entry) => entry.id === Number(toggle.dataset.toggle));
        await api('/api/admin/items/' + item.id, { method: 'PATCH', body: { available: !item.available } });
        toast(item.name + (item.available ? ' hidden from the menu' : ' is live again'));
        renderMenu();
      }
      if (edit) {
        openItemModal(state.items.find((entry) => entry.id === Number(edit.dataset.edit)));
      }
      if (remove) {
        const item = state.items.find((entry) => entry.id === Number(remove.dataset.delete));
        if (!window.confirm('Delete "' + item.name + '"? This cannot be undone.')) return;
        await api('/api/admin/items/' + item.id, { method: 'DELETE' });
        toast(item.name + ' deleted');
        renderMenu();
      }
    });
  }

  const modal = $('[data-item-modal]');
  const itemForm = $('[data-item-form]');

  function openItemModal(item) {
    state.editingId = item ? item.id : null;
    $('[data-modal-title]').textContent = item ? 'Edit item' : 'New menu item';
    $('[data-item-status]').className = 'form-status';
    itemForm.reset();
    $('[name="categoryId"]').innerHTML = state.categories
      .map((category) => `<option value="${category.id}">${esc(category.name)}</option>`)
      .join('');

    if (item) {
      itemForm.name.value = item.name;
      itemForm.description.value = item.description || '';
      itemForm.price.value = item.price;
      itemForm.categoryId.value = String(item.categoryId || state.categories.find((c) => c.name === item.categoryName)?.id || '');
      itemForm.image.value = item.image || '';
      itemForm.available.checked = item.available;
      itemForm.signature.checked = item.signature;
    }
    modal.classList.add('is-open');
    itemForm.name.focus();
  }

  function closeItemModal() {
    modal.classList.remove('is-open');
  }

  $$('[data-modal-close]').forEach((button) => button.addEventListener('click', closeItemModal));
  modal.addEventListener('click', (event) => {
    if (event.target === modal) closeItemModal();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeItemModal();
  });

  itemForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const status = $('[data-item-status]');
    const button = itemForm.querySelector('button[type="submit"]');
    const data = new FormData(itemForm);
    const payload = {
      name: (data.get('name') || '').trim(),
      description: (data.get('description') || '').trim(),
      price: Number(data.get('price')),
      categoryId: Number(data.get('categoryId')),
      image: (data.get('image') || '').trim(),
      available: data.get('available') === 'on',
      signature: data.get('signature') === 'on'
    };

    if (payload.name.length < 2) {
      status.className = 'form-status is-error';
      status.textContent = 'Give the item a name.';
      return;
    }
    if (!Number.isInteger(payload.price) || payload.price < 0) {
      status.className = 'form-status is-error';
      status.textContent = 'Price must be a whole number of pounds.';
      return;
    }

    button.disabled = true;
    button.textContent = 'Saving…';
    try {
      if (state.editingId) {
        await api('/api/admin/items/' + state.editingId, { method: 'PATCH', body: payload });
        toast('Item updated');
      } else {
        await api('/api/admin/items', { method: 'POST', body: payload });
        toast('Item added to the menu');
      }
      closeItemModal();
      renderMenu();
    } catch (error) {
      status.className = 'form-status is-error';
      status.textContent = error.message;
    } finally {
      button.disabled = false;
      button.textContent = 'Save item';
    }
  });

  // ---------------------------------------------------------------- orders

  const ORDER_FLOW = {
    new: ['preparing', 'cancelled'],
    preparing: ['ready', 'cancelled'],
    ready: ['completed', 'cancelled'],
    completed: [],
    cancelled: []
  };

  async function renderOrders() {
    panels.innerHTML = '<div class="panel"><p class="empty">Loading…</p></div>';
    const data = await api('/api/admin/orders');
    state.orders = data.orders;

    const filters = ['active', 'new', 'preparing', 'ready', 'completed', 'cancelled'];
    const visible = state.orders.filter((order) => {
      if (state.orderFilter === 'active') return ['new', 'preparing', 'ready'].includes(order.status);
      return order.status === state.orderFilter;
    });

    setBadge('[data-badge-orders]', state.orders.filter((order) => ['new', 'preparing', 'ready'].includes(order.status)).length);

    panels.innerHTML = `
      <div class="panel">
        <div class="panel__head">
          <div><h2>Orders</h2><p>${visible.length} shown · newest first</p></div>
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            ${filters
              .map(
                (filter) =>
                  `<button class="chip${state.orderFilter === filter ? ' is-active' : ''}" type="button" data-filter="${filter}">${filter}</button>`
              )
              .join('')}
          </div>
        </div>
        <div data-order-list>
          ${
            visible.length
              ? visible
                  .map(
                    (order) => `
              <div class="order-card">
                <div class="order-card__top">
                  <div>
                    <span class="order-card__code">${esc(order.code)}</span>
                    <span class="badge badge--${order.status}">${order.status}</span>
                  </div>
                  <span class="sub" style="font-size:.8rem;color:var(--ink-3)">${esc(order.createdAt)} · ${esc(order.fulfilment)}${
                      order.tableNo ? ' · table ' + esc(order.tableNo) : ''
                    }</span>
                </div>
                <div class="order-card__items">
                  ${order.items.map((line) => `${line.qty} × ${esc(line.name)}`).join('<br>')}
                  ${order.note ? `<br><em style="color:var(--ink-3)">Note: ${esc(order.note)}</em>` : ''}
                </div>
                <div class="order-card__foot">
                  <div>
                    <strong>${money(order.total)} EGP</strong>
                    <span class="sub">${esc(order.customerName)} · ${esc(order.phone)}</span>
                  </div>
                  <div class="table__actions">
                    ${ORDER_FLOW[order.status]
                      .map(
                        (next) =>
                          `<button class="btn btn--tiny${next === 'cancelled' ? ' btn--danger' : ''}" type="button" data-order="${
                            order.id
                          }" data-status="${next}">${next === 'cancelled' ? 'Cancel' : 'Mark ' + next}</button>`
                      )
                      .join('')}
                  </div>
                </div>
              </div>`
                  )
                  .join('')
              : '<p class="empty">Nothing here right now.</p>'
          }
        </div>
      </div>`;

    $$('[data-filter]').forEach((chip) =>
      chip.addEventListener('click', () => {
        state.orderFilter = chip.dataset.filter;
        renderOrders();
      })
    );

    panels.addEventListener('click', async (event) => {
      const button = event.target.closest('[data-order]');
      if (!button) return;
      button.disabled = true;
      await api('/api/admin/orders/' + button.dataset.order, {
        method: 'PATCH',
        body: { status: button.dataset.status }
      });
      toast('Order ' + button.dataset.status);
      renderOrders();
    });
  }

  // ---------------------------------------------------------- reservations

  const RES_FLOW = {
    pending: ['confirmed', 'cancelled'],
    confirmed: ['seated', 'cancelled'],
    seated: ['cancelled'],
    cancelled: []
  };

  async function renderReservations() {
    panels.innerHTML = '<div class="panel"><p class="empty">Loading…</p></div>';
    const data = await api('/api/admin/reservations');
    state.reservations = data.reservations;

    setBadge(
      '[data-badge-res]',
      state.reservations.filter((booking) => booking.status === 'pending').length
    );

    panels.innerHTML = `
      <div class="panel">
        <div class="panel__head"><div><h2>Bookings</h2><p>${state.reservations.length} total</p></div></div>
        <table class="table table--stack">
          <thead><tr><th>When</th><th>Guest</th><th>Party</th><th>Status</th><th></th></tr></thead>
          <tbody>
            ${
              state.reservations.length
                ? state.reservations
                    .map(
                      (booking) => `<tr>
                        <td class="num"><span class="name">${esc(booking.date)}</span><span class="sub">${esc(booking.time)}</span></td>
                        <td>${esc(booking.name)}<span class="sub">${esc(booking.phone)}${
                          booking.note ? ' · ' + esc(booking.note) : ''
                        }</span></td>
                        <td class="num">${booking.partySize}</td>
                        <td><span class="badge badge--${booking.status}">${booking.status}</span></td>
                        <td>
                          <div class="table__actions">
                            ${RES_FLOW[booking.status]
                              .map(
                                (next) =>
                                  `<button class="btn btn--tiny${
                                    next === 'cancelled' ? ' btn--danger' : ''
                                  }" type="button" data-res="${booking.id}" data-status="${next}">${
                                    next === 'cancelled' ? 'Cancel' : next[0].toUpperCase() + next.slice(1)
                                  }</button>`
                              )
                              .join('')}
                          </div>
                        </td>
                      </tr>`
                    )
                    .join('')
                : '<tr><td colspan="5" class="empty">No bookings yet.</td></tr>'
            }
          </tbody>
        </table>
      </div>`;

    panels.addEventListener('click', async (event) => {
      const button = event.target.closest('[data-res]');
      if (!button) return;
      button.disabled = true;
      await api('/api/admin/reservations/' + button.dataset.res, {
        method: 'PATCH',
        body: { status: button.dataset.status }
      });
      toast('Booking ' + button.dataset.status);
      renderReservations();
    });
  }

  // -------------------------------------------------------------- messages

  async function renderMessages() {
    panels.innerHTML = '<div class="panel"><p class="empty">Loading…</p></div>';
    const data = await api('/api/admin/messages');
    state.messages = data.messages;
    setBadge('[data-badge-msg]', state.messages.filter((message) => !message.isRead).length);

    panels.innerHTML = `
      <div class="panel">
        <div class="panel__head"><div><h2>Messages</h2><p>${state.messages.length} total</p></div></div>
        ${
          state.messages.length
            ? state.messages
                .map(
                  (message) => `
            <div class="order-card" style="${message.isRead ? 'opacity:.72' : ''}">
              <div class="order-card__top">
                <div>
                  <span class="order-card__code">${esc(message.name)}</span>
                  ${message.isRead ? '' : '<span class="badge badge--new">new</span>'}
                </div>
                <span class="sub" style="font-size:.8rem;color:var(--ink-3)">${esc(message.createdAt)}</span>
              </div>
              <div class="order-card__items">
                <a href="mailto:${esc(message.email)}">${esc(message.email)}</a><br>${esc(message.body)}
              </div>
              <div class="order-card__foot">
                <span></span>
                <div class="table__actions">
                  <button class="btn btn--tiny" type="button" data-message="${message.id}" data-read="${
                    message.isRead ? '0' : '1'
                  }">${message.isRead ? 'Mark unread' : 'Mark read'}</button>
                </div>
              </div>
            </div>`
                )
                .join('')
            : '<p class="empty">No messages yet.</p>'
        }
      </div>`;

    panels.addEventListener('click', async (event) => {
      const button = event.target.closest('[data-message]');
      if (!button) return;
      button.disabled = true;
      await api('/api/admin/messages/' + button.dataset.message, {
        method: 'PATCH',
        body: { isRead: button.dataset.read === '1' }
      });
      renderMessages();
    });
  }

  // ------------------------------------------------------------------ boot

  api('/api/admin/session')
    .then((session) => showApp(session.username))
    .catch(() => showLogin());
})();
