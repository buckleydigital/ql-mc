// ── Cold outreach: import prospects from a CSV ─────────────────────────────
// A list sourced anywhere (Apollo, a directory export, a spreadsheet you built):
// pick the file, match its columns to ours, choose the niche, import. Rows go
// through prospect_import, which skips duplicates and blocks anyone on the
// do-not-contact list, a client or in the pipeline. Then outreach_process_now
// checks and scores them with no web searching, so it costs nothing.

const IMP_FIELDS = [
  ['business_name', 'Business name', /^(business|company|organi[sz]ation|account)( ?name)?$|^name$|^business$/i],
  ['email', 'Email', /e-?mail/i],
  ['website', 'Website', /web ?site|^url$|^domain$|^web$|homepage/i],
  ['contact_name', 'Contact name', /^(contact|first|full|person|owner)( ?name)?$|^first$/i],
  ['phone', 'Phone', /phone|mobile|tel/i],
  ['address', 'Address', /address|street/i],
  ['suburb', 'Suburb / city', /suburb|city|town|locality/i],
  ['state', 'State', /^state$|region|province/i],
  ['postcode', 'Postcode', /post ?code|zip/i],
  ['abn', 'ABN', /^abn$/i],
  ['email_source_url', 'Page the email was published on', /(email|source) ?(url|page)|published/i],
];
const IMP_CHUNK = 500;
let impHead = [], impRows = [], impMap = {}, impFile = '';

/** RFC 4180-ish: quoted fields, doubled quotes, commas and newlines inside quotes. */
function impParseCsv(text) {
  const rows = []; let row = [], f = '', q = false;
  text = text.replace(/^﻿/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; }
      else f += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(f); f = '';
      if (row.some((x) => x.trim() !== '')) rows.push(row);
      row = [];
    } else f += c;
  }
  row.push(f);
  if (row.some((x) => x.trim() !== '')) rows.push(row);
  return rows;
}

function impRender() {
  const host = $('or-imp');
  if (!host) return;
  const niches = (typeof orNiches !== 'undefined' ? orNiches : []);
  const nicheOpts = niches.map((n) => '<option value="' + jmEsc(n.key) + '"' + (n.enabled ? ' selected' : '') + '>' + jmEsc(n.label || n.key) + '</option>').join('');
  if (!impRows.length) {
    host.innerHTML =
      '<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">' +
      '<b style="font-size:14px;flex:1;min-width:180px">Import prospects from a CSV</b>' +
      '<label class="btn btn-sm" style="cursor:pointer">Choose CSV file<input type="file" accept=".csv,text/csv" style="display:none" onchange="impPick(this)"></label></div>' +
      '<p class="or-sub" style="margin:8px 0 0;line-height:1.6">Bring a list from anywhere. Each row needs an email or a website. A row with only a website has its site read for an email. Anyone already emailed (by outreach or a sales email), duplicates, and anyone on the do-not-contact list, a client or in the pipeline are left out. No web searches, so importing costs nothing.</p>';
    return;
  }
  const opts = '<option value="">(not in this file)</option>' + impHead.map((h, i) => '<option value="' + i + '">' + jmEsc(h || ('Column ' + (i + 1))) + '</option>').join('');
  const mapRows = IMP_FIELDS.map(([k, label]) =>
    '<label style="display:flex;flex-direction:column;gap:4px;min-width:0"><span class="or-sub">' + jmEsc(label) + '</span>' +
    '<select class="fi" data-imp="' + k + '" onchange="impSetMap(this)">' + opts + '</select></label>').join('');
  const preview = impRows.slice(0, 3).map((r) => '<tr>' + ['business_name', 'email', 'website', 'suburb'].map((k) =>
    '<td>' + jmEsc(impMap[k] != null ? (r[impMap[k]] || '') : '') + '</td>').join('') + '</tr>').join('');
  host.innerHTML =
    '<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:10px">' +
    '<b style="font-size:14px;flex:1;min-width:180px">' + jmEsc(impFile) + ': ' + impRows.length.toLocaleString() + ' rows</b>' +
    '<button class="btn btn-sm" type="button" onclick="impReset()">Cancel</button></div>' +
    '<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:10px">' + mapRows + '</div>' +
    '<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:10px;margin-top:12px">' +
    '<label style="display:flex;flex-direction:column;gap:4px"><span class="or-sub">Niche</span><select class="fi" id="imp-niche">' + nicheOpts + '</select></label>' +
    '<label style="display:flex;flex-direction:column;gap:4px"><span class="or-sub">Where this list came from</span><input class="fi" id="imp-source" placeholder="e.g. Apollo export, Nov 2026" value="' + jmEsc(impFile) + '"></label></div>' +
    '<label style="display:flex;gap:8px;align-items:flex-start;margin-top:12px;font-size:13px"><input type="checkbox" id="imp-trust" style="margin-top:3px">' +
    '<span>Skip the checks: rows with an email go straight to ready for review. Leave this off unless the list is already filtered to your niche; the free checks drop emails whose domain takes no mail and businesses whose website doesn\'t fit.</span></label>' +
    '<div class="twrap" style="margin-top:12px"><table><thead><tr><th>Business</th><th>Email</th><th>Website</th><th>Suburb</th></tr></thead><tbody>' + preview + '</tbody></table></div>' +
    '<div style="display:flex;gap:10px;align-items:center;margin-top:12px;flex-wrap:wrap">' +
    '<button class="btn btn-p" id="imp-go" type="button" onclick="impRun()">Import ' + impRows.length.toLocaleString() + ' rows</button>' +
    '<span class="or-sub" id="imp-status"></span></div>' +
    '<p class="or-sub" style="margin:10px 0 0;line-height:1.6">Australian law (the Spam Act) allows cold email to a business address only when it is published for business enquiries, or with consent. Import lists you have that basis for.</p>';
  host.querySelectorAll('select[data-imp]').forEach((s) => { const k = s.dataset.imp; s.value = impMap[k] != null ? String(impMap[k]) : ''; });
}

function impPick(input) {
  const file = input.files && input.files[0];
  if (!file) return;
  if (file.size > 20 * 1024 * 1024) { toast('That file is over 20 MB. Split it and import the parts.', true); return; }
  const reader = new FileReader();
  reader.onload = async () => {
    if (typeof orNiches !== 'undefined' && !orNiches.length) { const nr = await db.rpc('outreach_niche_list'); orNiches = nr.data || []; }
    const all = impParseCsv(String(reader.result || ''));
    if (all.length < 2) { toast('No rows found in that file.', true); return; }
    impHead = all[0].map((h) => h.trim());
    impRows = all.slice(1);
    impFile = file.name.replace(/\.csv$/i, '');
    impMap = {};
    const used = new Set();
    IMP_FIELDS.forEach(([k, , re]) => {
      const i = impHead.findIndex((h, j) => !used.has(j) && re.test(h));
      if (i >= 0) { impMap[k] = i; used.add(i); }
    });
    impRender();
  };
  reader.onerror = () => toast('Could not read that file.', true);
  reader.readAsText(file);
}

function impSetMap(sel) {
  const k = sel.dataset.imp;
  if (sel.value === '') delete impMap[k]; else impMap[k] = Number(sel.value);
  impRender();
}

function impReset() { impHead = []; impRows = []; impMap = {}; impFile = ''; impRender(); }

async function impRun() {
  if (impMap.email == null && impMap.website == null) { toast('Match an Email or a Website column first.', true); return; }
  const niche = $('imp-niche').value;
  if (!niche) { toast('Choose a niche.', true); return; }
  const source = $('imp-source').value.trim() || impFile || 'CSV';
  const trust = $('imp-trust').checked;
  const rows = impRows.map((r) => {
    const o = {};
    Object.keys(impMap).forEach((k) => { const v = (r[impMap[k]] || '').trim(); if (v) o[k] = v; });
    return o;
  }).filter((o) => o.email || o.website);
  if (!rows.length) { toast('No row has an email or a website.', true); return; }
  const btn = $('imp-go'), status = $('imp-status');
  btn.disabled = true;
  const tot = { added: 0, already_emailed: 0, duplicates: 0, blocked: 0, skipped: impRows.length - rows.length };
  for (let i = 0; i < rows.length; i += IMP_CHUNK) {
    status.textContent = 'Importing ' + Math.min(i + IMP_CHUNK, rows.length).toLocaleString() + ' of ' + rows.length.toLocaleString() + '…';
    const { data, error } = await db.rpc('prospect_import', { p_niche: niche, p_source: source, p_rows: rows.slice(i, i + IMP_CHUNK), p_trust: trust });
    if (error) { btn.disabled = false; status.textContent = ''; toast('Import stopped at row ' + (i + 1) + ': ' + error.message, true); return; }
    ['added', 'already_emailed', 'duplicates', 'blocked', 'skipped'].forEach((k) => { tot[k] += Number((data || {})[k] || 0); });
  }
  // Check and score what came in now, with no web searching. A run already going picks them up anyway.
  const run = await db.rpc('outreach_process_now');
  const checking = run.error ? ' They will be checked by the run already going.' : ' Checking them now (free, no web searches).';
  const msg = tot.added.toLocaleString() + ' added, ' + tot.already_emailed.toLocaleString() + ' already emailed (left out), ' +
    tot.duplicates.toLocaleString() + ' already saved, ' +
    tot.blocked.toLocaleString() + ' blocked (do-not-contact, client or in the pipeline), ' + tot.skipped.toLocaleString() + ' skipped (no email or website).';
  toast(msg);
  impReset();
  const host = $('or-imp');
  if (host) host.insertAdjacentHTML('beforeend', '<p class="or-sub" style="margin:10px 0 0;color:var(--ink)">' + jmEsc(msg + (tot.added ? checking : '')) + '</p>');
  if (typeof loadProspects === 'function') loadProspects();
}

document.addEventListener('DOMContentLoaded', impRender);
