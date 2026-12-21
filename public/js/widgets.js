// Opt-in widgets for the top bar. All are off by default and all run entirely in the browser:
// no network requests, so they work under the page's CSP (connect-src 'self').
// A widget is { id, label, mount(container) } and mount returns a cleanup function.

import { el } from './render.js';

export const formatTime = (totalSeconds) => {
  const s = Math.max(0, Math.round(totalSeconds));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};

// Based on a deadline, not a counter, so a throttled background tab does not drift
export const remainingSeconds = (endsAt, now) => Math.max(0, Math.ceil((endsAt - now) / 1000));

const clock = {
  id: 'clock',
  label: 'Clock and date',
  mount(container) {
    const lang = document.documentElement.lang || undefined;
    const timeFormat = new Intl.DateTimeFormat(lang, { hour: 'numeric', minute: '2-digit' });
    const dateFormat = new Intl.DateTimeFormat(lang, { weekday: 'long', month: 'long', day: 'numeric' });
    const time = el('time', { className: 'clock-time' });
    const date = el('span', { className: 'clock-date' });
    const root = el('div', { className: 'widget widget-clock' }, [time, date]);

    const tick = () => {
      const now = new Date();
      time.textContent = timeFormat.format(now);
      time.dateTime = now.toISOString();
      date.textContent = dateFormat.format(now);
    };
    tick();
    const timer = setInterval(tick, 15000);
    container.append(root);
    return () => {
      clearInterval(timer);
      root.remove();
    };
  },
};

const PHASES = {
  work: { label: 'Focus', seconds: 25 * 60 },
  break: { label: 'Break', seconds: 5 * 60 },
};

const pomodoro = {
  id: 'pomodoro',
  label: 'Pomodoro timer',
  mount(container) {
    let phase = 'work';
    let remaining = PHASES.work.seconds;
    let endsAt = null; // set while running
    let timer = null;

    const phaseEl = el('span', { className: 'pomodoro-phase' });
    // Visible time is not live: announcing every second would be unusable. Phase changes go to the status region.
    const timeEl = el('span', { className: 'pomodoro-time' });
    const announce = el('span', { className: 'visually-hidden', attrs: { role: 'status' } });
    const toggle = el('button', { className: 'link-button', attrs: { type: 'button' } });
    const reset = el('button', { className: 'link-button', text: 'Reset', attrs: { type: 'button' } });
    const root = el('div', { className: 'widget widget-pomodoro', attrs: { role: 'group', 'aria-label': 'Pomodoro timer' } }, [
      phaseEl,
      timeEl,
      el('span', { className: 'pomodoro-controls' }, [toggle, reset]),
      announce,
    ]);

    const draw = () => {
      phaseEl.textContent = PHASES[phase].label;
      timeEl.textContent = formatTime(remaining);
      toggle.textContent = endsAt ? 'Pause' : 'Start';
    };
    const stop = () => {
      clearInterval(timer);
      timer = null;
      endsAt = null;
    };
    const tick = () => {
      remaining = remainingSeconds(endsAt, Date.now());
      if (remaining === 0) {
        stop();
        phase = phase === 'work' ? 'break' : 'work';
        remaining = PHASES[phase].seconds;
        announce.textContent = `${PHASES[phase].label} time. Press Start when you are ready.`;
      }
      draw();
    };

    toggle.addEventListener('click', () => {
      announce.textContent = '';
      if (endsAt) {
        remaining = remainingSeconds(endsAt, Date.now());
        stop();
      } else {
        endsAt = Date.now() + remaining * 1000;
        timer = setInterval(tick, 250);
      }
      draw();
    });
    reset.addEventListener('click', () => {
      stop();
      phase = 'work';
      remaining = PHASES.work.seconds;
      announce.textContent = '';
      draw();
    });

    draw();
    container.append(root);
    return () => {
      stop();
      root.remove();
    };
  },
};

// Order here is the order they appear in the top bar and in the Customize panel
export const WIDGETS = [clock, pomodoro];
export const WIDGET_IDS = WIDGETS.map((w) => w.id);

// Brings the slot in line with the enabled ids, leaving untouched widgets running (a timer survives toggling another widget)
export const createWidgetHost = (slot) => {
  const mounted = new Map();
  return (enabledIds) => {
    for (const [id, cleanup] of mounted) {
      if (!enabledIds.includes(id)) {
        cleanup();
        mounted.delete(id);
      }
    }
    for (const widget of WIDGETS) {
      if (enabledIds.includes(widget.id) && !mounted.has(widget.id)) mounted.set(widget.id, widget.mount(slot));
    }
    // Keep registry order even when widgets are enabled in a different order
    for (const widget of WIDGETS) {
      const node = slot.querySelector(`.widget-${widget.id}`);
      if (node) slot.append(node);
    }
  };
};
