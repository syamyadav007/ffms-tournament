/* Routing, the page frame and every user action. */
(function () {
  'use strict';
  const { esc, Store, toast, modal, confirmBox } = UI;
  const { view, pages, group, currentMatch } = Views;
  const C = Core;

  const NAV = [
    ['dashboard', 'Dashboard'], ['squads', 'Squad Registration'], ['groups', 'Groups'], ['matches', 'Match Management'],
    ['scorecards', 'Match Scorecards'], ['leaderboard', 'Leaderboard'], ['players', 'Player Statistics'], ['settings', 'Settings'],
  ];
  const app = document.getElementById('app');
  const state = () => Store.state;
  const route = () => location.hash.replace(/^#\//, '') || 'dashboard';
  const isPublic = () => route() === 'public';
  let unlocked = false; // PIN entered during this visit

  /* ---------- Rendering ---------- */

  function header() {
    const s = state().settings;
    const t = C.totals(state());
    const item = (label, value) => '<div><dt>' + label + '</dt><dd>' + esc(value) + '</dd></div>';
    return '<header class="hero"><div><h1>' + esc(s.name) + '</h1><p>' + esc(s.subtitle) + '</p></div><dl class="ticker">' +
      item('Status', C.tournamentStatus(state())) + item('Groups', t.groups) + item('Squads', t.squads) +
      item('Matches done', t.completed) + item('Players', t.players) + '</dl></header>';
  }

  function render() {
    const active = document.activeElement;
    const keep = active && active.dataset && active.dataset.searchBox;
    document.title = state().settings.name + (isPublic() ? ' | Live standings' : ' | Tournament Manager');
    document.body.classList.toggle('is-public', isPublic());
    if (isPublic()) {
      app.innerHTML = Views.publicView();
      return;
    }
    const page = pages[route()] ? route() : 'dashboard';
    const g = group();
    app.innerHTML = header() +
      '<div class="shell"><nav aria-label="Main">' + NAV.map(([id, label]) => '<a href="#/' + id + '"' + (id === page ? ' aria-current="page"' : '') + '>' + label + '</a>').join('') +
      '<a class="public-link" href="#/public" target="_blank">Open public display</a></nav><div class="content">' +
      '<div class="toolbar"><label>Group<select id="group-select"' + (state().groups.length ? '' : ' disabled') + '>' + state().groups.map((x) =>
        '<option value="' + x.id + '"' + (g && x.id === g.id ? ' selected' : '') + '>' + esc(x.name) + '</option>').join('') +
      '</select></label><span id="save-state">' + esc(Store.saveText()) + '</span></div>' +
      (state().isDemo ? '<p class="demo-bar">Demo data is loaded. These are not real results. <button class="btn small" data-action="reset-all">Clear demo data</button></p>' : '') +
      '<main>' + pages[page]() + '</main></div></div>';
    applySearch();
    if (page === 'scorecards') showScoreErrors();
    if (keep) {
      const box = app.querySelector('[data-search-box="' + keep + '"]');
      if (box) box.focus();
    }
    const current = app.querySelector('nav [aria-current]');
    if (current && window.innerWidth < 900) current.parentNode.scrollLeft = current.offsetLeft - 16;
  }

  const commit = (message) => { Store.save(); render(); if (message) toast(message); };

  function applySearch() {
    app.querySelectorAll('[data-search-box]').forEach((box) => {
      const q = view[box.dataset.searchBox].trim().toLowerCase();
      app.querySelectorAll('tr[data-search]').forEach((tr) => {
        // A number on its own matches the squad number exactly.
        const text = tr.dataset.search;
        const exactNumber = box.dataset.searchBox === 'squadSearch' && /^\d+$/.test(q);
        tr.hidden = !!q && !(exactNumber ? text.split(' ')[0] === q : text.includes(q));
      });
    });
  }

  /* ---------- PIN ---------- */

  async function hashPin(pin) {
    const data = new TextEncoder().encode('ffms:' + pin);
    if (window.crypto && crypto.subtle) {
      const buf = await crypto.subtle.digest('SHA-256', data);
      return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
    }
    let h = 2166136261;
    for (const b of data) h = Math.imul(h ^ b, 16777619) >>> 0;
    return 'f' + h.toString(16);
  }

  async function allowed() {
    const hash = state().settings.pinHash;
    if (!hash || unlocked) return true;
    const r = await modal({ title: 'Admin PIN', body: '<label>Enter PIN<input type="password" name="pin" autocomplete="off"></label>', ok: 'Unlock' });
    if (!r) return false;
    if (await hashPin(r.pin) !== hash) { toast('Wrong PIN.', 'error'); return false; }
    unlocked = true;
    return true;
  }

  /* ---------- Scorecard entry ---------- */

  // The rows being edited: a draft copy for completed matches, the live rows otherwise.
  const editRows = (m) => m.draft || m.rows;

  function toInt(value, max) {
    if (value === '') return null;
    const n = Number(value);
    return Number.isInteger(n) && n >= 0 && n <= max ? n : null;
  }

  function onScoreInput(input) {
    const m = currentMatch();
    const rows = editRows(m);
    const id = input.dataset.score;
    const field = input.dataset.field;
    const row = rows[id] || (rows[id] = C.emptyRow());
    const value = toInt(input.value, field === 'placement' ? 999 : C.MAX_KILLS);
    const rejected = value === null && (input.value !== '' || input.validity.badInput);
    if (rejected) { input.value = ''; toast('Use a whole number from 0 to ' + C.MAX_KILLS + '.', 'error'); }
    if (field.startsWith('pk')) {
      const hadPlayers = row.playerKills.some((k) => k !== null);
      row.playerKills[Number(field.slice(2))] = value;
      const hasPlayers = row.playerKills.some((k) => k !== null);
      if (hasPlayers) row.kills = row.playerKills.reduce((t, k) => t + (k || 0), 0);
      else if (hadPlayers) row.kills = null;
      const kills = app.querySelector('[data-score="' + id + '"][data-field="kills"]');
      kills.value = row.kills === null ? '' : row.kills;
      kills.readOnly = hasPlayers;
    } else {
      row[field] = value;
    }
    if (!C.hasResult(row)) delete rows[id];
    Store.save();
    refreshScores();
  }

  /** Update the calculated cells in place so typing is never interrupted. */
  function refreshScores() {
    const g = group();
    const m = currentMatch();
    for (const e of C.scorecard(g, m, state().settings, editRows(m))) {
      const tr = app.querySelector('tr[data-row="' + e.squad.id + '"]');
      if (!tr) continue;
      tr.querySelector('[data-cell=rank]').innerHTML = e.rank ? UI.rankPlate(e.rank) : '-';
      tr.querySelector('[data-cell=pp]').textContent = e.placementPoints;
      tr.querySelector('[data-cell=kp]').textContent = e.killPoints;
      tr.querySelector('[data-cell=total]').textContent = e.total;
    }
    showScoreErrors();
  }

  // Shows problems that are already wrong (duplicates, out of range) while typing.
  function showScoreErrors() {
    const g = group();
    const m = g && currentMatch();
    const box = document.getElementById('score-errors');
    if (!m || !box || (m.status === 'completed' && !m.draft)) return;
    const check = C.validateRows(g, editRows(m));
    const errors = check.errors.filter((e) => /used by both|must be/.test(e));
    box.innerHTML = errors.map((e) => '<p>' + esc(e) + '</p>').join('');
    app.querySelectorAll('input[data-field=placement]').forEach((input) => {
      const row = editRows(m)[input.dataset.score];
      const p = row ? row.placement : null;
      const dup = p !== null && Object.values(editRows(m)).filter((r) => r.placement === p).length > 1;
      const bad = dup || (p !== null && (p < 1 || p > C.maxPlacement(g)));
      input.setAttribute('aria-invalid', bad ? 'true' : 'false');
    });
  }

  function quickAdd() {
    const box = document.getElementById('quick');
    const parts = box.value.trim().split(/[\s,]+/).map(Number);
    const g = group();
    const m = currentMatch();
    if (parts.length !== 3 || parts.some((n) => !Number.isInteger(n) || n < 0)) return toast('Type three numbers: squad number, placement, kills.', 'error');
    const [number, placement, kills] = parts;
    const rows = editRows(m);
    const squad = C.matchSquads(g, rows).find((s) => s.number === number);
    if (!squad) return toast('No registered squad has number ' + number + '.', 'error');
    if (placement < 1 || placement > C.maxPlacement(g)) return toast('Placement must be from 1 to ' + C.maxPlacement(g) + '.', 'error');
    if (kills > C.MAX_KILLS) return toast('Kills cannot be more than ' + C.MAX_KILLS + '.', 'error');
    const clash = C.matchSquads(g, rows).find((s) => s.id !== squad.id && rows[s.id] && rows[s.id].placement === placement);
    if (clash) return toast('Placement ' + placement + ' already belongs to ' + C.squadLabel(clash) + '.', 'error');
    const old = rows[squad.id];
    if (old && old.playerKills.some((k) => k !== null) && old.kills !== kills) {
      return toast('This squad has player kills entered. Change the player kills instead.', 'error');
    }
    rows[squad.id] = { placement, kills, playerKills: old ? old.playerKills : [null, null, null, null] };
    commit(C.squadLabel(squad) + ': placement ' + placement + ', ' + kills + ' kills.');
    document.getElementById('quick').focus();
  }

  async function finalise() {
    const g = group();
    const m = currentMatch();
    const rows = editRows(m);
    const check = C.validateRows(g, rows);
    if (check.errors.length) {
      document.getElementById('score-errors').innerHTML = check.errors.map((e) => '<p>' + esc(e) + '</p>').join('');
      return toast('Not saved. Fix the problems listed under the table.', 'error');
    }
    const editing = m.status === 'completed';
    const winner = C.scorecard(g, m, state().settings, rows)[0];
    const r = await modal({
      title: editing ? 'Save changes to ' + m.name + '?' : 'Finalise ' + m.name + '?',
      body: '<p>' + esc(g.name) + '. Top score: <strong>' + esc(C.squadLabel(winner.squad)) + '</strong> with ' + winner.total + ' points.</p>' +
        (check.warnings.length ? '<ul class="warnings">' + check.warnings.map((w) => '<li>' + esc(w) + '</li>').join('') + '</ul>' : '') +
        '<p>The leaderboard updates immediately.</p>',
      ok: editing ? 'Save changes' : 'Finalise results',
    });
    if (!r) return;
    // Blank kills on a squad that played are stored as 0.
    for (const row of Object.values(rows)) if (row.kills === null && C.hasResult(row)) row.kills = 0;
    m.rows = rows;
    m.draft = null;
    m.status = 'completed';
    commit(m.name + ' saved. Leaderboard updated. Download a backup from Settings when you can.');
  }

  /* ---------- Exports ---------- */

  function squadRows(g) {
    return [['Squad No', 'Squad Name', 'Player 1', 'Player 2', 'Player 3', 'Player 4', 'Captain', 'Contact', 'Status']].concat(
      g.squads.slice().sort((a, b) => a.number - b.number).map((s) => [s.number, s.name, ...s.players, s.captain, s.contact,
        C.isComplete(s) ? 'Complete' : C.isRegistered(s) ? 'Incomplete' : 'Empty']));
  }
  function matchRows(g, m) {
    return [['Rank', 'Squad Number', 'Squad Name', 'Placement', 'Kills', 'Placement Points', 'Kill Points', 'Total Points']].concat(
      C.scorecard(g, m, state().settings).map((e) => [e.rank || '', e.squad.number, C.squadLabel(e.squad), e.placement === null ? 'DNP' : e.placement,
        e.kills, e.placementPoints, e.killPoints, e.total]));
  }
  function boardRows(g) {
    const done = C.completedMatches(g);
    return [['Rank', 'Squad', 'Players', 'Matches Played', 'Booyahs', 'Placement Points', 'Total Kills', 'Kill Points', 'Overall Points', ...done.map((m) => m.name + ' Points')]].concat(
      C.leaderboard(g, state().settings).map((e) => [e.rank, C.squadLabel(e.squad), e.squad.players.filter(Boolean).join(', '), e.played, e.booyahs,
        e.placementPoints, e.kills, e.killPoints, e.total, ...e.perMatch.map((s) => (s ? s.total : ''))]));
  }
  function playerRows(g) {
    return [['Player', 'Squad', 'Group', 'Total Kills', 'Matches', 'Average Kills', 'Highest Kills']].concat(
      C.playerStats(g).map((p) => [p.name, C.squadLabel(p.squad), g.name, p.kills === null ? '' : p.kills, p.matches,
        p.average === null ? '' : p.average, p.best === null ? '' : p.best]));
  }
  function exportTable(name, sheets, format) {
    if (format === 'csv') Exporter.csvFile(name, sheets[0].rows);
    else Exporter.xlsxFile(name, sheets);
    toast('Download started.');
  }

  /* ---------- Actions ---------- */

  const findMatch = (id) => group().matches.find((m) => m.id === id);
  const findGroup = (id) => state().groups.find((g) => g.id === id);
  const nameTaken = (name, except) => state().groups.some((g) => g.id !== except && g.name.toLowerCase() === name.toLowerCase());
  const checkGroupName = (except) => (v) => !v.name.trim() ? 'Enter a group name.' : nameTaken(v.name.trim(), except) ? 'Another group already has this name.' : '';

  function nextName(prefix, existing, makeSuffix) {
    for (let i = 0; ; i++) {
      const name = prefix + ' ' + makeSuffix(i);
      if (!existing.includes(name)) return name;
    }
  }

  const matchForm = (name, datetime) =>
    '<label>Match name<input name="name" maxlength="60" value="' + esc(name) + '"></label>' +
    '<label>Date and time (optional)<input name="datetime" type="datetime-local" value="' + esc(datetime) + '"></label>';

  const actions = {
    async 'add-group'() {
      if (state().groups.length >= C.MAX_GROUPS) return toast('The limit is ' + C.MAX_GROUPS + ' groups.', 'error');
      const suggested = nextName('Group', state().groups.map((g) => g.name), (i) => (i < 26 ? String.fromCharCode(65 + i) : i + 1));
      const r = await modal({
        title: 'Add group', ok: 'Add group', validate: checkGroupName(),
        body: '<label>Group name<input name="name" maxlength="60" value="' + esc(suggested) + '"></label>',
      });
      if (!r) return;
      const g = C.newGroup(r.name.trim(), state().settings.squadsPerGroup);
      state().groups.push(g);
      state().activeGroupId = g.id;
      commit(g.name + ' added with ' + g.squads.length + ' squad slots.');
    },
    'select-group'(el) { state().activeGroupId = el.dataset.id; view.matchId = null; commit(); },
    async 'rename-group'(el) {
      const g = findGroup(el.dataset.id);
      const r = await modal({
        title: 'Rename group', ok: 'Rename', validate: checkGroupName(g.id),
        body: '<label>Group name<input name="name" maxlength="60" value="' + esc(g.name) + '"></label>',
      });
      if (!r) return;
      g.name = r.name.trim();
      commit('Group renamed.');
    },
    async 'resize-group'(el) {
      const g = findGroup(el.dataset.id);
      const r = await modal({
        title: 'Squad slots in ' + g.name, ok: 'Update',
        body: '<label>Number of squads<input name="size" type="number" min="1" max="' + C.MAX_SQUADS + '" value="' + g.squads.length + '"></label>' +
          '<p class="hint">Only empty slots are removed. Registered squads stay.</p>',
        validate(v) {
          const n = Number(v.size);
          if (!Number.isInteger(n) || n < 1 || n > C.MAX_SQUADS) return 'Enter a whole number from 1 to ' + C.MAX_SQUADS + '.';
          const used = g.squads.filter((s) => C.isRegistered(s) || g.matches.some((m) => C.hasResult(editRows(m)[s.id]) || C.hasResult(m.rows[s.id]))).length;
          return n < used ? g.name + ' has ' + used + ' squads in use. Remove squads on the registration page first.' : '';
        },
      });
      if (!r) return;
      const size = Number(r.size);
      const inUse = (s) => C.isRegistered(s) || g.matches.some((m) => m.rows[s.id] || (m.draft && m.draft[s.id]));
      for (const s of g.squads.slice().sort((a, b) => b.number - a.number)) {
        if (g.squads.length > size && !inUse(s)) g.squads.splice(g.squads.indexOf(s), 1);
      }
      for (let n = 1; g.squads.length < size && n <= C.MAX_SQUADS; n++) {
        if (!g.squads.some((s) => s.number === n)) g.squads.push(C.newSquad(n));
      }
      commit(g.name + ' now has ' + g.squads.length + ' squad slots.');
    },
    async 'delete-group'(el) {
      const g = findGroup(el.dataset.id);
      if (!(await confirmBox('Delete ' + g.name + '?', 'This permanently removes its ' + g.squads.filter(C.isRegistered).length +
        ' registered squads and ' + g.matches.length + ' matches with their scores.', 'Delete group', true))) return;
      if (!(await allowed())) return;
      state().groups = state().groups.filter((x) => x !== g);
      if (state().activeGroupId === g.id) state().activeGroupId = state().groups.length ? state().groups[0].id : null;
      commit(g.name + ' deleted.');
    },

    'add-squad'() {
      const g = group();
      if (g.squads.length >= C.MAX_SQUADS) return toast('A group can hold at most ' + C.MAX_SQUADS + ' squads.', 'error');
      let n = 1;
      while (g.squads.some((s) => s.number === n)) n++;
      g.squads.push(C.newSquad(n));
      view.squadSearch = '';
      commit('Squad ' + n + ' added.');
      const input = app.querySelector('input[data-field=name][data-squad="' + g.squads[g.squads.length - 1].id + '"]');
      if (input) input.focus();
    },
    async 'remove-squad'(el) {
      const g = group();
      const s = g.squads.find((x) => x.id === el.dataset.id);
      const results = g.matches.filter((m) => m.rows[s.id] || (m.draft && m.draft[s.id])).length;
      if ((C.isRegistered(s) || results) && !(await confirmBox('Remove squad ' + s.number + '?',
        C.squadLabel(s) + ' will be removed from ' + g.name + (results ? ', together with its scores in ' + results + ' match(es).' : '.'), 'Remove squad', true))) return;
      if (results && !(await allowed())) return;
      g.squads.splice(g.squads.indexOf(s), 1);
      for (const m of g.matches) { delete m.rows[s.id]; if (m.draft) delete m.draft[s.id]; }
      commit('Squad removed.');
    },
    'export-squads'(el) { const g = group(); exportTable(g.name + ' squads', [{ name: g.name, rows: squadRows(g) }], el.dataset.format); },

    async 'add-match'() {
      const g = group();
      if (g.matches.length >= C.MAX_MATCHES) return toast('A group can hold at most ' + C.MAX_MATCHES + ' matches.', 'error');
      const suggested = nextName('Match', g.matches.map((m) => m.name), (i) => i + 1);
      const r = await modal({ title: 'Add match to ' + g.name, ok: 'Add match', body: matchForm(suggested, ''), validate: (v) => (v.name.trim() ? '' : 'Enter a match name.') });
      if (!r) return;
      const m = C.newMatch(r.name.trim());
      m.datetime = r.datetime;
      g.matches.push(m);
      view.matchId = m.id;
      commit(m.name + ' added.');
    },
    async 'edit-match'(el) {
      const m = findMatch(el.dataset.id);
      const r = await modal({ title: 'Edit match', ok: 'Save match', body: matchForm(m.name, m.datetime), validate: (v) => (v.name.trim() ? '' : 'Enter a match name.') });
      if (!r) return;
      m.name = r.name.trim();
      m.datetime = r.datetime;
      commit('Match updated.');
    },
    async 'delete-match'(el) {
      const m = findMatch(el.dataset.id);
      if (!(await confirmBox('Delete ' + m.name + '?', 'Its scorecard is permanently removed from the leaderboard.', 'Delete match', true))) return;
      if (m.status === 'completed' && !(await allowed())) return;
      const g = group();
      g.matches.splice(g.matches.indexOf(m), 1);
      commit('Match deleted.');
    },
    'match-status'(el) { const m = findMatch(el.dataset.id); m.status = el.dataset.status; commit(m.name + ' is now ' + m.status + '.'); },
    async 'reopen-match'(el) {
      const m = findMatch(el.dataset.id);
      if (!(await confirmBox('Reopen ' + m.name + '?', 'It leaves the leaderboard until you finalise it again. Scores are kept.', 'Reopen match', true))) return;
      if (!(await allowed())) return;
      if (m.draft) { m.rows = m.draft; m.draft = null; }
      m.status = 'live';
      commit(m.name + ' reopened.');
    },
    'open-match'(el) {
      view.matchId = el.dataset.id;
      if (route() === 'scorecards') render(); else location.hash = '#/scorecards';
    },

    'save-draft'() { commit('Draft saved.'); },
    finalise,
    async 'edit-results'() {
      if (!(await allowed())) return;
      const m = currentMatch();
      m.draft = JSON.parse(JSON.stringify(m.rows));
      commit();
    },
    'cancel-edit'() { currentMatch().draft = null; commit('Changes discarded.'); },
    'quick-add': quickAdd,
    'toggle-players'(el) { view.playerEntry = el.checked; render(); },
    'export-match'(el) {
      const g = group();
      const m = currentMatch();
      exportTable(g.name + ' ' + m.name, [{ name: m.name, rows: matchRows(g, m) }], el.dataset.format);
      if (m.status !== 'completed' || m.draft) toast('This export shows the last saved scores' + (m.draft ? ', not your unsaved edits.' : ' (draft).'), 'info');
    },
    print() { window.print(); },

    sort(el) {
      const key = el.dataset.key;
      if (view.sort.key === key) view.sort.dir *= -1;
      else view.sort = { key, dir: key === 'rank' || key === 'name' ? 1 : -1 };
      render();
    },
    expand(el) { view.expanded = view.expanded === el.dataset.id ? null : el.dataset.id; render(); },
    'export-board'(el) {
      const g = group();
      const sheets = [{ name: 'Leaderboard', rows: boardRows(g) }].concat(C.completedMatches(g).map((m) => ({ name: m.name, rows: matchRows(g, m) })));
      exportTable(g.name + ' leaderboard', sheets, el.dataset.format);
    },
    'export-players'(el) { const g = group(); exportTable(g.name + ' players', [{ name: 'Players', rows: playerRows(g) }], el.dataset.format); },

    'default-scoring'() {
      const form = document.getElementById('settings-form');
      const d = C.defaultSettings();
      form.elements.pointsPerKill.value = d.pointsPerKill;
      form.querySelectorAll('.placement-grid input').forEach((input, i) => { input.value = d.placementPoints[i] || 0; });
      form.elements.tie0.value = d.tiebreakers[0];
      form.elements.tie1.value = d.tiebreakers[1];
      toast('Default values filled in. Press Save settings to apply them.', 'info');
    },
    backup() {
      const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
      Exporter.jsonFile('ffms-backup-' + stamp, state());
      toast('Backup downloaded.');
    },
    async 'undo-replace'() {
      if (!(await confirmBox('Undo last restore or reset?', 'The data from just before it comes back and replaces what is here now.', 'Bring it back', true))) return;
      try {
        Store.replace(Store.previous());
        render();
        toast('Previous data restored.');
      } catch (e) { toast('Could not restore: ' + e.message, 'error'); }
    },
    async 'set-pin'() {
      if (state().settings.pinHash) { unlocked = false; if (!(await allowed())) return; }
      const r = await modal({
        title: 'Admin PIN', ok: 'Save PIN',
        body: '<label>New PIN (4 to 12 characters, blank to remove)<input type="password" name="pin" autocomplete="new-password" maxlength="12"></label>' +
          '<label>Repeat PIN<input type="password" name="again" autocomplete="new-password" maxlength="12"></label>',
        validate: (v) => (v.pin !== v.again ? 'The two PINs do not match.' : v.pin && v.pin.length < 4 ? 'Use at least 4 characters.' : ''),
      });
      if (!r) return;
      state().settings.pinHash = r.pin ? await hashPin(r.pin) : '';
      unlocked = false;
      commit(r.pin ? 'PIN set.' : 'PIN removed.');
    },
    async 'reset-match'() {
      const [gid, mid] = document.getElementById('reset-match').value.split('|');
      const g = findGroup(gid);
      const m = g.matches.find((x) => x.id === mid);
      if (!(await confirmBox('Reset ' + g.name + ', ' + m.name + '?', 'All placements and kills in this match are erased and it returns to Upcoming.', 'Reset scorecard', true))) return;
      if (!(await allowed())) return;
      m.rows = {};
      m.draft = null;
      m.status = 'upcoming';
      commit('Scorecard reset.');
    },
    async 'load-demo'() {
      const t = C.totals(state());
      if ((t.squads || t.matches) && !state().isDemo) {
        if (!(await confirmBox('Replace your data with demo data?', 'Download a backup first. Your current tournament will be replaced.', 'Load demo data', true))) return;
        if (!(await allowed())) return;
      }
      const demo = C.demoState();
      demo.settings = state().settings;
      Store.replace(demo);
      view.matchId = null;
      render();
      toast('Demo data loaded.');
    },
    async 'reset-all'() {
      const demo = state().isDemo;
      if (!(await confirmBox(demo ? 'Clear demo data?' : 'Erase all tournament data?',
        demo ? 'You will get an empty tournament.' : 'All groups, squads, matches and settings are removed. Download a backup first.', demo ? 'Clear' : 'Erase everything', true))) return;
      if (!demo && !(await allowed())) return;
      const next = C.newState();
      if (demo) next.settings = state().settings;
      Store.replace(next);
      view.matchId = null;
      render();
      toast('Tournament data cleared.');
    },

    'public-group'(el) { view.publicGroup = el.dataset.id; render(); },
    fullscreen() {
      if (document.fullscreenElement) document.exitFullscreen();
      else document.documentElement.requestFullscreen().catch(() => toast('Full screen is not available here. Press F11 instead.', 'info'));
    },
  };

  /* ---------- Events ---------- */

  app.addEventListener('click', (e) => {
    const el = e.target.closest('[data-action]');
    if (el && actions[el.dataset.action]) actions[el.dataset.action](el);
  });

  app.addEventListener('input', (e) => {
    const t = e.target;
    if (t.dataset.score) onScoreInput(t);
    else if (t.dataset.searchBox) { view[t.dataset.searchBox] = t.value; applySearch(); }
    else if (t.dataset.squad && t.dataset.field !== 'number') {
      const g = group();
      const s = g.squads.find((x) => x.id === t.dataset.squad);
      const f = t.dataset.field;
      if (/^p\d$/.test(f)) s.players[Number(f[1])] = t.value;
      else s[f] = t.value;
      Store.save();
      const tr = t.closest('tr');
      tr.querySelector('[data-status]').innerHTML = Views.squadStatus(s);
      tr.dataset.search = (s.number + ' ' + s.name).toLowerCase();
      document.getElementById('reg-progress').innerHTML = Views.registrationProgress(g);
      app.querySelector('.hero').outerHTML = header();
    }
  });

  app.addEventListener('change', (e) => {
    const t = e.target;
    if (t.id === 'group-select') {
      state().activeGroupId = t.value;
      view.matchId = null;
      view.expanded = null;
      view.squadSearch = view.boardSearch = view.playerSearch = '';
      commit();
    } else if (t.dataset.squad && t.dataset.field === 'number') {
      const g = group();
      const s = g.squads.find((x) => x.id === t.dataset.squad);
      const n = Number(t.value);
      let error = '';
      if (!Number.isInteger(n) || n < 1 || n > C.MAX_SQUADS) error = 'Squad number must be from 1 to ' + C.MAX_SQUADS + '.';
      else if (g.squads.some((x) => x !== s && x.number === n)) error = 'Squad number ' + n + ' is already used in ' + g.name + '.';
      if (error) { t.value = s.number; return toast(error, 'error'); }
      s.number = n;
      Store.save();
      t.closest('tr').dataset.search = (s.number + ' ' + s.name).toLowerCase();
      toast('Squad number updated.');
    } else if (t.id === 'import-file') {
      importFile(t);
    }
  });

  async function importFile(input) {
    const file = input.files[0];
    input.value = '';
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) return toast('File is too large to be a tournament backup.', 'error');
    let next;
    try { next = C.parseBackup(await file.text()); } catch (e) { return toast('Backup not restored. ' + e.message, 'error', 9000); }
    const t = C.totals(next);
    if (!(await confirmBox('Restore this backup?', 'It has ' + t.groups + ' group(s), ' + t.squads + ' squad(s) and ' + t.completed +
      ' completed match(es), saved ' + new Date(next.updatedAt).toLocaleString() + '. It replaces the current data.', 'Restore backup', true))) return;
    if (!(await allowed())) return;
    Store.replace(next);
    view.matchId = null;
    unlocked = false;
    render();
    toast('Backup restored.');
  }

  app.addEventListener('submit', async (e) => {
    if (e.target.id !== 'settings-form') return;
    e.preventDefault();
    const f = e.target.elements;
    const valid = (v) => v !== '' && Number.isFinite(Number(v)) && Number(v) >= 0 && Number(v) <= 1000;
    const points = Array.from(e.target.querySelectorAll('.placement-grid input'), (i) => i.value);
    const size = Number(f.squadsPerGroup.value);
    if (!f.name.value.trim()) return toast('Tournament name cannot be empty.', 'error');
    if (!valid(f.pointsPerKill.value) || !points.every(valid)) return toast('Points must be numbers from 0 to 1000.', 'error');
    if (!Number.isInteger(size) || size < 1 || size > C.MAX_SQUADS) return toast('Squads per group must be from 1 to ' + C.MAX_SQUADS + '.', 'error');
    const s = state().settings;
    const next = {
      name: f.name.value.trim(), subtitle: f.subtitle.value.trim(), description: f.description.value.trim(), status: f.status.value,
      pointsPerKill: Number(f.pointsPerKill.value), placementPoints: points.map(Number), squadsPerGroup: size,
      tiebreakers: [f.tie0.value, f.tie1.value],
    };
    const scoringChanged = JSON.stringify([s.pointsPerKill, s.placementPoints, s.tiebreakers]) !==
      JSON.stringify([next.pointsPerKill, next.placementPoints, next.tiebreakers]);
    if (scoringChanged && C.totals(state()).completed) {
      if (!(await confirmBox('Recalculate completed matches?', 'The new scoring rules apply to every completed match. Ranks may change.', 'Apply new rules', true))) return;
      if (!(await allowed())) return;
    }
    Object.assign(s, next);
    commit('Settings saved.');
  });

  app.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    const t = e.target;
    if (t.id === 'quick') { e.preventDefault(); quickAdd(); return; }
    if (t.dataset.score || t.dataset.squad) {
      e.preventDefault();
      const inputs = Array.from(app.querySelectorAll('input[data-field="' + t.dataset.field + '"]')).filter((i) => !i.closest('tr[hidden]'));
      const next = inputs[inputs.indexOf(t) + (e.shiftKey ? -1 : 1)];
      if (next) { next.focus(); next.select(); }
    }
  });

  // Mouse wheel must not silently change a score.
  app.addEventListener('wheel', () => {
    if (document.activeElement && document.activeElement.type === 'number') document.activeElement.blur();
  }, { passive: true });

  window.addEventListener('hashchange', () => { render(); window.scrollTo(0, 0); });

  // Another tab on this device saved: reload so the public display stays current.
  window.addEventListener('storage', (e) => {
    if (e.key !== Store.KEY) return;
    Store.load();
    render();
  });

  Store.load();
  render();
})();
