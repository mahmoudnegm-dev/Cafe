/* Menu page: renders categories, items and add-to-cart buttons from the API. */
(function () {
  'use strict';

  const host = document.querySelector('[data-menu]');
  const nav = document.querySelector('[data-cat-nav]');
  if (!host) return;

  const money = (value) => value.toLocaleString('en-EG');

  fetch('/api/menu')
    .then((response) => response.json())
    .then((data) => {
      if (!data.categories.length) {
        host.innerHTML = '<p class="cart-empty">The menu is being updated. Check back shortly.</p>';
        return;
      }

      nav.innerHTML = data.categories
        .map((category) => `<a href="#${category.slug}">${category.name}</a>`)
        .join('');

      host.innerHTML = data.categories
        .map(
          (category) => `
          <section class="menu-block" id="${category.slug}">
            <div class="menu-block__head">
              <h2>${category.name}</h2>
              <p>${category.blurb || ''}</p>
            </div>
            ${category.items
              .map(
                (item) => `
              <div class="menu-row${item.image ? ' menu-row--thumb' : ''}">
                ${item.image ? `<img class="menu-row__thumb" src="img/${item.image}" alt="" loading="lazy">` : ''}
                <div>
                  <div class="menu-row__name">${item.name}</div>
                  ${item.description ? `<div class="menu-row__desc">${item.description}</div>` : ''}
                </div>
                <div class="menu-row__actions">
                  <div class="menu-row__price">${money(item.price)}<small>EGP</small></div>
                  <button class="add-btn" type="button" data-add
                          data-id="${item.id}" data-name="${item.name}" data-price="${item.price}"
                          aria-label="Add ${item.name} to your order">+</button>
                </div>
              </div>`
              )
              .join('')}
          </section>`
        )
        .join('');

      host.addEventListener('click', (event) => {
        const button = event.target.closest('[data-add]');
        if (!button) return;
        window.FC.addToCart({
          id: Number(button.dataset.id),
          name: button.dataset.name,
          price: Number(button.dataset.price)
        });
      });

      const links = [...nav.querySelectorAll('a')];
      const blocks = [...host.querySelectorAll('.menu-block')];
      if ('IntersectionObserver' in window) {
        const spy = new IntersectionObserver(
          (entries) => {
            entries.forEach((entry) => {
              if (!entry.isIntersecting) return;
              links.forEach((link) =>
                link.classList.toggle('is-active', link.getAttribute('href') === '#' + entry.target.id)
              );
            });
          },
          { rootMargin: '-140px 0px -70% 0px' }
        );
        blocks.forEach((block) => spy.observe(block));
      }
    })
    .catch(() => {
      host.innerHTML = '<p class="cart-empty">We could not load the menu. Refresh the page in a moment.</p>';
    });
})();
