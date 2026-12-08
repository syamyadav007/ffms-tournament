/* Storage, messages, dialogs and small HTML helpers. */
(function () {
  'use strict';

  const KEY = 'ffms-data';
  const PREVIOUS = 'ffms-data-previous';

  // Every piece of user text goes through esc() before it is put into HTML (prevents XSS).
  const esc = (v) => String(v === null || v === undefined ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

  const Store = {
    state: null,
    saveFailed: false,

    load() {
      let raw = null;
      try { raw = localStorage.getItem(KEY); } catch (e) { this.saveFailed = true; }
      if (!raw) { this.state = this.state || Core.newState(); return; }
      try {
        this.state = Core.parseBackup(raw);
      } catch (e) {
        // Keep the damaged copy so it can be recovered; never silently overwrite it.
        try { localStorage.setItem('ffms-data-damaged-' + Date.now(), raw); } catch (_) { /* storage full */ }
        this.state = Core.newState();
        setTimeout(() => toast('Saved data could not be read (' + e.message + '). A copy was kept. Restore your latest backup in Settings.', 'error', 15000), 0);
      }
    },

    save() {
      this.state.updatedAt = new Date().toISOString();
      try {
        localStorage.setItem(KEY, JSON.stringify(this.state));
        this.saveFailed = false;
      } catch (e) {
        this.saveFailed = true;
        toast('Could not save in this browser. Download a backup from Settings now.', 'error', 15000);
      }
      const el = document.getElementById('save-state');
      if (el) el.textContent = this.saveText();
    },

    saveText() {
      if (this.saveFailed) return 'Not saved: download a backup';
      return 'Saved on this device at ' + new Date(this.state.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    },

    /** Replace all data, keeping the old data so it can be brought back. */
    replace(next) {
      // Demo data is never worth keeping, and must not overwrite a real tournament held for undo.
      if (!this.state.isDemo) {
        try { localStorage.setItem(PREVIOUS, JSON.stringify(this.state)); } catch (e) { /* storage full */ }
      }
      this.state = next;
      this.save();
    },
    hasPrevious() {
      try { return !!localStorage.getItem(PREVIOUS); } catch (e) { return false; }
    },
    previous() { return Core.parseBackup(localStorage.getItem(PREVIOUS)); },
    KEY,
  };

  function toast(message, type, ms) {
    const el = document.createElement('div');
    el.className = 'toast ' + (type || 'success');
    el.setAttribute('role', type === 'error' ? 'alert' : 'status');
    el.textContent = message;
    el.onclick = () => el.remove();
    const box = document.getElementById('toasts');
    box.appendChild(el);
    while (box.children.length > 3) box.firstChild.remove();
    setTimeout(() => el.remove(), ms || 4500);
  }

  /** Modal dialog. Resolves with form values on OK, or null on cancel. */
  function modal({ title, body, ok, danger, validate }) {
    const dlg = document.getElementById('dialog');
    dlg.innerHTML =
      '<form novalidate><h2>' + esc(title) + '</h2><div class="dialog-body">' + (body || '') + '</div>' +
      '<p class="form-error" role="alert"></p><div class="dialog-actions">' +
      '<button type="button" class="btn" data-cancel>Cancel</button>' +
      '<button type="submit" class="btn ' + (danger ? 'danger' : 'primary') + '">' + esc(ok || 'OK') + '</button></div></form>';
    return new Promise((resolve) => {
      const form = dlg.querySelector('form');
      let result = null;
      form.onsubmit = (e) => {
        e.preventDefault();
        const values = Object.fromEntries(new FormData(form));
        const error = validate ? validate(values) : '';
        if (error) { dlg.querySelector('.form-error').textContent = error; return; }
        result = values;
        dlg.close();
      };
      dlg.querySelector('[data-cancel]').onclick = () => dlg.close();
      dlg.onclose = () => resolve(result);
      dlg.showModal();
      // Destructive dialogs start on Cancel so a stray Enter key does nothing.
      const focus = danger ? dlg.querySelector('[data-cancel]') : (form.querySelector('input,select') || form.querySelector('[type=submit]'));
      focus.focus();
    });
  }

  const confirmBox = (title, message, ok, danger) =>
    modal({ title, body: '<p>' + esc(message) + '</p>', ok, danger }).then((r) => r !== null);

  const when = (iso) => {
    if (!iso) return 'Time not set';
    const d = new Date(iso);
    return isNaN(d) ? 'Time not set' : d.toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  };

  const badge = (status) => '<span class="badge ' + status + '">' +
    ({ upcoming: 'Upcoming', live: 'Live', completed: 'Completed' })[status] + '</span>';

  const empty = (text, actionHTML) => '<div class="empty"><p>' + esc(text) + '</p>' + (actionHTML || '') + '</div>';

  const rankPlate = (rank) => '<span class="rank r' + rank + '">' + rank + '</span>';

  /** Horizontal bars. parts: [{value, cls, label}] per item; one scale for the whole chart. */
  function bars(items) {
    const max = Math.max(1, ...items.map((i) => i.parts.reduce((t, p) => t + p.value, 0)));
    return '<div class="bars">' + items.map((item) => {
      const total = item.parts.reduce((t, p) => t + p.value, 0);
      const tip = item.label + ': ' + item.parts.map((p) => p.value + ' ' + p.label).join(', ');
      return '<div class="bar-row" title="' + esc(tip) + '"><span class="bar-label">' + esc(item.label) + '</span>' +
        '<span class="bar-track">' + item.parts.filter((p) => p.value > 0).map((p) =>
          '<span class="bar ' + p.cls + '" style="width:' + (p.value / max * 100) + '%"></span>').join('') +
        '</span><span class="bar-value">' + Math.round(total * 100) / 100 + '</span></div>';
    }).join('') + '</div>';
  }

  window.UI = { esc, Store, toast, modal, confirmBox, when, badge, empty, rankPlate, bars };
})();
