/* Reservations page: time slots, client-side checks and the booking request. */
(function () {
  'use strict';

  const form = document.querySelector('[data-reserve-form]');
  if (!form) return;

  const dateInput = form.querySelector('[name="date"]');
  const timeSelect = form.querySelector('[name="time"]');
  const status = form.querySelector('[data-form-status]');
  const button = form.querySelector('button[type="submit"]');

  const today = new Date();
  const iso = new Date(today.getTime() - today.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  dateInput.min = iso;
  dateInput.value = iso;

  for (let hour = 8; hour < 24; hour += 1) {
    for (const minute of [0, 30]) {
      if (hour === 23 && minute === 30) continue;
      const value = String(hour).padStart(2, '0') + ':' + String(minute).padStart(2, '0');
      const option = document.createElement('option');
      option.value = value;
      option.textContent = value;
      timeSelect.appendChild(option);
    }
  }
  timeSelect.value = '19:00';

  const showStatus = (message, ok) => {
    status.className = 'form__status ' + (ok ? 'is-ok' : 'is-error');
    status.textContent = message;
  };

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const data = new FormData(form);
    const payload = {
      name: (data.get('name') || '').trim(),
      phone: (data.get('phone') || '').trim(),
      date: data.get('date'),
      time: data.get('time'),
      partySize: Number(data.get('partySize')),
      note: (data.get('note') || '').trim()
    };

    if (payload.name.length < 2) return showStatus('Please add your name.', false);
    if (payload.phone.length < 7) return showStatus('Please add a phone number we can reach you on.', false);
    if (!payload.date) return showStatus('Pick a date for your visit.', false);
    if (!payload.time) return showStatus('Pick a time for your visit.', false);

    button.disabled = true;
    button.textContent = 'Sending…';
    try {
      const response = await fetch('/api/reservations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'We could not send that request.');

      form.innerHTML = `
        <span class="eyebrow">Request ${result.reference}</span>
        <h2 style="font-size:1.7rem;margin:12px 0 10px">Table requested.</h2>
        <p class="lede" style="font-size:.95rem">${result.message}</p>
        <div class="hours" style="margin-top:22px"><span>When</span><span>${result.date} · ${result.time}</span></div>
        <div class="hours"><span>Guests</span><span>${result.partySize}</span></div>
        <p class="field-hint" style="margin-top:18px">Need to change something? <a href="contact.html">Message us</a> with reference ${result.reference}.</p>`;
    } catch (error) {
      showStatus(error.message, false);
      button.disabled = false;
      button.textContent = 'Request this table';
    }
  });
})();
