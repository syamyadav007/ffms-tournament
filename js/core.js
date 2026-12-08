/* FFMS core: data model, scoring, validation, backup checks.
 * No DOM code here, so it can be tested with Node (see tests/core.test.js). */
(function (root) {
  'use strict';

  const APP_ID = 'ffms-tournament';
  const VERSION = 1;
  const MAX_SQUADS = 48;
  const MAX_KILLS = 200;
  const MAX_GROUPS = 64;
  const MAX_MATCHES = 200;

  const TIEBREAKERS = {
    kills: 'Total kills',
    booyahs: 'Booyahs',
    placementPoints: 'Placement points',
    lastPlacement: 'Better placement in the latest match',
    none: 'Not used',
  };

  function uid(prefix) {
    return prefix + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function defaultSettings() {
    return {
      name: 'Free Fire Magnitude Series',
      subtitle: 'Magnitude 2026 | Department of Youth Capital',
      description: 'The official Free Fire esports tournament of Magnitude 2026.',
      status: 'auto',
      pointsPerKill: 1,
      placementPoints: [12, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0, 0],
      squadsPerGroup: 12,
      tiebreakers: ['kills', 'booyahs'],
      pinHash: '',
    };
  }

  function newSquad(number) {
    return { id: uid('s'), number, name: '', players: ['', '', '', ''], captain: '', contact: '' };
  }

  function newGroup(name, size) {
    const squads = [];
    for (let i = 1; i <= size; i++) squads.push(newSquad(i));
    return { id: uid('g'), name, squads, matches: [] };
  }

  function newMatch(name) {
    return { id: uid('m'), name, datetime: '', status: 'upcoming', rows: {}, draft: null };
  }

  function newState() {
    const settings = defaultSettings();
    const group = newGroup('Group A', settings.squadsPerGroup);
    return {
      app: APP_ID, version: VERSION, settings, groups: [group],
      activeGroupId: group.id, isDemo: false, updatedAt: new Date().toISOString(),
    };
  }

  function emptyRow() {
    return { placement: null, kills: null, playerKills: [null, null, null, null] };
  }

  const isRegistered = (s) => !!(s.name.trim() || s.players.some((p) => p.trim()));
  const isComplete = (s) => !!(s.name.trim() && s.players.every((p) => p.trim()));
  const squadLabel = (s) => s.name.trim() || 'Squad ' + s.number;

  function hasResult(row) {
    return !!row && (row.placement !== null || row.kills !== null ||
      row.playerKills.some((k) => k !== null));
  }

  /* ---------- Scoring ---------- */

  function placementPoints(placement, settings) {
    if (placement === null || placement < 1) return 0;
    return settings.placementPoints[placement - 1] || 0;
  }

  // Rounded to 2 decimals so values like 0.1 x 3 do not show floating point noise.
  const round = (n) => Math.round(n * 100) / 100;

  function scoreRow(row, settings) {
    const pp = placementPoints(row.placement, settings);
    const kills = row.kills || 0;
    const kp = round(kills * settings.pointsPerKill);
    return { placement: row.placement, kills, placementPoints: pp, killPoints: kp, total: round(pp + kp) };
  }

  // A Free Fire lobby has 12 squads, so placements up to 12 stay valid even in a smaller group.
  const maxPlacement = (group) => Math.max(12, group.squads.length);

  /** Squads that belong on a match scorecard: registered ones, plus any that already have a result. */
  function matchSquads(group, rows) {
    return group.squads
      .filter((s) => isRegistered(s) || hasResult(rows[s.id]))
      .sort((a, b) => a.number - b.number);
  }

  /** Ranked scorecard. Order: total points, then kills, then placement, then squad number. */
  function scorecard(group, match, settings, rows) {
    rows = rows || match.rows;
    const list = matchSquads(group, rows).map((squad) => {
      const row = rows[squad.id] || emptyRow();
      return Object.assign({ squad, row, played: hasResult(row) }, scoreRow(row, settings));
    });
    list.sort((a, b) =>
      (b.played - a.played) || (b.total - a.total) || (b.kills - a.kills) ||
      ((a.placement || 999) - (b.placement || 999)) || (a.squad.number - b.squad.number));
    list.forEach((e, i) => { e.rank = e.played ? i + 1 : null; });
    return list;
  }

  /** Checks a set of score rows. errors block finalising; warnings only ask for confirmation. */
  function validateRows(group, rows) {
    const errors = [];
    const warnings = [];
    const bad = {}; // squadId -> true
    const seen = {};
    const max = maxPlacement(group);
    let played = 0;
    for (const squad of matchSquads(group, rows)) {
      const row = rows[squad.id];
      const label = '#' + squad.number + ' ' + squadLabel(squad);
      if (!hasResult(row)) { warnings.push(label + ' has no result and will count as did not play.'); continue; }
      played++;
      const p = row.placement;
      if (p === null) {
        errors.push(label + ' has kills but no placement.'); bad[squad.id] = true;
      } else if (!Number.isInteger(p) || p < 1 || p > max) {
        errors.push(label + ': placement must be a whole number from 1 to ' + max + '.'); bad[squad.id] = true;
      } else if (seen[p]) {
        errors.push('Placement ' + p + ' is used by both ' + seen[p].label + ' and ' + label + '.');
        bad[squad.id] = true; bad[seen[p].id] = true;
      } else {
        seen[p] = { label, id: squad.id };
      }
      const k = row.kills;
      if (k !== null && (!Number.isInteger(k) || k < 0 || k > MAX_KILLS)) {
        errors.push(label + ': kills must be a whole number from 0 to ' + MAX_KILLS + '.'); bad[squad.id] = true;
      }
      if (k === null) warnings.push(label + ' has no kills entered and will be scored as 0 kills.');
      if (row.playerKills.some((x) => x !== null)) {
        const sum = row.playerKills.reduce((t, x) => t + (x || 0), 0);
        if (row.playerKills.some((x) => x !== null && (!Number.isInteger(x) || x < 0))) {
          errors.push(label + ': player kills must be whole numbers.'); bad[squad.id] = true;
        } else if (sum !== k) {
          errors.push(label + ': player kills add up to ' + sum + ' but squad kills is ' + k + '.'); bad[squad.id] = true;
        }
      }
    }
    if (!played) errors.push('Enter a result for at least one squad.');
    else if (!seen[1]) warnings.push('No squad has 1st place (Booyah).');
    return { errors, warnings, bad };
  }

  const completedMatches = (group) => group.matches.filter((m) => m.status === 'completed');

  /** Overall standings for ONE group, built only from its completed matches. */
  function leaderboard(group, settings) {
    const done = completedMatches(group);
    const list = group.squads
      .filter((s) => isRegistered(s) || done.some((m) => hasResult(m.rows[s.id])))
      .map((squad) => {
        const e = {
          squad, played: 0, booyahs: 0, placementPoints: 0, kills: 0, killPoints: 0,
          total: 0, bestKills: 0, lastPlacement: null, perMatch: [],
        };
        for (const m of done) {
          const row = m.rows[squad.id];
          if (!hasResult(row)) { e.perMatch.push(null); continue; }
          const s = scoreRow(row, settings);
          e.perMatch.push(s);
          e.played++;
          if (s.placement === 1) e.booyahs++;
          e.placementPoints = round(e.placementPoints + s.placementPoints);
          e.kills += s.kills;
          e.killPoints = round(e.killPoints + s.killPoints);
          e.total = round(e.total + s.total);
          e.bestKills = Math.max(e.bestKills, s.kills);
          e.lastPlacement = s.placement;
        }
        return e;
      });
    const compare = {
      kills: (a, b) => b.kills - a.kills,
      booyahs: (a, b) => b.booyahs - a.booyahs,
      placementPoints: (a, b) => b.placementPoints - a.placementPoints,
      lastPlacement: (a, b) => (a.lastPlacement || 999) - (b.lastPlacement || 999),
    };
    list.sort((a, b) => {
      let d = b.total - a.total;
      for (const key of settings.tiebreakers) {
        if (d) break;
        if (compare[key]) d = compare[key](a, b);
      }
      // A squad that has played ranks above one that has not.
      return d || ((b.played > 0) - (a.played > 0)) || (a.squad.number - b.squad.number);
    });
    list.forEach((e, i) => { e.rank = i + 1; });
    return list;
  }

  /** Player stats come only from kills typed in per player. Nothing is estimated from squad totals. */
  function playerStats(group) {
    const out = [];
    for (const squad of group.squads) {
      squad.players.forEach((name, i) => {
        if (!name.trim()) return;
        let tracked = 0; let kills = 0; let best = 0;
        for (const m of completedMatches(group)) {
          const row = m.rows[squad.id];
          const k = row ? row.playerKills[i] : null;
          if (k === null || k === undefined) continue;
          tracked++; kills += k; best = Math.max(best, k);
        }
        out.push({
          name: name.trim(), squad, group, matches: tracked,
          kills: tracked ? kills : null,
          average: tracked ? round(kills / tracked) : null,
          best: tracked ? best : null,
        });
      });
    }
    return out;
  }

  function totals(state) {
    let squads = 0; let players = 0; let matches = 0; let completed = 0; let live = 0;
    for (const g of state.groups) {
      for (const s of g.squads) {
        if (isRegistered(s)) squads++;
        players += s.players.filter((p) => p.trim()).length;
      }
      matches += g.matches.length;
      completed += completedMatches(g).length;
      live += g.matches.filter((m) => m.status === 'live').length;
    }
    return { groups: state.groups.length, squads, players, matches, completed, live };
  }

  function tournamentStatus(state) {
    if (state.settings.status !== 'auto') return state.settings.status;
    const t = totals(state);
    if (t.live) return 'Live now';
    if (!t.completed) return t.squads ? 'Registration open' : 'Setting up';
    return t.completed === t.matches ? 'All scheduled matches completed' : 'In progress';
  }

  /* ---------- Backup validation ----------
   * An imported file is untrusted input. Every field is checked and copied into a
   * fresh object, so unknown keys never reach the app. */

  function parseBackup(text) {
    let data;
    try { data = JSON.parse(text); } catch (e) { throw new Error('This file is not valid JSON.'); }
    return cleanState(data);
  }

  function cleanState(data) {
    const fail = (msg) => { throw new Error(msg); };
    const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
    const str = (v, what, max) => {
      if (typeof v !== 'string') fail(what + ' must be text.');
      if (v.length > (max || 100)) fail(what + ' is too long.');
      return v;
    };
    const int = (v, what, min, max) => {
      if (!Number.isInteger(v) || v < min || v > max) fail(what + ' must be a whole number from ' + min + ' to ' + max + '.');
      return v;
    };
    const num = (v, what) => {
      if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 1000) fail(what + ' must be a number from 0 to 1000.');
      return v;
    };
    const ids = new Set();
    const id = (v, prefix) => {
      if (typeof v !== 'string' || !new RegExp('^' + prefix + '_[a-z0-9]{1,30}$').test(v)) fail('The file contains an invalid ID.');
      if (ids.has(v)) fail('The file contains a duplicate ID.');
      ids.add(v);
      return v;
    };
    const list = (v, what, max) => {
      if (!Array.isArray(v)) fail(what + ' is missing.');
      if (v.length > max) fail(what + ' has too many entries.');
      return v;
    };
    const obj = (v, what) => (isObj(v) ? v : fail(what + ' is missing or damaged.'));

    if (!isObj(data) || data.app !== APP_ID) fail('This is not an FFMS tournament backup.');
    if (data.version !== VERSION) fail('This backup was made by an unsupported version.');

    const s = obj(data.settings, 'Settings');
    const settings = {
      name: str(s.name, 'Tournament name'),
      subtitle: str(s.subtitle, 'Subtitle', 150),
      description: str(s.description, 'Description', 600),
      status: str(s.status, 'Status', 40),
      pointsPerKill: num(s.pointsPerKill, 'Points per kill'),
      placementPoints: list(s.placementPoints, 'Placement points', MAX_SQUADS).map((v) => num(v, 'Placement points')),
      squadsPerGroup: int(s.squadsPerGroup, 'Squads per group', 1, MAX_SQUADS),
      tiebreakers: list(s.tiebreakers, 'Tiebreakers', 4).map((k) =>
        (Object.prototype.hasOwnProperty.call(TIEBREAKERS, k) ? k : fail('Unknown tiebreaker rule.'))),
      pinHash: str(s.pinHash || '', 'PIN', 80),
    };

    const groups = list(data.groups, 'Groups', MAX_GROUPS).map((g) => {
      obj(g, 'A group');
      const name = str(g.name, 'Group name', 60);
      const numbers = new Set();
      const squads = list(g.squads, 'Squads in ' + name, MAX_SQUADS).map((q) => {
        obj(q, 'A squad');
        const number = int(q.number, 'Squad number', 1, MAX_SQUADS);
        if (numbers.has(number)) fail(name + ' has squad number ' + number + ' twice.');
        numbers.add(number);
        const players = list(q.players, 'Players', 4);
        if (players.length !== 4) fail('Each squad needs 4 player fields.');
        return {
          id: id(q.id, 's'), number, name: str(q.name, 'Squad name'),
          players: players.map((p) => str(p, 'Player name')),
          captain: str(q.captain, 'Captain'), contact: str(q.contact, 'Contact'),
        };
      });
      const squadIds = new Set(squads.map((q) => q.id));
      const cleanRows = (rows) => {
        obj(rows, 'Scorecard');
        const out = {};
        for (const key of Object.keys(rows)) {
          if (!squadIds.has(key)) fail('A scorecard in ' + name + ' refers to a squad outside that group.');
          const r = obj(rows[key], 'A score row');
          const opt = (v, what, min, max) => (v === null ? null : int(v, what, min, max));
          const pk = list(r.playerKills, 'Player kills', 4);
          if (pk.length !== 4) fail('Player kills must have 4 entries.');
          out[key] = {
            placement: opt(r.placement, 'Placement', 0, 999),
            kills: opt(r.kills, 'Kills', 0, 999),
            playerKills: pk.map((k) => opt(k, 'Player kills', 0, 999)),
          };
        }
        return out;
      };
      const matches = list(g.matches, 'Matches in ' + name, MAX_MATCHES).map((m) => {
        obj(m, 'A match');
        if (!['upcoming', 'live', 'completed'].includes(m.status)) fail('Unknown match status.');
        const match = {
          id: id(m.id, 'm'), name: str(m.name, 'Match name', 60), datetime: str(m.datetime, 'Match time', 30),
          status: m.status, rows: cleanRows(m.rows), draft: m.draft ? cleanRows(m.draft) : null,
        };
        if (match.status === 'completed') {
          const used = new Set();
          for (const r of Object.values(match.rows)) {
            if (r.placement === null) continue;
            if (used.has(r.placement)) fail(name + ', ' + match.name + ' has a duplicate placement.');
            used.add(r.placement);
          }
        }
        return match;
      });
      return { id: id(g.id, 'g'), name, squads, matches };
    });

    const active = groups.some((g) => g.id === data.activeGroupId) ? data.activeGroupId : (groups[0] ? groups[0].id : null);
    return {
      app: APP_ID, version: VERSION, settings, groups, activeGroupId: active,
      isDemo: data.isDemo === true,
      updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt.slice(0, 40) : new Date().toISOString(),
    };
  }

  /* ---------- Optional demo data (never loaded unless the organiser asks) ---------- */

  function demoState() {
    const state = newState();
    state.isDemo = true;
    let seed = 7;
    const rand = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const words = ['Inferno', 'Phantom', 'Venom', 'Titan', 'Rogue', 'Nova', 'Reaper', 'Storm', 'Viper', 'Blaze', 'Shadow', 'Apex'];
    state.groups = ['Group A', 'Group B'].map((gName, gi) => {
      const g = newGroup(gName, 12);
      g.squads.forEach((s, i) => {
        s.name = 'Demo ' + words[(i + gi * 5) % 12] + ' ' + 'AB'[gi];
        s.players = [1, 2, 3, 4].map((n) => 'Demo ' + 'AB'[gi] + s.number + '-P' + n);
        s.captain = s.players[0];
      });
      for (let n = 1; n <= 3; n++) {
        const m = newMatch('Match ' + n);
        m.datetime = '2026-01-0' + n + 'T1' + (gi + 4) + ':00';
        if (n < 3) {
          m.status = 'completed';
          const order = g.squads.map((s) => ({ s, r: rand() })).sort((a, b) => a.r - b.r);
          order.forEach((o, i) => {
            const pk = [0, 1, 2, 3].map(() => Math.floor(rand() * (i < 4 ? 4 : 2)));
            m.rows[o.s.id] = { placement: i + 1, kills: pk.reduce((a, b) => a + b, 0), playerKills: pk };
          });
        }
        g.matches.push(m);
      }
      return g;
    });
    state.activeGroupId = state.groups[0].id;
    return state;
  }

  const api = {
    APP_ID, MAX_SQUADS, MAX_KILLS, MAX_GROUPS, MAX_MATCHES, maxPlacement, TIEBREAKERS, uid, defaultSettings, newSquad, newGroup, newMatch, newState,
    emptyRow, isRegistered, isComplete, squadLabel, hasResult, placementPoints, scoreRow, matchSquads,
    scorecard, validateRows, completedMatches, leaderboard, playerStats, totals, tournamentStatus,
    parseBackup, cleanState, demoState,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Core = api;
})(typeof window !== 'undefined' ? window : globalThis);
