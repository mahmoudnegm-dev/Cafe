/* Gallery page: a simple lightbox with keyboard support. */
(function () {
  'use strict';

  const view = document.querySelector('[data-lightbox-view]');
  if (!view) return;

  const image = view.querySelector('[data-lightbox-image]');
  const triggers = [...document.querySelectorAll('[data-lightbox]')];
  let index = 0;

  function show(next) {
    index = (next + triggers.length) % triggers.length;
    const source = triggers[index].querySelector('img');
    image.src = source.src;
    image.alt = source.alt;
    view.classList.add('is-open');
    view.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
  }

  function close() {
    view.classList.remove('is-open');
    view.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
  }

  triggers.forEach((trigger, position) => {
    trigger.addEventListener('click', () => show(position));
  });

  view.querySelector('[data-lightbox-close]').addEventListener('click', close);
  view.querySelector('[data-lightbox-prev]').addEventListener('click', () => show(index - 1));
  view.querySelector('[data-lightbox-next]').addEventListener('click', () => show(index + 1));
  view.addEventListener('click', (event) => {
    if (event.target === view) close();
  });
  document.addEventListener('keydown', (event) => {
    if (!view.classList.contains('is-open')) return;
    if (event.key === 'Escape') close();
    if (event.key === 'ArrowLeft') show(index - 1);
    if (event.key === 'ArrowRight') show(index + 1);
  });
})();
