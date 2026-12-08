/* Page rendering. Each view returns an HTML string; actions are handled in app.js. */
(function () {
  'use strict';
  const { esc, Store, when, badge, empty, rankPlate, bars } = UI;
  const C = Core;

  // Screen-only choices (search text, sort order...). Not saved.
  const view = {
    squadSearch: '', boardSearch: '', playerSearch: '', sort: { key: 'rank', dir: 1 },
    matchId: null, expanded: null, playerEntry: false, publicGroup: null, settingsMatch: '',
  };

  const state = () => Store.state;
  const group = () => state().groups.find((g) => g.id === state().activeGroupId) || null;
  const link = (route, text, cls) => '<a class="' + (cls || 'btn') + '" href="#/' + route + '">' + esc(text) + '</a>';
  const noGroup = () => empty('There are no groups yet. Create one to start.', link('groups', 'Go to Groups', 'btn primary'));

  const head = (title, sub, actions) =>
    '<div class="page-head"><div><h2>' + esc(title) + '</h2>' + (sub ? '<p>' + esc(sub) + '</p>' : '') + '</div>' +
    (actions ? '<div class="actions">' + actions + '</div>' : '') + '</div>';

  const stat = (label, value, note, cls) =>
    '<div class="stat ' + (cls || '') + '"><span class="stat-label">' + esc(label) + '</span><strong>' + esc(value) + '</strong>' +
    (note ? '<span class="stat-note">' + esc(note) + '</span>' : '') + '</div>';

  /* ---------- Dashboard ---------- */

  function highlights(g) {
    const board = C.leaderboard(g, state().settings);
    const done = C.completedMatches(g);
    const played = board.filter((e) => e.played);
    if (!played.length) return null;
    const topKills = played.slice().sort((a, b) => b.kills - a.kills || a.rank - b.rank)[0];
    const topBooyah = played.slice().sort((a, b) => b.booyahs - a.booyahs || a.rank - b.rank)[0];
    let record = null;
    played.forEach((e) => e.perMatch.forEach((s, i) => {
      if (s && (!record || s.kills > record.kills)) record = { kills: s.kills, squad: e.squad, match: done[i].name };
    }));
    return { board, leader: board[0], topKills, topBooyah, record };
  }

  function recentResults(g, limit) {
    const done = C.completedMatches(g)
      .map((m, i) => ({ m, i }))
      .sort((a, b) => (b.m.datetime || '').localeCompare(a.m.datetime || '') || b.i - a.i)
      .slice(0, limit);
    if (!done.length) return empty('No completed matches yet.');
    return '<ul class="results">' + done.map(({ m }) => {
      const top = C.scorecard(g, m, state().settings).filter((e) => e.played).slice(0, 3);
      return '<li><div class="result-head"><strong>' + esc(m.name) + '</strong><span>' + esc(when(m.datetime)) + '</span></div><ol>' +
        top.map((e) => '<li>' + rankPlate(e.rank) + '<span class="grow">' + esc(C.squadLabel(e.squad)) + '</span><span>' +
          e.kills + ' kills</span><b>' + e.total + ' pts</b></li>').join('') + '</ol></li>';
    }).join('') + '</ul>';
  }

  function miniBoard(board, limit) {
    return '<div class="table-wrap"><table><thead><tr><th>Rank</th><th>Squad</th><th class="num">Matches</th>' +
      '<th class="num">Booyahs</th><th class="num">Kills</th><th class="num">Points</th></tr></thead><tbody>' +
      board.slice(0, limit || board.length).map((e) => '<tr class="' + (e.played && e.rank <= 3 ? 'top top' + e.rank : '') + '"><td>' + rankPlate(e.rank) +
        '</td><td class="name">' + esc(C.squadLabel(e.squad)) + '</td><td class="num">' + e.played + '</td><td class="num">' + e.booyahs +
        '</td><td class="num">' + e.kills + '</td><td class="num strong">' + e.total + '</td></tr>').join('') +
      '</tbody></table></div>';
  }

  function pointsChart(board) {
    const top = board.filter((e) => e.played).slice(0, 8);
    if (!top.length) return empty('The chart appears after the first completed match.');
    return '<div class="legend"><span><i class="sw placement"></i>Placement points</span><span><i class="sw kill"></i>Kill points</span></div>' +
      bars(top.map((e) => ({
        label: C.squadLabel(e.squad),
        parts: [{ value: e.placementPoints, cls: 'placement', label: 'placement pts' }, { value: e.killPoints, cls: 'kill', label: 'kill pts' }],
      })));
  }

  function leaderBanner(h) {
    if (!h) return '<div class="leader waiting"><div><span class="leader-label">Current leader</span><h3>No results yet</h3></div></div>';
    const e = h.leader;
    return '<div class="leader"><span class="leader-rank">1</span><div class="grow"><span class="leader-label">Current leader</span><h3>' +
      esc(C.squadLabel(e.squad)) + '</h3></div><dl><div><dt>Points</dt><dd>' + e.total + '</dd></div><div><dt>Kills</dt><dd>' + e.kills +
      '</dd></div><div><dt>Booyahs</dt><dd>' + e.booyahs + '</dd></div></dl></div>';
  }

  function dashboard() {
    const t = C.totals(state());
    const g = group();
    let html = head('Dashboard', 'Counts cover the whole tournament. Standings cover the selected group only.');
    html += '<div class="stats">' + stat('Registered squads', t.squads) + stat('Groups', t.groups) +
      stat('Matches completed', t.completed, t.matches + ' scheduled') + stat('Players registered', t.players) + '</div>';
    if (!g) return html + noGroup();
    if (!t.squads && !t.completed) {
      html += '<div class="panel start"><h3>Get started</h3><ol><li>' + link('squads', 'Register squads', 'text') + ' for ' + esc(g.name) +
        '.</li><li>' + link('matches', 'Create a match', 'text') + '.</li><li>' + link('scorecards', 'Enter the scorecard', 'text') +
        ' and finalise it.</li></ol><button class="btn" data-action="load-demo">Try it with demo data</button></div>';
    }
    const h = highlights(g);
    html += '<h3 class="section">' + esc(g.name) + ' standings</h3>' + leaderBanner(h);
    html += '<div class="stats three">' +
      stat('Most kills by a squad', h ? h.topKills.kills : '-', h ? C.squadLabel(h.topKills.squad) : 'No results yet') +
      stat('Most Booyahs', h ? h.topBooyah.booyahs : '-', h && h.topBooyah.booyahs ? C.squadLabel(h.topBooyah.squad) : 'No Booyahs yet') +
      stat('Single match kill record', h ? h.record.kills : '-', h ? C.squadLabel(h.record.squad) + ' in ' + h.record.match : 'No results yet') + '</div>';
    const board = h ? h.board : C.leaderboard(g, state().settings);
    html += '<div class="columns"><section class="panel"><h3>Points by squad</h3>' + pointsChart(board) + '</section>' +
      '<section class="panel"><h3>Recent results</h3>' + recentResults(g, 3) + '</section></div>';
    html += '<section class="panel"><div class="panel-head"><h3>Latest leaderboard</h3>' + link('leaderboard', 'Full leaderboard') + '</div>' +
      (board.length ? miniBoard(board, 6) : empty('Register squads to see the leaderboard.')) + '</section>';
    return html;
  }

  /* ---------- Squad registration ---------- */

  const squadStatus = (s) => C.isComplete(s) ? '<span class="badge completed">Complete</span>'
    : C.isRegistered(s) ? '<span class="badge partial">Incomplete</span>' : '<span class="badge upcoming">Empty</span>';

  function registrationProgress(g) {
    const done = g.squads.filter(C.isComplete).length;
    return '<div class="progress"><span style="width:' + (g.squads.length ? done / g.squads.length * 100 : 0) + '%"></span></div>' +
      '<p>' + done + ' of ' + g.squads.length + ' squads complete (name and 4 players)</p>';
  }

  function squads() {
    const g = group();
    if (!g) return head('Squad Registration') + noGroup();
    const input = (s, field, value, label, extra) =>
      '<input data-squad="' + s.id + '" data-field="' + field + '" value="' + esc(value) + '" aria-label="' + esc(label + ', squad ' + s.number) +
      '" maxlength="100" ' + (extra || '') + '>';
    const rows = g.squads.slice().sort((a, b) => a.number - b.number).map((s) =>
      '<tr data-row="' + s.id + '" data-search="' + esc((s.number + ' ' + s.name).toLowerCase()) + '">' +
      '<td><input class="short" type="number" min="1" max="' + C.MAX_SQUADS + '" data-squad="' + s.id + '" data-field="number" value="' + s.number + '" aria-label="Squad number"></td>' +
      '<td>' + input(s, 'name', s.name, 'Squad name', 'placeholder="Squad name"') + '</td>' +
      [0, 1, 2, 3].map((i) => '<td>' + input(s, 'p' + i, s.players[i], 'Player ' + (i + 1), 'placeholder="Player ' + (i + 1) + '"') + '</td>').join('') +
      '<td>' + input(s, 'captain', s.captain, 'Captain', 'placeholder="Optional"') + '</td>' +
      '<td>' + input(s, 'contact', s.contact, 'Contact', 'placeholder="Optional"') + '</td>' +
      '<td data-status>' + squadStatus(s) + '</td>' +
      '<td><button class="btn small danger-text" data-action="remove-squad" data-id="' + s.id + '">Remove</button></td></tr>').join('');
    return head('Squad Registration', g.name + '. Changes save as you type.',
      '<button class="btn primary" data-action="add-squad">Add squad</button>' +
      '<button class="btn" data-action="export-squads" data-format="csv">Export CSV</button>' +
      '<button class="btn" data-action="export-squads" data-format="xlsx">Export Excel</button>') +
      '<div class="panel" id="reg-progress">' + registrationProgress(g) + '</div>' +
      '<input type="search" class="search" data-search-box="squadSearch" value="' + esc(view.squadSearch) + '" placeholder="Search by squad name or number" aria-label="Search squads">' +
      (g.squads.length ? '<div class="table-wrap"><table class="edit" id="squad-table"><thead><tr><th>No.</th><th>Squad name</th><th>Player 1</th><th>Player 2</th>' +
        '<th>Player 3</th><th>Player 4</th><th>Captain</th><th>Contact</th><th>Status</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>'
        : empty('This group has no squads. Use Add squad.'));
  }

  /* ---------- Groups ---------- */

  function groups() {
    const cards = state().groups.map((g) => {
      const active = g.id === state().activeGroupId;
      const board = C.leaderboard(g, state().settings);
      const leader = board.find((e) => e.played);
      return '<article class="panel group-card' + (active ? ' active' : '') + '"><div class="panel-head"><h3>' + esc(g.name) + '</h3>' +
        (active ? '<span class="badge selected">Selected</span>' : '') + '</div><dl>' +
        '<div><dt>Squad slots</dt><dd>' + g.squads.length + '</dd></div><div><dt>Registered</dt><dd>' + g.squads.filter(C.isRegistered).length + '</dd></div>' +
        '<div><dt>Matches done</dt><dd>' + C.completedMatches(g).length + ' / ' + g.matches.length + '</dd></div></dl>' +
        '<p>' + (leader ? 'Leader: ' + esc(C.squadLabel(leader.squad)) + ' (' + leader.total + ' pts)' : 'No results yet') + '</p><div class="actions">' +
        (active ? '' : '<button class="btn primary" data-action="select-group" data-id="' + g.id + '">Select</button>') +
        '<button class="btn" data-action="rename-group" data-id="' + g.id + '">Rename</button>' +
        '<button class="btn" data-action="resize-group" data-id="' + g.id + '">Squad slots</button>' +
        '<button class="btn danger-text" data-action="delete-group" data-id="' + g.id + '">Delete</button></div></article>';
    }).join('');
    return head('Groups', 'Each group keeps its own squads, matches, scorecards and leaderboard.',
      '<button class="btn primary" data-action="add-group">Add group</button>') +
      (cards ? '<div class="cards">' + cards + '</div>' : empty('There are no groups. Add one to start.'));
  }

  /* ---------- Matches ---------- */

  function matches() {
    const g = group();
    if (!g) return head('Match Management') + noGroup();
    const rows = g.matches.map((m) => '<tr><td class="name">' + esc(m.name) + '</td><td>' + esc(when(m.datetime)) + '</td><td>' + badge(m.status) +
      (m.draft ? ' <span class="badge partial">Unsaved edits</span>' : '') + '</td><td class="actions">' +
      '<button class="btn small primary" data-action="open-match" data-id="' + m.id + '">Scorecard</button>' +
      (m.status === 'upcoming' ? '<button class="btn small" data-action="match-status" data-id="' + m.id + '" data-status="live">Start (set Live)</button>' : '') +
      (m.status === 'live' ? '<button class="btn small" data-action="match-status" data-id="' + m.id + '" data-status="upcoming">Set Upcoming</button>' : '') +
      (m.status === 'completed' ? '<button class="btn small" data-action="reopen-match" data-id="' + m.id + '">Reopen</button>' : '') +
      '<button class="btn small" data-action="edit-match" data-id="' + m.id + '">Edit</button>' +
      '<button class="btn small danger-text" data-action="delete-match" data-id="' + m.id + '">Delete</button></td></tr>').join('');
    return head('Match Management', g.name + ': ' + C.completedMatches(g).length + ' of ' + g.matches.length + ' matches completed.',
      '<button class="btn primary" data-action="add-match">Add match</button>') +
      (rows ? '<div class="table-wrap"><table><thead><tr><th>Match</th><th>Date and time</th><th>Status</th><th>Actions</th></tr></thead><tbody>' + rows + '</tbody></table></div>'
        : empty('No matches in this group yet.', '<button class="btn primary" data-action="add-match">Add Match 1</button>'));
  }

  /* ---------- Scorecards ---------- */

  function currentMatch() {
    const g = group();
    if (!g || !g.matches.length) return null;
    return g.matches.find((m) => m.id === view.matchId) ||
      g.matches.find((m) => m.status === 'live') ||
      g.matches.find((m) => m.status !== 'completed') || g.matches[g.matches.length - 1];
  }

  function scorecards() {
    const g = group();
    if (!g) return head('Match Scorecards') + noGroup();
    const m = currentMatch();
    if (!m) return head('Match Scorecards', g.name) + empty('Create a match before entering scores.', link('matches', 'Go to Match Management', 'btn primary'));
    view.matchId = m.id;
    const settings = state().settings;
    const editing = m.status !== 'completed' || !!m.draft;
    const rows = m.draft || m.rows;
    const tabs = '<div class="tabs" role="tablist">' + g.matches.map((x) =>
      '<button role="tab" aria-selected="' + (x.id === m.id) + '" data-action="open-match" data-id="' + x.id + '">' + esc(x.name) +
      '<i class="dot ' + x.status + '" title="' + x.status + '"></i></button>').join('') + '</div>';
    let actions = '';
    if (editing && m.status === 'completed') {
      actions = '<button class="btn primary" data-action="finalise">Save changes</button><button class="btn" data-action="cancel-edit">Cancel</button>';
    } else if (editing) {
      actions = '<button class="btn" data-action="save-draft">Save draft</button><button class="btn primary" data-action="finalise">Finalise results</button>';
    } else {
      actions = '<button class="btn primary" data-action="edit-results">Edit results</button>';
    }
    actions += '<button class="btn" data-action="export-match" data-format="csv">CSV</button>' +
      '<button class="btn" data-action="export-match" data-format="xlsx">Excel</button>' +
      '<button class="btn" data-action="print">Print / PDF</button>';
    const card = C.scorecard(g, m, settings, rows);
    let html = head('Match Scorecards', g.name, '') + tabs +
      '<div class="match-bar"><div><h3>' + esc(m.name) + '</h3><span>' + esc(g.name) + ', ' + esc(when(m.datetime)) + '</span> ' + badge(m.status) +
      '</div><div class="actions">' + actions + '</div></div>';
    if (!card.length) return html + empty('No squads are registered in ' + g.name + '.', link('squads', 'Register squads', 'btn primary'));

    if (editing) {
      html += '<p class="hint no-print">' + (m.status === 'completed'
        ? 'You are editing a finalised match. The leaderboard changes only when you press Save changes.'
        : 'Entries save automatically as a draft. The leaderboard updates when you finalise. Press Enter to move down a column.') + '</p>' +
        '<div class="quick no-print"><label for="quick">Quick entry</label>' +
        '<input id="quick" placeholder="Squad no, placement, kills   e.g.  7 1 9" autocomplete="off" inputmode="numeric">' +
        '<button class="btn" data-action="quick-add">Add</button>' +
        '<label class="check"><input type="checkbox" data-action="toggle-players"' + (view.playerEntry ? ' checked' : '') + '> Enter kills for each player</label></div>';
    }

    // While typing, rows stay in squad-number order so the table never jumps under the cursor.
    const list = editing ? card.slice().sort((a, b) => a.squad.number - b.squad.number) : card;
    const showPlayers = view.playerEntry;
    const field = (e, name, value, max, label, extra) =>
      '<input class="score" type="number" inputmode="numeric" min="' + (name === 'placement' ? 1 : 0) + '" max="' + max + '" step="1" data-score="' + e.squad.id +
      '" data-field="' + name + '" value="' + (value === null ? '' : value) + '" aria-label="' + esc(label + ' for ' + C.squadLabel(e.squad)) + '" ' + (extra || '') + '>';
    const body = list.map((e) => {
      const hasPK = e.row.playerKills.some((k) => k !== null);
      const main = '<tr data-row="' + e.squad.id + '" class="' + (!editing && e.rank && e.rank <= 3 ? 'top top' + e.rank : '') + '">' +
        '<td data-cell="rank">' + (e.rank ? rankPlate(e.rank) : '-') + '</td><td class="num">' + e.squad.number + '</td>' +
        '<td class="name">' + esc(C.squadLabel(e.squad)) + '</td>' +
        '<td class="num">' + (editing ? field(e, 'placement', e.row.placement, C.maxPlacement(g), 'Placement') : (e.placement === null ? 'DNP' : e.placement)) + '</td>' +
        '<td class="num">' + (editing ? field(e, 'kills', e.row.kills, C.MAX_KILLS, 'Kills', hasPK ? 'readonly title="Added up from player kills"' : '') : (e.played ? e.kills : '-')) + '</td>' +
        '<td class="num" data-cell="pp">' + e.placementPoints + '</td><td class="num" data-cell="kp">' + e.killPoints + '</td>' +
        '<td class="num strong" data-cell="total">' + e.total + '</td></tr>';
      if (!showPlayers || (!editing && !hasPK)) return main;
      return main + '<tr class="players-row"><td></td><td></td><td colspan="6"><div class="player-kills">' + e.squad.players.map((p, i) =>
        '<label><span>' + esc(p.trim() || 'Player ' + (i + 1)) + '</span>' + (editing
          ? field(e, 'pk' + i, e.row.playerKills[i], C.MAX_KILLS, 'Kills by player ' + (i + 1), p.trim() || e.row.playerKills[i] !== null ? '' : 'disabled')
          : '<b>' + (e.row.playerKills[i] === null ? '-' : e.row.playerKills[i]) + '</b>') + '</label>').join('') + '</div></td></tr>';
    }).join('');
    html += (editing && showPlayers ? '<p class="hint no-print">Leave a player blank if they did not play. Type 0 if they played without a kill.</p>' : '') +
      (!editing ? '<label class="check no-print"><input type="checkbox" data-action="toggle-players"' + (showPlayers ? ' checked' : '') + '> Show player kills</label>' : '') +
      '<div class="table-wrap"><table class="scorecard"><thead><tr><th>Rank</th><th class="num">Squad no.</th><th>Squad name</th><th class="num">Placement</th>' +
      '<th class="num">Kills</th><th class="num">Placement pts</th><th class="num">Kill pts</th><th class="num">Total pts</th></tr></thead><tbody>' + body + '</tbody></table></div>' +
      '<div class="errors" id="score-errors" role="alert"></div>' +
      '<p class="formula">Total = placement points + (kills x ' + settings.pointsPerKill + ')</p>';
    return html;
  }

  /* ---------- Leaderboard ---------- */

  const COLUMNS = [
    ['rank', 'Rank'], ['name', 'Squad'], ['players', 'Players'], ['played', 'Matches'], ['booyahs', 'Booyahs'],
    ['placementPoints', 'Placement pts'], ['kills', 'Kills'], ['killPoints', 'Kill pts'], ['total', 'Overall pts'],
  ];

  function sortedBoard(board) {
    const { key, dir } = view.sort;
    const val = (e) => key === 'name' ? C.squadLabel(e.squad).toLowerCase() : e[key];
    return board.slice().sort((a, b) => {
      const x = val(a); const y = val(b);
      return (typeof x === 'string' ? x.localeCompare(y) : x - y) * dir || a.rank - b.rank;
    });
  }

  function leaderboard() {
    const g = group();
    if (!g) return head('Overall Leaderboard') + noGroup();
    const settings = state().settings;
    const board = C.leaderboard(g, settings);
    const done = C.completedMatches(g);
    const ties = settings.tiebreakers.filter((k) => k !== 'none').map((k) => C.TIEBREAKERS[k].toLowerCase());
    const html = head('Overall Leaderboard', g.name + ': ' + done.length + ' completed match' + (done.length === 1 ? '' : 'es') +
      '. Ranked by overall points' + (ties.length ? ', then ' + ties.join(', then ') : '') + '.',
      '<button class="btn" data-action="export-board" data-format="csv">CSV</button>' +
      '<button class="btn" data-action="export-board" data-format="xlsx">Excel</button>' +
      '<button class="btn" data-action="print">Print / PDF</button>');
    if (!board.length) return html + empty('Register squads to see the leaderboard.', link('squads', 'Register squads', 'btn primary'));
    const th = (key, label, cls) => {
      const sorted = view.sort.key === key;
      return '<th class="' + (cls || '') + '"' + (sorted ? ' aria-sort="' + (view.sort.dir === 1 ? 'ascending' : 'descending') + '"' : '') + '>' +
        (key === 'players' ? label : '<button data-action="sort" data-key="' + key + '">' + label + (sorted ? (view.sort.dir === 1 ? ' ▲' : ' ▼') : '') + '</button>') + '</th>';
    };
    const body = sortedBoard(board).map((e) => {
      const players = e.squad.players.filter((p) => p.trim()).join(', ');
      const open = view.expanded === e.squad.id;
      let row = '<tr class="' + (e.played && e.rank <= 3 ? 'top top' + e.rank : '') + '" data-search="' + esc((e.squad.number + ' ' + e.squad.name + ' ' + players).toLowerCase()) + '">' +
        '<td>' + rankPlate(e.rank) + '</td><td class="name"><button class="squad-toggle" aria-expanded="' + open + '" data-action="expand" data-id="' + e.squad.id + '">' +
        esc(C.squadLabel(e.squad)) + '</button><small>No. ' + e.squad.number + '</small></td><td class="players">' + esc(players) + '</td>' +
        '<td class="num">' + e.played + '</td><td class="num">' + e.booyahs + '</td><td class="num">' + e.placementPoints + '</td><td class="num">' + e.kills +
        '</td><td class="num">' + e.killPoints + '</td><td class="num strong">' + e.total + '</td>' +
        e.perMatch.map((s) => '<td class="num match-col' + (s && s.placement === 1 ? ' booyah' : '') + '">' + (s ? s.total : '-') + '</td>').join('') + '</tr>';
      if (open) {
        row += '<tr class="detail"><td colspan="' + (9 + done.length) + '">' + (done.length ? '<table><thead><tr><th>Match</th><th class="num">Placement</th><th class="num">Kills</th>' +
          '<th class="num">Placement pts</th><th class="num">Kill pts</th><th class="num">Total</th></tr></thead><tbody>' + done.map((m, i) => {
            const s = e.perMatch[i];
            return '<tr><td>' + esc(m.name) + '</td>' + (s ? [s.placement, s.kills, s.placementPoints, s.killPoints, s.total].map((v) => '<td class="num">' + v + '</td>').join('')
              : '<td colspan="5">Did not play</td>') + '</tr>';
          }).join('') + '</tbody></table>' : 'No completed matches yet.') + '</td></tr>';
      }
      return row;
    }).join('');
    return html + '<input type="search" class="search" data-search-box="boardSearch" value="' + esc(view.boardSearch) + '" placeholder="Search squad or player" aria-label="Search leaderboard">' +
      '<p class="hint no-print">Match columns show points gained in that match (gold marks a Booyah). Select a squad name for its full record.</p>' +
      '<div class="table-wrap"><table id="board-table"><thead><tr>' + COLUMNS.map(([k, l]) => th(k, l, ['name', 'players', 'rank'].includes(k) ? '' : 'num')).join('') +
      done.map((m) => '<th class="num match-col">' + esc(m.name) + '</th>').join('') + '</tr></thead><tbody>' + body + '</tbody></table></div>';
  }

  /* ---------- Player statistics ---------- */

  function players() {
    const g = group();
    if (!g) return head('Player Statistics') + noGroup();
    const list = C.playerStats(g);
    const tracked = list.some((p) => p.matches);
    const html = head('Player Statistics', g.name, tracked ? '<button class="btn" data-action="export-players" data-format="csv">CSV</button>' +
      '<button class="btn" data-action="export-players" data-format="xlsx">Excel</button>' : '');
    if (!tracked) {
      const board = C.leaderboard(g, state().settings).filter((e) => e.played);
      return html + '<div class="panel notice"><strong>Individual player kills have not been recorded for this group.</strong>' +
        '<p>Squad statistics are shown below. Player figures are never estimated from squad totals. To record them, tick "Enter kills for each player" on a scorecard.</p></div>' +
        (board.length ? '<div class="table-wrap"><table><thead><tr><th>Squad</th><th>Players</th><th class="num">Matches</th><th class="num">Total kills</th>' +
          '<th class="num">Average kills</th><th class="num">Highest in a match</th></tr></thead><tbody>' +
          board.slice().sort((a, b) => b.kills - a.kills).map((e) => '<tr><td class="name">' + esc(C.squadLabel(e.squad)) + '</td><td class="players">' +
            esc(e.squad.players.filter(Boolean).join(', ')) + '</td><td class="num">' + e.played + '</td><td class="num">' + e.kills + '</td><td class="num">' +
            Math.round(e.kills / e.played * 100) / 100 + '</td><td class="num">' + e.bestKills + '</td></tr>').join('') + '</tbody></table></div>'
          : empty('Finalise a match to see squad statistics.'));
    }
    list.sort((a, b) => (b.kills === null ? -1 : b.kills) - (a.kills === null ? -1 : a.kills) || a.name.localeCompare(b.name));
    const dash = (v) => (v === null ? '-' : v);
    const top = list.filter((p) => p.kills > 0).slice(0, 8);
    return html + (top.length ? '<section class="panel"><h3>Top fraggers (total kills)</h3>' +
      bars(top.map((p) => ({ label: p.name, parts: [{ value: p.kills, cls: 'placement', label: 'kills' }] }))) + '</section>' : '') +
      '<input type="search" class="search" data-search-box="playerSearch" value="' + esc(view.playerSearch) + '" placeholder="Search player or squad" aria-label="Search players">' +
      '<p class="hint">"Matches" counts completed matches in which kills were entered for that player.</p>' +
      '<div class="table-wrap"><table id="player-table"><thead><tr><th>Player</th><th>Squad</th><th>Group</th><th class="num">Total kills</th><th class="num">Matches</th>' +
      '<th class="num">Average kills</th><th class="num">Highest in a match</th></tr></thead><tbody>' + list.map((p) =>
        '<tr data-search="' + esc((p.name + ' ' + p.squad.name).toLowerCase()) + '"><td class="name">' + esc(p.name) + '</td><td>' + esc(C.squadLabel(p.squad)) + '</td><td>' + esc(p.group.name) +
        '</td><td class="num strong">' + dash(p.kills) + '</td><td class="num">' + p.matches + '</td><td class="num">' + dash(p.average) + '</td><td class="num">' + dash(p.best) + '</td></tr>').join('') +
      '</tbody></table></div>';
  }

  /* ---------- Settings ---------- */

  function settings() {
    const s = state().settings;
    const size = Math.max(12, s.squadsPerGroup, s.placementPoints.length, ...state().groups.map((g) => g.squads.length));
    const statuses = [['auto', 'Automatic'], ['Registration open', 'Registration open'], ['Live now', 'Live now'], ['In progress', 'In progress'], ['Paused', 'Paused'], ['Finished', 'Finished']];
    if (!statuses.some(([v]) => v === s.status)) statuses.push([s.status, s.status]);
    const matchOptions = state().groups.map((g) => g.matches.map((m) =>
      '<option value="' + g.id + '|' + m.id + '">' + esc(g.name + ', ' + m.name) + '</option>').join('')).join('');
    const ord = (n) => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
    return head('Tournament Settings') +
      '<form class="panel form" id="settings-form" novalidate><h3>Tournament details</h3>' +
      '<label>Tournament name<input name="name" maxlength="100" value="' + esc(s.name) + '"></label>' +
      '<label>Subtitle<input name="subtitle" maxlength="150" value="' + esc(s.subtitle) + '"></label>' +
      '<label>Description<textarea name="description" maxlength="600" rows="2">' + esc(s.description) + '</textarea></label>' +
      '<label>Status shown in header<select name="status">' + statuses.map(([v, l]) => '<option value="' + esc(v) + '"' + (v === s.status ? ' selected' : '') + '>' + esc(l) + '</option>').join('') + '</select></label>' +
      '<h3>Scoring</h3><p class="hint">A change here recalculates every match in every group, including completed ones.</p>' +
      '<label>Points per kill<input name="pointsPerKill" type="number" min="0" max="1000" step="0.5" value="' + s.pointsPerKill + '"></label>' +
      '<fieldset><legend>Placement points</legend><div class="placement-grid">' + Array.from({ length: size }, (_, i) =>
        '<label>' + ord(i + 1) + '<input name="pp' + i + '" type="number" min="0" max="1000" step="0.5" value="' + (s.placementPoints[i] || 0) + '"></label>').join('') + '</div></fieldset>' +
      '<h3>Groups and ranking</h3><label>Squads in each new group<input name="squadsPerGroup" type="number" min="1" max="' + C.MAX_SQUADS + '" value="' + s.squadsPerGroup + '"></label>' +
      '<p class="hint">Existing groups keep their size. Change one with "Squad slots" on the Groups page.</p>' +
      [0, 1].map((i) => '<label>' + (i ? 'Second' : 'First') + ' tiebreaker<select name="tie' + i + '">' + Object.entries(C.TIEBREAKERS).map(([k, l]) =>
        '<option value="' + k + '"' + ((s.tiebreakers[i] || 'none') === k ? ' selected' : '') + '>' + esc(l) + '</option>').join('') + '</select></label>').join('') +
      '<div class="actions"><button type="submit" class="btn primary">Save settings</button><button type="button" class="btn" data-action="default-scoring">Restore default scoring</button></div></form>' +

      '<section class="panel"><h3>Backup and restore</h3><p>Data lives only in this browser on this device. Download a backup after every match day.</p>' +
      '<p class="hint">A backup contains contact details, so share it only with organisers.</p><div class="actions">' +
      '<button class="btn primary" data-action="backup">Download backup</button>' +
      '<label class="btn file">Restore from backup<input type="file" id="import-file" accept=".json,application/json"></label>' +
      (Store.hasPrevious() ? '<button class="btn" data-action="undo-replace">Undo last restore or reset</button>' : '') + '</div></section>' +

      '<section class="panel"><h3>Admin PIN</h3><p>' + (s.pinHash ? 'A PIN is required to edit finalised results.' : 'No PIN set. Anyone using this browser can edit finalised results.') +
      '</p><p class="hint">The PIN prevents accidental edits. It is not real security: someone with access to this computer can get around it.</p><div class="actions">' +
      '<button class="btn" data-action="set-pin">' + (s.pinHash ? 'Change or remove PIN' : 'Set PIN') + '</button></div></section>' +

      '<section class="panel danger-zone"><h3>Reset and demo data</h3>' +
      (matchOptions ? '<div class="inline"><select id="reset-match" aria-label="Match to reset">' + matchOptions + '</select><button class="btn danger" data-action="reset-match">Reset match scorecard</button></div>' : '<p>No matches to reset.</p>') +
      '<div class="actions"><button class="btn" data-action="load-demo">Load demo data</button><button class="btn danger" data-action="reset-all">Erase all tournament data</button></div></section>';
  }

  /* ---------- Public display (read-only) ---------- */

  function publicView() {
    const s = state().settings;
    const g = state().groups.find((x) => x.id === view.publicGroup) || state().groups[0];
    const t = C.totals(state());
    let html = '<div class="public"><header class="hero"><div><h1>' + esc(s.name) + '</h1><p>' + esc(s.subtitle) + '</p><p class="desc">' + esc(s.description) + '</p></div>' +
      '<div class="hero-side"><span class="badge selected">' + esc(C.tournamentStatus(state())) + '</span><button class="btn small" data-action="fullscreen">Full screen</button></div></header>';
    if (state().isDemo) html += '<p class="demo-bar">Demo data. These are not real results.</p>';
    html += '<div class="stats">' + stat('Squads', t.squads) + stat('Players', t.players) + stat('Groups', t.groups) + stat('Matches completed', t.completed) + '</div>';
    if (!g) return html + empty('Groups will appear here soon.') + '</div>';
    html += '<div class="tabs" role="tablist">' + state().groups.map((x) => '<button role="tab" aria-selected="' + (x.id === g.id) +
      '" data-action="public-group" data-id="' + x.id + '">' + esc(x.name) + '</button>').join('') + '</div>';
    const live = g.matches.filter((m) => m.status === 'live');
    if (live.length) html += '<p class="live-bar"><i class="dot live"></i>' + esc(live.map((m) => m.name).join(', ')) + ' is live. Standings update when results are finalised.</p>';
    const h = highlights(g);
    html += leaderBanner(h);
    const board = C.leaderboard(g, s);
    html += '<section class="panel"><h3>' + esc(g.name) + ' leaderboard</h3>' + (board.length ? miniBoard(board) : empty('Squads will appear here soon.')) + '</section>';
    if (h) {
      html += '<div class="stats three">' + stat('Most kills', h.topKills.kills, C.squadLabel(h.topKills.squad)) +
        stat('Most Booyahs', h.topBooyah.booyahs, h.topBooyah.booyahs ? C.squadLabel(h.topBooyah.squad) : 'No Booyahs yet') +
        stat('Single match kill record', h.record.kills, C.squadLabel(h.record.squad) + ' in ' + h.record.match) + '</div>';
    }
    html += '<div class="columns"><section class="panel"><h3>Top squads</h3>' + pointsChart(board) + '</section><section class="panel"><h3>Recent results</h3>' + recentResults(g, 3) + '</section></div>';
    return html + '</div>';
  }

  window.Views = {
    view, group, currentMatch, squadStatus, registrationProgress, sortedBoard,
    pages: { dashboard, squads, groups, matches, scorecards, leaderboard, players, settings },
    publicView,
  };
})();
