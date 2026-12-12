'use strict';
// ── Pay per appointment (The Quote Network) ────────────────────────────────
// Homeowner leads: ppl_leads with brand 'tqn'. The AI (tqn-agent) texts each
// new homeowner and books them itself; anyone not booked within 5 minutes, or
// handed over by the AI, shows as "Call now" for setters. Setters book through
// tqn-submit-appointment. Trades: clients of type 'ppa'. Their balance is in
// booked visits: remaining = total_leads_purchased - leads_delivered + leads_scrubbed.
// Trades set their hours on the site's /trade-setup page (link from here).

const PPA_NICHES = { solar: 'Solar & batteries', aircon: 'Air conditioning', reno: 'Kitchens & bathrooms', outdoor: 'Decks, patios & landscaping' };
let ppaTrades = [];
let ppaQueue = [];
let ppaQueueFilter = 'to_book';
let ppaTimer = null;
const TQN_SITE = 'https://thequotenetwork.com.au';
const PPA_CALL_AFTER_MS = 5 * 60 * 1000;

// What the AI is doing with a lead, and whether a setter needs to call now.
function ppaAi(l) {
  const age = Date.now() - new Date(l.created_at).getTime();
  const late = l.booking_status !== 'booked' && age >= PPA_CALL_AFTER_MS;
  if (l.ai_status === 'texting') return { label: l.ai_state === 'thinking' ? 'AI replying…' : 'AI texting', color: 'var(--vio)', call: late };
  if (l.ai_status === 'paused') return { label: 'AI handed over', color: 'var(--amb)', call: true };
  if (l.ai_status === 'failed') return { label: 'Text not sent', color: 'var(--red)', call: true };
  if (l.ai_status === 'done') return { label: 'AI finished', color: 'var(--ink3)', call: l.booking_status === 'to_book' };
  if (l.ai_state === 'queued') return { label: 'Texts at 8am', color: 'var(--ink3)', call: false };
  return { label: 'No AI text', color: 'var(--ink3)', call: late };
}
function ppaStartTimer() {
  clearInterval(ppaTimer);
  ppaTimer = setInterval(() => {
    if (!$('panel-ppa')?.classList.contains('active')) { clearInterval(ppaTimer); ppaTimer = null; return; }
    loadPpa(true);
  }, 30000);
}

const ppaRemaining = c => (c.total_leads_purchased || 0) - (c.leads_delivered || 0) + (c.leads_scrubbed || 0);
const ppaNiches = c => [...new Set([c.niche, ...(Array.isArray(c.active_niches) ? c.active_niches : [])].filter(n => PPA_NICHES[n]))];
const ppaCf = l => { try { return JSON.parse(l.custom_fields || '{}') || {}; } catch { return {}; } };
const ppaWhen = iso => iso ? new Date(iso).toLocaleString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '-';

async function loadPpa(quiet) {
  if (!quiet) ppaStartTimer();
  const monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0);
  // Setters cannot read clients (sales-rep money wall): they get booking fields from the function.
  const tradesQ = IS_SETTER
    ? ppaCall({ action: 'list_trades' }).then(r => r.error ? { error: { message: r.error } } : { data: (r.trades || []).map(t => ({ ...t, total_leads_purchased: t.remaining, leads_delivered: 0, leads_scrubbed: 0 })) })
    : db.from('clients').select('*').eq('type', 'ppa').order('company_name');
  const [tr, q, appts] = await Promise.all([
    tradesQ,
    db.from('ppl_leads').select('*').eq('brand', 'tqn').in('booking_status', ['to_book', 'no_answer']).order('created_at', { ascending: false }).limit(300),
    db.from('ppl_leads').select('*').eq('brand', 'tqn').eq('booking_status', 'booked').order('booked_at', { ascending: false }).limit(100),
  ]);
  if (tr.error || q.error || appts.error) { toast('Could not load Pay per appointment: ' + (tr.error || q.error || appts.error).message, true); return; }
  ppaTrades = tr.data || [];
  ppaQueue = q.data || [];
  const booked = appts.data || [];
  const active = ppaTrades.filter(c => c.stage === 'active_client');
  $('ppa-k-tobook').textContent = ppaQueue.filter(l => l.booking_status === 'to_book').length;
  const callNow = ppaQueue.filter(l => l.booking_status === 'to_book' && ppaAi(l).call).length;
  $('ppa-k-callnow').innerHTML = callNow ? `<span style="color:var(--red);font-weight:600">${callNow} need a call now</span>` : 'AI texts first, call after 5 min';
  $('ppa-k-noanswer').textContent = ppaQueue.filter(l => l.booking_status === 'no_answer').length;
  $('ppa-k-booked').textContent = booked.filter(l => l.booked_at && new Date(l.booked_at) >= monthStart).length;
  $('ppa-k-trades').textContent = active.length;
  $('ppa-k-visits').textContent = active.reduce((s, c) => s + Math.max(0, ppaRemaining(c)), 0);
  renderPpaQueue();
  renderPpaTrades();
  renderPpaAppointments(booked);
}

function setPpaQueueFilter(f, el) {
  ppaQueueFilter = f;
  document.querySelectorAll('#ppa-qf .btn').forEach(b => b.classList.toggle('btn-p', b === el));
  renderPpaQueue();
}

function renderPpaQueue() {
  const rows = ppaQueue.filter(l => ppaQueueFilter === 'all' || (ppaQueueFilter === 'call' ? (l.booking_status === 'to_book' && ppaAi(l).call) : l.booking_status === ppaQueueFilter));
  rows.sort((a, b) => (ppaAi(b).call - ppaAi(a).call) || (new Date(b.created_at) - new Date(a.created_at)));
  const tb = $('ppa-queue');
  if (!rows.length) { tb.innerHTML = '<tr><td colspan="7" class="empty">Nothing to book right now.</td></tr>'; return; }
  tb.innerHTML = rows.map(l => {
    const cf = ppaCf(l);
    const details = ['Job', 'Quarterly bill', 'Coverage', 'Budget', 'Timing'].filter(k => cf[k]).map(k => `${esc(k)}: ${esc(cf[k])}`).join('<br>');
    const eligible = ppaTrades.filter(c => c.stage === 'active_client' && ppaNiches(c).includes(l.lead_type) && (c.postcodes || []).includes(l.postcode) && ppaRemaining(c) > 0).length;
    return `<tr>
      <td><b>${esc(l.name)}</b><br><a href="tel:${esc(l.phone)}">${esc(l.phone)}</a><br><span style="color:var(--ink3);font-size:12px">${esc(l.email)}</span></td>
      <td>${esc(PPA_NICHES[l.lead_type] || l.lead_type)}</td>
      <td>${esc(l.postcode)}${l.suburb ? '<br><span style="color:var(--ink3);font-size:12px">' + esc(l.suburb) + ' ' + esc(l.state || '') + '</span>' : ''}</td>
      <td style="font-size:12px">${details || '-'}${l.appointment_notes ? '<br><span style="color:var(--ink3)">' + esc(l.appointment_notes).replace(/\n/g, '<br>') + '</span>' : ''}</td>
      <td style="font-size:12px">${ppaWhen(l.created_at)}<br>${l.booking_status === 'no_answer' ? '<span style="color:var(--amb)">No answer</span>' : '<span style="color:var(--blu)">To book</span>'}<br><span style="color:${eligible ? 'var(--ink3)' : 'var(--red)'}">${eligible} trade${eligible === 1 ? '' : 's'} available</span></td>
      <td style="font-size:12px;max-width:220px">${(() => { const a = ppaAi(l); return (a.call && l.booking_status === 'to_book' ? '<span class="badge bg-red" style="margin-bottom:4px">Call now</span><br>' : '') + `<span style="color:${a.color};font-weight:600">${esc(a.label)}</span>` + (l.ai_summary ? `<br><span style="color:var(--ink3)">${esc(l.ai_summary)}</span>` : '') + (l.last_inbound_at && (!l.last_outbound_at || l.last_inbound_at > l.last_outbound_at) && l.ai_status !== 'texting' ? '<br><span style="color:var(--amb);font-weight:600">New reply</span>' : ''); })()}</td>
      <td><div style="display:flex;flex-direction:column;gap:4px;align-items:stretch;min-width:104px"><button class="btn btn-p btn-xs" onclick="openPpaBook('${l.id}')">Book visit</button>
        <button class="btn btn-xs" onclick="openPpaTexts('${l.id}')">Texts</button>
        <button class="btn btn-xs" onclick="ppaOutcome('${l.id}','no_answer')">No answer</button>
        <button class="btn btn-xs" onclick="ppaOutcome('${l.id}','not_qualified')">Not qualified</button></div></td>
    </tr>`;
  }).join('');
}

function renderPpaTrades() {
  const tb = $('ppa-trades');
  if (!ppaTrades.length) { tb.innerHTML = '<tr><td colspan="8" class="empty">No trades yet. Add one to start booking.</td></tr>'; return; }
  tb.innerHTML = ppaTrades.map(c => {
    const rem = ppaRemaining(c);
    return `<tr>
      <td><b>${esc(c.company_name)}</b><br><span style="color:var(--ink3);font-size:12px">${esc(c.contact_name || '')}${c.phone ? ' · ' + esc(c.phone) : ''}</span></td>
      <td style="font-size:12px">${ppaNiches(c).map(n => esc(PPA_NICHES[n])).join('<br>') || '-'}</td>
      <td style="font-size:12px">${(c.postcodes || []).length} postcodes</td>
      <td style="font-family:var(--mono)">${c.lead_price != null ? '$' + Number(c.lead_price).toFixed(0) : '-'}</td>
      <td style="font-family:var(--mono)">${c.leads_delivered || 0} / ${c.total_leads_purchased || 0}</td>
      <td style="font-family:var(--mono);color:${rem > 0 ? 'var(--grn)' : 'var(--red)'}">${rem}</td>
      <td style="font-size:12px">${ppaHoursText(c)}<br><button class="btn btn-xs" style="margin-top:4px" onclick="copyPpaSetupLink('${c.id}')">Copy setup link</button> <a class="btn btn-xs" style="margin-top:4px" href="${ppaSetupUrl(c)}" target="_blank" rel="noopener">Open</a></td>
      <td style="white-space:nowrap">${esc(c.stage === 'active_client' ? 'Active' : (c.stage || '-'))}<br>
        <button class="btn btn-xs" onclick="openPpaVisits('${c.id}')">Add visits</button>
        <button class="btn btn-xs" onclick="openPpaTrade('${c.id}')">Edit</button></td>
    </tr>`;
  }).join('');
}

function renderPpaAppointments(rows) {
  const tb = $('ppa-appts');
  if (!rows.length) { tb.innerHTML = '<tr><td colspan="5" class="empty">No booked visits yet.</td></tr>'; return; }
  tb.innerHTML = rows.map(l => `<tr>
    <td><b>${esc(l.name)}</b><br><span style="color:var(--ink3);font-size:12px">${esc(l.postcode)} ${esc(l.suburb || '')}</span></td>
    <td>${esc(PPA_NICHES[l.lead_type] || l.lead_type)}</td>
    <td>${esc((ppaTrades.find(c => c.id === l.assigned_client_id) || {}).company_name || '-')}</td>
    <td>${ppaWhen(l.appointment_at)}</td>
    <td style="font-size:12px;color:var(--ink3)">${esc(l.booked_by || '')}<br>${ppaWhen(l.booked_at)}</td>
  </tr>`).join('');
}

async function ppaCall(body) {
  const { data: sess } = await db.auth.getSession();
  const res = await fetch(`${_ep}/functions/v1/tqn-submit-appointment`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sess?.session?.access_token}` },
    body: JSON.stringify(body),
  });
  return res.json().catch(() => ({ error: 'bad_response' }));
}

const PPA_ERRORS = {
  outside_service_area: 'That trade does not cover this postcode.',
  no_visits_remaining: 'That trade has no visits left. Add visits first.',
  niche_mismatch: 'That trade does not do this type of job.',
  client_not_active: 'That trade is not active.',
  already_booked: 'This lead is already booked.',
  appointment_in_past: 'The appointment time is in the past.',
};

async function ppaOutcome(id, outcome) {
  const notes = outcome === 'not_qualified' ? (prompt('Why is this lead not qualified? (optional)') ?? null) : '';
  if (notes === null) return;
  const r = await ppaCall({ lead_id: id, outcome, notes });
  if (r.error) { toast(PPA_ERRORS[r.error] || r.error, true); return; }
  toast(outcome === 'no_answer' ? 'Marked as no answer' : 'Marked as not qualified');
  loadPpa();
}

function openPpaBook(id) {
  const l = ppaQueue.find(x => x.id === id);
  if (!l) return;
  const cf = ppaCf(l);
  $('ppab-lead').value = id;
  $('ppab-summary').innerHTML = `<b>${esc(l.name)}</b> · ${esc(l.phone)}<br>${esc(PPA_NICHES[l.lead_type] || l.lead_type)} · ${esc(l.postcode)} ${esc(l.suburb || '')}` +
    (cf.Job ? `<br>${esc(cf.Job)}` : '');
  const eligible = ppaTrades.filter(c => c.stage === 'active_client' && ppaNiches(c).includes(l.lead_type));
  const covers = c => (c.postcodes || []).includes(l.postcode);
  eligible.sort((a, b) => (covers(b) - covers(a)) || (ppaRemaining(b) - ppaRemaining(a)));
  $('ppab-trade').innerHTML = eligible.length
    ? eligible.map(c => `<option value="${c.id}"${!covers(c) || ppaRemaining(c) <= 0 ? ' disabled' : ''}>${esc(c.company_name)} · ${ppaRemaining(c)} visits left${covers(c) ? '' : ' · outside area'}</option>`).join('')
    : '<option value="">No active trades for this job type</option>';
  $('ppab-when').value = '';
  $('ppab-notes').value = '';
  openModal('m-ppa-book');
}

async function savePpaBook() {
  const lead_id = $('ppab-lead').value, client_id = $('ppab-trade').value, when = $('ppab-when').value;
  if (!client_id) { toast('Choose a trade', true); return; }
  if (!when) { toast('Choose the appointment date and time', true); return; }
  const btn = $('ppab-save'); btn.disabled = true; btn.textContent = 'Booking…';
  const r = await ppaCall({ lead_id, client_id, appointment_at: new Date(when).toISOString(), notes: $('ppab-notes').value.trim() });
  btn.disabled = false; btn.textContent = 'Book visit';
  if (r.error) { toast(PPA_ERRORS[r.error] || (r.reason ? 'Delivery failed: ' + r.reason : r.error), true); return; }
  closeModal('m-ppa-book');
  toast(`Booked for ${r.appointment}`);
  loadPpa();
}

function openPpaTrade(id) {
  const c = ppaTrades.find(x => x.id === id) || {};
  $('ppat-id').value = c.id || '';
  $('ppat-title').textContent = c.id ? 'Edit trade' : 'Add trade';
  $('ppat-co').value = c.company_name || '';
  $('ppat-cn').value = c.contact_name || '';
  $('ppat-ph').value = c.phone || '';
  $('ppat-em').value = c.email || '';
  const ns = ppaNiches(c);
  document.querySelectorAll('#ppat-niches input').forEach(i => { i.checked = ns.includes(i.value); });
  $('ppat-pcs').value = (c.postcodes || []).join(', ');
  $('ppat-price').value = c.lead_price ?? '';
  $('ppat-stage').value = c.stage || 'active_client';
  $('ppat-hq').value = c.ql_hq_company_id || '';
  $('ppat-delivery').value = c.delivery_method || 'email';
  $('ppat-demail').value = c.delivery_email || c.email || '';
  $('ppat-dphone').value = c.delivery_phone || c.phone || '';
  openModal('m-ppa-trade');
}

async function savePpaTrade() {
  const id = $('ppat-id').value;
  const niches = [...document.querySelectorAll('#ppat-niches input:checked')].map(i => i.value);
  const postcodes = [...new Set($('ppat-pcs').value.split(/[^0-9]+/).filter(p => /^[0-9]{4}$/.test(p)))];
  const rec = {
    type: 'ppa', brand: 'tqn', billing_unit: 'visit',
    company_name: $('ppat-co').value.trim(), contact_name: $('ppat-cn').value.trim() || null,
    phone: $('ppat-ph').value.trim() || null, email: $('ppat-em').value.trim() || null,
    niche: niches[0] || null, active_niches: niches, postcodes,
    lead_price: $('ppat-price').value === '' ? null : Number($('ppat-price').value),
    stage: $('ppat-stage').value, ql_hq_company_id: $('ppat-hq').value.trim() || null,
    delivery_method: $('ppat-delivery').value, delivery_email: $('ppat-demail').value.trim() || null,
    delivery_phone: $('ppat-dphone').value.trim() || null, from_name: 'The Quote Network',
    updated_at: new Date().toISOString(),
  };
  if (!rec.company_name) { toast('Enter the business name', true); return; }
  if (!niches.length) { toast('Choose at least one trade type', true); return; }
  if (!postcodes.length) { toast('Enter at least one postcode', true); return; }
  const { error } = id ? await db.from('clients').update(rec).eq('id', id) : await db.from('clients').insert([rec]);
  if (error) { toast('Save failed: ' + error.message, true); return; }
  closeModal('m-ppa-trade');
  toast(id ? 'Trade updated' : 'Trade added');
  loadPpa();
}

function openPpaVisits(id) {
  const c = ppaTrades.find(x => x.id === id);
  if (!c) return;
  $('ppav-id').value = id;
  $('ppav-name').textContent = `${c.company_name} · ${ppaRemaining(c)} visits left`;
  $('ppav-qty').value = 20;
  $('ppav-price').value = c.lead_price ?? '';
  $('ppav-notes').value = '';
  openModal('m-ppa-visits');
}

async function savePpaVisits() {
  const id = $('ppav-id').value, qty = parseInt($('ppav-qty').value, 10), price = Number($('ppav-price').value);
  if (!(qty > 0)) { toast('Enter how many visits', true); return; }
  if (!(price >= 0) || $('ppav-price').value === '') { toast('Enter the price per visit', true); return; }
  const c = ppaTrades.find(x => x.id === id);
  const { error: oErr } = await db.from('ppl_order_log').insert([{ client_id: id, leads_qty: qty, lead_price: price, notes: ('Pay per appointment visits. ' + $('ppav-notes').value.trim()).trim(), purchase_date: new Date().toISOString().slice(0, 10) }]);
  if (oErr) { toast('Could not log the order: ' + oErr.message, true); return; }
  const { error } = await db.from('clients').update({ total_leads_purchased: (c.total_leads_purchased || 0) + qty, lead_price: price, updated_at: new Date().toISOString() }).eq('id', id);
  if (error) { toast('Order logged, but the balance did not update: ' + error.message, true); return; }
  closeModal('m-ppa-visits');
  toast(`Added ${qty} visits`);
  loadPpa();
}

// ── Trade hours (set by the trade on /trade-setup) ─────────────────────────
const ppaSetupUrl = c => `${TQN_SITE}/trade-setup?t=${encodeURIComponent(c.setup_token || '')}`;
function ppaHoursText(c) {
  const av = c.availability;
  const days = av && av.weekly ? ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].filter(d => (av.weekly[d] || []).length) : [];
  if (!days.length) return '<span style="color:var(--red);font-weight:600">No hours set</span><br><span style="color:var(--ink3)">The AI can\'t offer times</span>';
  const first = av.weekly[days[0]][0];
  const fmt = hm => { const [h, m] = hm.split(':').map(Number); return `${h % 12 || 12}${m ? ':' + String(m).padStart(2, '0') : ''}${h < 12 ? 'am' : 'pm'}`; };
  const label = days.map(d => d[0].toUpperCase() + d.slice(1, 3)).join(' ');
  return `<span style="color:var(--grn);font-weight:600">${esc(label)}</span><br><span style="color:var(--ink3)">${fmt(first[0])}-${fmt(first[1])}, ${av.visit_minutes || 60} min visits${c.setup_completed_at ? '' : ' (set by us)'}</span>`;
}
async function copyPpaSetupLink(id) {
  const c = ppaTrades.find(x => x.id === id);
  if (!c?.setup_token) { toast('This trade has no setup link yet. Save the trade once, then try again.', true); return; }
  try { await navigator.clipboard.writeText(ppaSetupUrl(c)); toast('Setup link copied. Send it to the trade so they can set their hours.'); }
  catch { prompt('Copy this setup link:', ppaSetupUrl(c)); }
}

// ── Texts with the homeowner (tqn-agent) ───────────────────────────────────
async function ppaAgent(body) {
  const { data: sess } = await db.auth.getSession();
  const res = await fetch(`${_ep}/functions/v1/tqn-agent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sess?.session?.access_token}` },
    body: JSON.stringify(body),
  });
  return res.json().catch(() => ({ error: 'bad_response' }));
}
let ppaTextsLead = null;
async function openPpaTexts(id) {
  const l = ppaQueue.find(x => x.id === id);
  if (!l) return;
  ppaTextsLead = id;
  $('ppax-title').textContent = l.name;
  $('ppax-sub').textContent = `${l.phone} · ${PPA_NICHES[l.lead_type] || l.lead_type} · ${l.postcode} ${l.suburb || ''}`;
  $('ppax-text').value = '';
  $('ppax-thread').innerHTML = '<div class="empty">Loading…</div>';
  openModal('m-ppa-texts');
  await refreshPpaTexts();
}
async function refreshPpaTexts() {
  const id = ppaTextsLead;
  const r = await ppaAgent({ action: 'thread', lead_id: id });
  if (id !== ppaTextsLead) return;
  if (r.error) { $('ppax-thread').innerHTML = `<div class="empty">Could not load texts: ${esc(r.error)}</div>`; return; }
  const status = { texting: 'AI is texting', paused: 'AI paused', done: 'AI finished', failed: 'First text failed' }[r.ai_status] || 'AI not started';
  $('ppax-status').innerHTML = `<b>${esc(status)}</b>${r.ai_summary ? ' · ' + esc(r.ai_summary) : ''}`;
  $('ppax-pause').style.display = r.ai_status === 'texting' ? '' : 'none';
  $('ppax-resume').style.display = r.ai_status === 'texting' || r.ai_status === 'done' ? 'none' : '';
  const who = { homeowner: 'Homeowner', ai: 'AI', staff: 'Team', system: 'System' };
  $('ppax-thread').innerHTML = (r.messages || []).length ? r.messages.map(m => `
    <div style="display:flex;justify-content:${m.direction === 'inbound' ? 'flex-start' : 'flex-end'};margin:6px 0">
      <div style="max-width:78%;padding:8px 12px;border-radius:12px;font-size:13px;line-height:1.45;background:${m.direction === 'inbound' ? 'var(--s2)' : m.author === 'staff' ? 'rgba(124,92,255,.18)' : 'rgba(80,227,194,.14)'};border:1px solid var(--bd)">
        ${esc(m.body).replace(/\n/g, '<br>')}
        <div style="font-size:11px;color:var(--ink3);margin-top:4px">${esc(who[m.author] || m.author)}${m.sent_by ? ' (' + esc(m.sent_by) + ')' : ''} · ${ppaWhen(m.created_at)}${m.status === 'failed' ? ' · <span style="color:var(--red)">not sent: ' + esc(m.error || '') + '</span>' : ''}</div>
      </div>
    </div>`).join('') : '<div class="empty">No texts yet.</div>';
  const th = $('ppax-thread'); th.scrollTop = th.scrollHeight;
}
async function sendPpaText() {
  const text = $('ppax-text').value.trim();
  if (!text) return;
  const btn = $('ppax-send'); btn.disabled = true;
  const r = await ppaAgent({ action: 'send', lead_id: ppaTextsLead, text });
  btn.disabled = false;
  if (r.error) { toast(r.error, true); return; }
  $('ppax-text').value = '';
  toast('Sent. The AI is paused so you can take it from here.');
  refreshPpaTexts(); loadPpa(true);
}
async function ppaAiToggle(action) {
  const r = await ppaAgent({ action, lead_id: ppaTextsLead });
  if (r.error) { toast(r.error, true); return; }
  toast(action === 'pause' ? 'AI paused' : 'AI resumed');
  refreshPpaTexts(); loadPpa(true);
}
