/* Contact page: sends the message to the cafe inbox (stored in the database). */
(function () {
  'use strict';

  const form = document.querySelector('[data-contact-form]');
  if (!form) return;

  const status = form.querySelector('[data-form-status]');
  const button = form.querySelector('button[type="submit"]');

  const showStatus = (message, ok) => {
    status.className = 'form__status ' + (ok ? 'is-ok' : 'is-error');
    status.textContent = message;
  };

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const data = new FormData(form);
    const payload = {
      name: (data.get('name') || '').trim(),
      email: (data.get('email') || '').trim(),
      body: (data.get('body') || '').trim()
    };

    if (payload.name.length < 2) return showStatus('Please add your name.', false);
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(payload.email)) return showStatus('That email does not look right.', false);
    if (payload.body.length < 5) return showStatus('Tell us a little more.', false);

    button.disabled = true;
    button.textContent = 'Sending…';
    try {
      const response = await fetch('/api/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'We could not send that message.');
      form.reset();
      showStatus(result.message, true);
    } catch (error) {
      showStatus(error.message, false);
    } finally {
      button.disabled = false;
      button.textContent = 'Send message';
    }
  });
})();
