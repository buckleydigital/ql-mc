// ── Cold outreach: key settings ─────────────────────────────────────────────
// The numbers that decide how much goes out and what it costs, in one card at
// the top of Cold outreach, saved with one button. Each still lives where it
// always did (autopilot, sender settings, each niche, each inbox); this card
// reads them all and writes them back through the same calls those screens use.

let ksData = null;

async function loadKeySettings() {
  const el = $('or-keyset'); if (!el) return;
  try {
    const [auto, sett, niches, camps, inboxes] = await Promise.all([
      db.rpc('outreach_auto_get'), db.rpc('outreach_settings_get'),
      db.rpc('outreach_niche_list'), db.rpc('outreach_campaign_list'), db.rpc('mail_inboxes_list'),
    ]);
    const err = auto.error || sett.error || niches.error || camps.error || inboxes.error;
    if (err) throw err;
    // Niche settings (target, regions, terms) from one list, follow-ups and the sequence from the other.
    const byKey = {};
    (camps.data || []).forEach(function (c) { byKey[c.key] = c; });
    const live = (niches.data || []).filter(function (n) { return n.enabled; }).map(function (n) {
      const c = byKey[n.key] || {};
      return Object.assign({}, n, { auto_followups: c.auto_followups, sequence: c.sequence });
    });
    const active = (inboxes.data || []).filter(function (i) { return i.status === 'active'; });
    ksData = { auto: auto.data || {}, sett: sett.data || {}, live: live, active: active };
    renderKeySettings();
  } catch (e) {
    el.innerHTML = '<div class="empty">Could not load settings: ' + jmEsc(e.message || e) + '</div>';
  }
}

function renderKeySettings() {
  const el = $('or-keyset'); if (!el || !ksData) return;
  const a = ksData.auto, s = ksData.sett, live = ksData.live, active = ksData.active;
  const perInbox = active.length ? Math.round(active.reduce(function (t, i) { return t + Number(i.daily_limit || 0); }, 0) / active.length) : 0;
  const followups = live.length ? live.some(function (n) { return n.auto_followups !== false; }) : false;
  const target = live.reduce(function (t, n) { return t + Number(n.daily_target || 0); }, 0);
  const searches = s.find_daily_searches != null ? s.find_daily_searches : 100;
  el.innerHTML =
    '<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">' +
      '<b style="font-size:14px;flex:1">Key settings</b>' +
      '<label style="display:flex;align-items:center;gap:8px;font-weight:600;cursor:pointer"><input type="checkbox" id="ks-auto"' + (a.enabled ? ' checked' : '') + '> Autopilot sends Monday to Saturday</label>' +
    '</div>' +
    '<div class="or-grid">' +
      ksField('ks-cap', 'New businesses emailed a day', a.daily_cap || 0, 'number', 0, 1000) +
      ksField('ks-limit', 'Emails a day per inbox (' + active.length + ' active)', perInbox, 'number', 1, 100) +
      ksField('ks-searches', 'Web searches a day (about US$0.0125 each, 0 pauses)', searches, 'number', 0, 2000) +
      ksField('ks-target', 'New prospects to find a day', target, 'number', 0, 5000) +
      ksField('ks-from', 'Send from', s.send_from || a.send_from || '08:30', 'time') +
      ksField('ks-to', 'Send until', s.send_to || a.send_to || '16:30', 'time') +
      '<div class="frow" style="margin:0"><label class="flabel">Follow-up emails</label>' +
        '<select class="fi" id="ks-follow"><option value="off"' + (followups ? '' : ' selected') + '>Off - first email only</option><option value="on"' + (followups ? ' selected' : '') + '>On - the whole sequence</option></select></div>' +
    '</div>' +
    '<div class="or-sub" id="ks-sum" style="margin-top:10px;line-height:1.7"></div>' +
    '<div style="margin-top:10px;display:flex;gap:8px;align-items:center;flex-wrap:wrap">' +
      '<button class="btn btn-p btn-sm" type="button" onclick="saveKeySettings()">Save settings</button>' +
      '<span class="or-sub">Sent today: <b>' + (a.pushed_today || 0) + '</b> · Ready to send: <b>' + (a.ready || 0) + '</b></span>' +
    '</div>';
  ['ks-cap', 'ks-limit', 'ks-searches', 'ks-follow'].forEach(function (id) { const e = $(id); if (e) e.oninput = e.onchange = ksSummary; });
  ksSummary();
}

function ksField(id, label, value, type, min, max) {
  return '<div class="frow" style="margin:0"><label class="flabel">' + jmEsc(label) + '</label>' +
    '<input class="fi" id="' + id + '" type="' + type + '"' + (type === 'number' ? ' inputmode="numeric" min="' + min + '" max="' + max + '"' : '') +
    ' value="' + orAttr(value) + '"></div>';
}

// What the numbers add up to, in plain words, as you type.
function ksSummary() {
  const host = $('ks-sum'); if (!host || !ksData) return;
  const n = function (id) { return Math.max(0, parseInt(($(id) || {}).value, 10) || 0); };
  const cap = n('ks-cap'), limit = n('ks-limit'), searches = n('ks-searches');
  const inboxes = ksData.active.length, capacity = inboxes * limit;
  const follow = ($('ks-follow') || {}).value === 'on';
  const seqLen = follow ? Math.max(1, ...ksData.live.map(function (x) { return Array.isArray(x.sequence) && x.sequence.length ? x.sequence.length : 1; })) : 1;
  const emails = cap * seqLen;
  const found = Math.round(searches * 0.8);   // about 0.8 sendable prospects per search, from recent runs
  const lines = [
    'Inboxes can send <b>' + capacity + ' emails a day</b> (' + inboxes + ' × ' + limit + ').',
    follow ? 'With follow-ups on, ' + cap + ' new a day settles at about <b>' + emails + ' emails a day</b>.' : 'Follow-ups off: one email per business, so ' + cap + ' new a day is <b>' + cap + ' emails a day</b>.',
    searches + ' web searches a day finds roughly <b>' + found + ' sendable prospects</b> and costs about <b>US$' + (searches * 0.0125).toFixed(2) + ' a day</b>.',
  ];
  if (emails > capacity) lines.push('<span style="color:var(--amb)">That is more than the inboxes can send; the rest waits for later days.</span>');
  if (found < cap) lines.push('<span style="color:var(--amb)">Searches won\'t find enough to email ' + cap + ' a day. About ' + Math.ceil(cap / 0.8) + ' searches a day would.</span>');
  host.innerHTML = lines.join('<br>');
}

async function saveKeySettings() {
  if (!ksData) return;
  const n = function (id) { return Math.max(0, parseInt(($(id) || {}).value, 10) || 0); };
  const enabled = $('ks-auto').checked;
  if (enabled && !ksData.auto.enabled &&
      !confirm('Switch autopilot on? It will email up to ' + n('ks-cap') + ' new businesses a day without anyone approving them.')) return;
  const follow = $('ks-follow').value === 'on';
  const limit = Math.max(1, Math.min(100, n('ks-limit')));
  const target = n('ks-target');
  const errors = [];
  const run = async function (p) { const r = await p; if (r.error) errors.push(r.error.message); };

  await run(db.rpc('outreach_auto_set', { p: { enabled: enabled, daily_cap: n('ks-cap') } }));
  await run(db.rpc('outreach_settings_update', { p: { find_daily_searches: n('ks-searches'), send_from: $('ks-from').value, send_to: $('ks-to').value } }));
  for (const i of ksData.active) {
    if (Number(i.daily_limit) !== limit) await run(db.rpc('mail_inbox_save', { p: { id: i.id, daily_limit: limit } }));
  }
  const live = ksData.live;
  const oldTarget = live.reduce(function (t, x) { return t + Number(x.daily_target || 0); }, 0);
  for (const x of live) {
    if ((x.auto_followups !== false) !== follow) await run(db.rpc('outreach_followups_set', { p_key: x.key, p_on: follow }));
    if (target !== oldTarget) {
      // Split the new total across the live niches in the same proportion as before (evenly if none had one).
      const share = oldTarget ? Math.round(target * Number(x.daily_target || 0) / oldTarget) : Math.round(target / live.length);
      await run(db.rpc('outreach_niche_update', {
        p_key: x.key, p_enabled: true, p_daily_target: share,
        p_regions: x.regions || [], p_search_terms: x.search_terms || [], p_offer: x.offer || '',
      }));
    }
  }
  if (errors.length) toast('Some settings did not save: ' + errors[0], true);
  else toast('Settings saved ✓');
  loadOutreach();   // reloads this card too
}
