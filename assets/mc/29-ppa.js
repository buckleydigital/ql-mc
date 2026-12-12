'use strict';
// ── Pay per appointment (The Quote Network) ────────────────────────────────
// Homeowner leads: ppl_leads with brand 'tqn'. Setters book them here; booking
// calls tqn-submit-appointment, which delivers the visit to the trade and
// texts the homeowner. Trades: clients of type 'ppa'. Their balance is in
// booked visits: remaining = total_leads_purchased - leads_delivered + leads_scrubbed.

const PPA_NICHES = { solar: 'Solar & batteries', aircon: 'Air conditioning', reno: 'Kitchens & bathrooms', outdoor: 'Decks, patios & landscaping' };
let ppaTrades = [];
let ppaQueue = [];
let ppaQueueFilter = 'to_book';

const ppaRemaining = c => (c.total_leads_purchased || 0) - (c.leads_delivered || 0) + (c.leads_scrubbed || 0);
const ppaNiches = c => [...new Set([c.niche, ...(Array.isArray(c.active_niches) ? c.active_niches : [])].filter(n => PPA_NICHES[n]))];
const ppaCf = l => { try { return JSON.parse(l.custom_fields || '{}') || {}; } catch { return {}; } };
const ppaWhen = iso => iso ? new Date(iso).toLocaleString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '-';

async function loadPpa() {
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
  const rows = ppaQueue.filter(l => ppaQueueFilter === 'all' || l.booking_status === ppaQueueFilter);
  const tb = $('ppa-queue');
  if (!rows.length) { tb.innerHTML = '<tr><td colspan="6" class="empty">Nothing to book right now.</td></tr>'; return; }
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
      <td style="white-space:nowrap"><button class="btn btn-p btn-xs" onclick="openPpaBook('${l.id}')">Book visit</button>
        <button class="btn btn-xs" onclick="ppaOutcome('${l.id}','no_answer')">No answer</button>
        <button class="btn btn-xs" onclick="ppaOutcome('${l.id}','not_qualified')">Not qualified</button></td>
    </tr>`;
  }).join('');
}

function renderPpaTrades() {
  const tb = $('ppa-trades');
  if (!ppaTrades.length) { tb.innerHTML = '<tr><td colspan="7" class="empty">No trades yet. Add one to start booking.</td></tr>'; return; }
  tb.innerHTML = ppaTrades.map(c => {
    const rem = ppaRemaining(c);
    return `<tr>
      <td><b>${esc(c.company_name)}</b><br><span style="color:var(--ink3);font-size:12px">${esc(c.contact_name || '')}${c.phone ? ' · ' + esc(c.phone) : ''}</span></td>
      <td style="font-size:12px">${ppaNiches(c).map(n => esc(PPA_NICHES[n])).join('<br>') || '-'}</td>
      <td style="font-size:12px">${(c.postcodes || []).length} postcodes</td>
      <td style="font-family:var(--mono)">${c.lead_price != null ? '$' + Number(c.lead_price).toFixed(0) : '-'}</td>
      <td style="font-family:var(--mono)">${c.leads_delivered || 0} / ${c.total_leads_purchased || 0}</td>
      <td style="font-family:var(--mono);color:${rem > 0 ? 'var(--grn)' : 'var(--red)'}">${rem}</td>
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
  $('ppab-sms').checked = true;
  openModal('m-ppa-book');
}

async function savePpaBook() {
  const lead_id = $('ppab-lead').value, client_id = $('ppab-trade').value, when = $('ppab-when').value;
  if (!client_id) { toast('Choose a trade', true); return; }
  if (!when) { toast('Choose the appointment date and time', true); return; }
  const btn = $('ppab-save'); btn.disabled = true; btn.textContent = 'Booking…';
  const r = await ppaCall({ lead_id, client_id, appointment_at: new Date(when).toISOString(), notes: $('ppab-notes').value.trim(), send_sms: $('ppab-sms').checked });
  btn.disabled = false; btn.textContent = 'Book visit';
  if (r.error) { toast(PPA_ERRORS[r.error] || (r.reason ? 'Delivery failed: ' + r.reason : r.error), true); return; }
  closeModal('m-ppa-book');
  toast(`Booked for ${r.appointment}${r.sms && !r.sms.sent ? ' (SMS not sent: ' + (r.sms.error || 'error') + ')' : ''}`);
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
