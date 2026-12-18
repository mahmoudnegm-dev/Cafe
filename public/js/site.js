/* Shared site behaviour: header, mobile nav, reveal animations and the order drawer. */
(function () {
  'use strict';

  const CART_KEY = 'fc_cart';
  const money = (value) => value.toLocaleString('en-EG');

  // ------------------------------------------------------------------ header

  const header = document.querySelector('[data-header]');
  if (header) {
    const onScroll = () => header.classList.toggle('is-stuck', window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
  }

  const navToggle = document.querySelector('[data-nav-toggle]');
  const nav = document.querySelector('[data-nav]');
  if (navToggle && nav) {
    navToggle.addEventListener('click', () => {
      const open = nav.classList.toggle('is-open');
      navToggle.setAttribute('aria-expanded', String(open));
      navToggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    });
    nav.addEventListener('click', (event) => {
      if (event.target.tagName === 'A') {
        nav.classList.remove('is-open');
        navToggle.setAttribute('aria-expanded', 'false');
      }
    });
  }

  document.querySelectorAll('[data-year]').forEach((node) => {
    node.textContent = String(new Date().getFullYear());
  });

  // ----------------------------------------------------------------- reveal

  const revealables = document.querySelectorAll('[data-reveal]');
  if ('IntersectionObserver' in window && revealables.length) {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        });
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.08 }
    );
    revealables.forEach((node) => observer.observe(node));
  } else {
    revealables.forEach((node) => node.classList.add('is-visible'));
  }

  // ------------------------------------------------------------------- toast

  let toastTimer;
  function toast(message) {
    let node = document.querySelector('.toast');
    if (!node) {
      node = document.createElement('div');
      node.className = 'toast';
      node.setAttribute('role', 'status');
      document.body.appendChild(node);
    }
    node.textContent = message;
    node.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => node.classList.remove('is-on'), 2600);
  }

  // -------------------------------------------------------------------- cart

  function readCart() {
    try {
      const parsed = JSON.parse(localStorage.getItem(CART_KEY) || '[]');
      return Array.isArray(parsed) ? parsed.filter((line) => line && line.id && line.qty > 0) : [];
    } catch {
      return [];
    }
  }

  function writeCart(lines) {
    localStorage.setItem(CART_KEY, JSON.stringify(lines));
    syncCartUI();
  }

  function cartTotal(lines) {
    return lines.reduce((sum, line) => sum + line.price * line.qty, 0);
  }

  function cartCount(lines) {
    return lines.reduce((sum, line) => sum + line.qty, 0);
  }

  const drawer = document.createElement('div');
  drawer.className = 'drawer';
  drawer.setAttribute('data-drawer', '');
  drawer.innerHTML = `
    <div class="drawer__scrim" data-drawer-close></div>
    <aside class="drawer__panel" role="dialog" aria-modal="true" aria-label="Your order">
      <div class="drawer__head">
        <h2>Your order</h2>
        <button class="drawer__close" type="button" data-drawer-close aria-label="Close order">✕</button>
      </div>
      <div class="drawer__body" data-cart-lines></div>
      <div class="drawer__foot" data-cart-foot></div>
    </aside>`;
  document.body.appendChild(drawer);

  const linesBox = drawer.querySelector('[data-cart-lines]');
  const footBox = drawer.querySelector('[data-cart-foot]');

  function openDrawer() {
    drawer.classList.add('is-open');
    document.body.style.overflow = 'hidden';
    const focusTarget = drawer.querySelector('input, button');
    if (focusTarget) focusTarget.focus({ preventScroll: true });
  }

  function closeDrawer() {
    drawer.classList.remove('is-open');
    document.body.style.overflow = '';
  }

  function renderLines(lines) {
    if (!lines.length) {
      linesBox.innerHTML =
        '<p class="cart-empty">Your order is empty.<br><a class="text-link" href="menu.html">Browse the menu →</a></p>';
      return;
    }
    linesBox.innerHTML = lines
      .map(
        (line) => `
        <div class="cart-line">
          <div>
            <div class="cart-line__name">${line.name}</div>
            <div class="cart-line__meta">${money(line.price)} EGP each</div>
          </div>
          <div class="cart-line__side">
            <div class="qty">
              <button type="button" data-qty="-1" data-id="${line.id}" aria-label="One less ${line.name}">−</button>
              <span>${line.qty}</span>
              <button type="button" data-qty="1" data-id="${line.id}" aria-label="One more ${line.name}">+</button>
            </div>
            <div class="cart-line__price">${money(line.price * line.qty)} EGP</div>
          </div>
        </div>`
      )
      .join('');
  }

  function renderFoot(lines) {
    if (!lines.length) {
      footBox.innerHTML = '<p class="field-hint">Add something from the menu to start an order.</p>';
      return;
    }
    footBox.innerHTML = `
      <div class="totals">
        <span class="field-hint">Total, service included</span>
        <strong>${money(cartTotal(lines))} EGP</strong>
      </div>
      <form class="cart-form" data-checkout novalidate>
        <div class="segmented">
          <label><input type="radio" name="fulfilment" value="pickup" checked><span>Pickup</span></label>
          <label><input type="radio" name="fulfilment" value="dine-in"><span>Dine-in</span></label>
        </div>
        <div class="field">
          <label for="co-name">Name</label>
          <input id="co-name" name="customerName" type="text" autocomplete="name" required placeholder="Your name">
        </div>
        <div class="field">
          <label for="co-phone">Phone</label>
          <input id="co-phone" name="phone" type="tel" autocomplete="tel" required placeholder="01xxxxxxxxx">
        </div>
        <div class="field" data-table-field hidden>
          <label for="co-table">Table number</label>
          <input id="co-table" name="tableNo" type="text" placeholder="The number on your table">
        </div>
        <div class="field">
          <label for="co-note">Note for the bar</label>
          <textarea id="co-note" name="note" placeholder="Less sugar, oat milk, allergies…"></textarea>
        </div>
        <p class="form__status" data-checkout-status role="status"></p>
        <button class="btn btn--solid btn--block" type="submit">Place order · ${money(cartTotal(lines))} EGP</button>
        <p class="field-hint">Pay at the bar when you collect. We start your order as soon as it lands.</p>
      </form>`;
  }

  function syncCartUI() {
    const lines = readCart();
    const badge = document.querySelector('[data-cart-count]');
    if (badge) {
      const count = cartCount(lines);
      badge.textContent = String(count);
      badge.hidden = count === 0;
    }
    if (!drawer.classList.contains('is-open')) return;
    renderLines(lines);
    renderFoot(lines);
  }

  function addToCart(item) {
    const lines = readCart();
    const existing = lines.find((line) => line.id === item.id);
    if (existing) existing.qty = Math.min(20, existing.qty + 1);
    else lines.push({ id: item.id, name: item.name, price: item.price, qty: 1 });
    writeCart(lines);
    toast(item.name + ' added to your order');
  }

  document.addEventListener('click', (event) => {
    const openBtn = event.target.closest('[data-cart-open]');
    if (openBtn) {
      event.preventDefault();
      renderLines(readCart());
      renderFoot(readCart());
      openDrawer();
      return;
    }

    if (event.target.closest('[data-drawer-close]')) {
      closeDrawer();
      return;
    }

    const qtyBtn = event.target.closest('[data-qty]');
    if (qtyBtn) {
      const id = Number(qtyBtn.dataset.id);
      const step = Number(qtyBtn.dataset.qty);
      const lines = readCart();
      const line = lines.find((entry) => entry.id === id);
      if (!line) return;
      line.qty += step;
      writeCart(lines.filter((entry) => entry.qty > 0));
    }
  });

  document.addEventListener('change', (event) => {
    if (event.target.name === 'fulfilment') {
      const tableField = drawer.querySelector('[data-table-field]');
      if (tableField) tableField.hidden = event.target.value !== 'dine-in';
    }
  });

  document.addEventListener('submit', async (event) => {
    const form = event.target.closest('[data-checkout]');
    if (!form) return;
    event.preventDefault();

    const status = form.querySelector('[data-checkout-status]');
    const button = form.querySelector('button[type="submit"]');
    const data = new FormData(form);
    const lines = readCart();

    const payload = {
      customerName: (data.get('customerName') || '').trim(),
      phone: (data.get('phone') || '').trim(),
      fulfilment: data.get('fulfilment'),
      tableNo: (data.get('tableNo') || '').trim(),
      note: (data.get('note') || '').trim(),
      items: lines.map((line) => ({ id: line.id, qty: line.qty }))
    };

    const showError = (message) => {
      status.className = 'form__status is-error';
      status.textContent = message;
    };

    if (payload.customerName.length < 2) return showError('Please add your name.');
    if (payload.phone.length < 7) return showError('Please add a phone number we can reach you on.');
    if (payload.fulfilment === 'dine-in' && !payload.tableNo) return showError('Add your table number for dine-in.');

    button.disabled = true;
    button.textContent = 'Sending…';
    try {
      const response = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'We could not place that order.');

      localStorage.removeItem(CART_KEY);
      syncCartUI();
      linesBox.innerHTML = `
        <div style="padding:34px 0">
          <span class="eyebrow">Order ${result.code}</span>
          <h2 style="font-size:1.5rem;margin:12px 0 10px">We have it.</h2>
          <p class="lede" style="font-size:.95rem">${result.message}</p>
          <div class="hours" style="margin-top:22px"><span>Total</span><span>${money(result.total)} EGP</span></div>
          <div class="hours"><span>Collection</span><span>${result.fulfilment === 'dine-in' ? 'At your table' : 'At the bar'}</span></div>
          <p class="field-hint" style="margin-top:18px">Quote ${result.code} at the bar if anything is missing.</p>
        </div>`;
      footBox.innerHTML = '<button class="btn btn--ghost btn--block" type="button" data-drawer-close>Back to the menu</button>';
    } catch (error) {
      showError(error.message);
      button.disabled = false;
      button.textContent = 'Place order · ' + money(cartTotal(lines)) + ' EGP';
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && drawer.classList.contains('is-open')) closeDrawer();
  });

  window.FC = { addToCart, toast, money, readCart, syncCartUI };
  syncCartUI();
})();
