/* Home page: fills the three signature cards from the menu API. */
(function () {
  'use strict';

  const grid = document.querySelector('[data-signature]');
  if (!grid) return;

  const money = (value) => value.toLocaleString('en-EG');

  fetch('/api/menu')
    .then((response) => response.json())
    .then((data) => {
      const items = data.categories.flatMap((category) => category.items);
      const picks = items.filter((item) => item.signature).slice(0, 3);
      const fallback = items.filter((item) => item.image).slice(0, 3);
      const chosen = picks.length === 3 ? picks : fallback;

      grid.innerHTML = chosen
        .map(
          (item) => `
          <a class="sig" href="menu.html">
            <div class="sig__media">
              ${item.image ? `<img src="img/${item.image}" alt="${item.name}" loading="lazy">` : ''}
              <span class="sig__tag">${item.categoryName}</span>
            </div>
            <div class="sig__row">
              <h3>${item.name}</h3>
              <span class="sig__price">${money(item.price)} EGP</span>
            </div>
            <p>${item.description || ''}</p>
          </a>`
        )
        .join('');
    })
    .catch(() => {
      grid.innerHTML = '<p class="cart-empty">The menu is taking a moment. <a class="text-link" href="menu.html">Open it directly →</a></p>';
    });
})();
