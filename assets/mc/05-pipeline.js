'use strict';

function renderCRM() {
  let allLeads = crmAllLeads;           // table + KPIs (date-filtered)
  let pipeline = crmPipelineLeads;     // kanban + follow-up banner (always all active)
  // Owner "view as rep": scope the whole panel to one rep's assigned leads.
  if (!IS_REP && crmRepView) {
    allLeads = allLeads.filter(l => l.owner_id === crmRepView);
    pipeline = pipeline.filter(l => l.owner_id === crmRepView);
  }
  const rvStats = $('crm-repview-stats');
  if (rvStats) {
    if (!IS_REP && crmRepView) {
      const total = pipeline.length;
      const w  = pipeline.filter(l => l.stage === 'closed_won').length;
      const lo = pipeline.filter(l => l.stage === 'closed_lost' || l.stage === 'churned').length;
      const op = pipeline.filter(l => !['closed_won','closed_lost','churned'].includes(l.stage || '')).length;
      const dec = w + lo;
      const allPct = total ? Math.round(w/total*100)+'%' : '-';
      const decPct = dec ? Math.round(w/dec*100)+'%' : '-';
      rvStats.textContent = `Close rate ${allPct} (all) · ${decPct} (decided) · Won ${w} · Lost ${lo} · Open ${op} · ${total} leads`;
    } else { rvStats.textContent = ''; }
  }
  refreshSalesMetrics();
  const won=allLeads.filter(l=>l.stage==='closed_won').length;
  const lostAll=allLeads.filter(l=>l.stage==='closed_lost'||l.stage==='churned').length;
  const decidedAll=won+lostAll;
  setText('crm-total',allLeads.length);
  setText('crm-active',allLeads.filter(l=>!['closed_won','closed_lost'].includes(l.stage)).length);
  setText('crm-won',won);
  setText('crm-rate',allLeads.length>0?Math.round(won/allLeads.length*100)+'%':'-');
  setText('crm-rate-sub',decidedAll>0?Math.round(won/decidedAll*100)+'% of decided':'');
  // Average deal value of closes with a value entered (as entered, incl. GST),
  // Admin only: the card is hidden from reps.
  if (!IS_REP) {
    const valued = allLeads.filter(l => l.stage === 'closed_won' && Number(l.value) > 0);
    const avg = arr => arr.length ? arr.reduce((a, l) => a + Number(l.value), 0) / arr.length : 0;
    const money = v => '$' + Math.round(v).toLocaleString('en-AU');
    setText('crm-avgwon', valued.length ? money(avg(valued)) : '-');
    setText('crm-avgwon-sub', valued.length
      ? valued.length + ' closes · inc GST'
      : (won ? 'no values entered' : ''));
  }
  const _fuToday=sydneyToday();
  const staleLeads=pipeline.filter(l=>crmNeedsFollowup(l,_fuToday));
  const badge=$('crm-followup-badge'),banner=$('crm-followup-banner');
  if (badge){badge.textContent=staleLeads.length;badge.style.display=staleLeads.length>0?'inline':'none';}
  if (banner){
    if (staleLeads.length>0){
      banner.style.display='block';
      setText('crm-followup-count',staleLeads.length);
      const names=staleLeads.slice(0,4).map(l=>{
        const why=l.next_followup?'due '+l.next_followup:'follow-up due';
        return `${esc(l.name||l.company||'Unknown')} (${why})`;
      }).join(', ')+(staleLeads.length>4?` +${staleLeads.length-4} more`:'');
      setText('crm-followup-names',names);
    } else { banner.style.display='none'; }
  }
  const staleIds=new Set(staleLeads.map(l=>String(l.id)));
  if (crmSearch) {
    pipeline = pipeline.filter(crmMatches);
    allLeads = allLeads.filter(crmMatches);
  }
  setText('crm-search-count', crmSearch ? `${allLeads.length} match${allLeads.length===1?'':'es'}` : '');
  CRM_STAGES.forEach(s=>{
    const col=$('crm-col-'+s.id),cnt=$('crmc-'+s.id);
    const sl=pipeline.filter(l=>l.stage===s.id);
    if (cnt) cnt.textContent=sl.length;
    if (col) {
      sl.forEach(l => { LEAD_CACHE[l.id] = l; });
      col.innerHTML=sl.map(l=>{
        const isStale=staleIds.has(String(l.id));
        const cPill=l.contactable===true
          ?`<span class="kcard-cpill cp-yes">● contactable</span>`
          :l.contactable===false
          ?`<span class="kcard-cpill cp-no">● uncontactable</span>`
          :`<span class="kcard-cpill cp-unk">● not set</span>`;
        const cToggleYes=l.contactable===true
          ?`<button class="kcard-ctoggle" onclick="toggleContactable(event,'${esc(String(l.id))}',null)" title="Clear status">✓</button>`
          :`<button class="kcard-ctoggle" onclick="toggleContactable(event,'${esc(String(l.id))}',true)" title="Mark contactable">✓</button>`;
        const cToggleNo=l.contactable===false
          ?`<button class="kcard-ctoggle" onclick="toggleContactable(event,'${esc(String(l.id))}',null)" title="Clear status">✗</button>`
          :`<button class="kcard-ctoggle" onclick="toggleContactable(event,'${esc(String(l.id))}',false)" title="Mark uncontactable">✗</button>`;
        return `
        <div class="kcard" id="kc-crm-${esc(String(l.id))}" data-lead-id="${esc(String(l.id))}">
          <div class="kcard-name">${esc(l.name||'-')}</div>
          <div class="kcard-meta">${esc(l.company||'-')}</div>
          ${stageAgeLine(l)}
          ${l.phone?`<div class="kcard-phone">${esc(l.phone)}</div>`:''}
          ${callBadge(l)}
          <div style="display:flex;gap:4px;margin-top:3px;align-items:center">
            ${(!IS_REP && l.value)?`<span class="kcard-val">${fmt(l.value)}</span>`:''}
          </div>
          ${(!IS_REP && l.owner_id)?`<div class="kcard-meta" style="margin-top:2px;color:var(--acc);font-size:12px">▸ ${esc(repName(l.owner_id)||'assigned')}</div>`:''}
          <div class="kcard-contact-row">${cPill}${IS_REP?'':cToggleYes+cToggleNo}</div>
          ${isStale?`<div style="font-size:12px;color:var(--amb);font-family:var(--mono);margin-top:3px;display:flex;align-items:center;gap:8px">⚠ follow-up due<button class="kcard-ctoggle" style="width:auto;padding:0 8px;font-size:11px" onclick="markFollowupDone(event,'${esc(String(l.id))}')" title="Mark the follow-up done">Done</button></div>`:''}
        </div>`}).join('');
      col.querySelectorAll('.kcard').forEach(card=>{
        const id=card.dataset.leadId;
        initCardDrag(card,id,'crm');
        card.addEventListener('click',()=>{ if (LEAD_CACHE[id]) openEditLead(LEAD_CACHE[id]); });
      });
    }
  });
  const tb=$('crm-tbody');
  if (!allLeads.length) { tb.innerHTML=`<tr><td colspan="8" class="empty">${crmSearch?'No leads match your search.':'No leads yet.'}</td></tr>`; $('crm-pager').innerHTML=''; return; }
  allLeads.forEach(l => { LEAD_CACHE[l.id] = l; });
  const totalPages = Math.ceil(allLeads.length / PAGE_SIZE);
  if (crmPage >= totalPages) crmPage = totalPages - 1;
  const pageLeads = allLeads.slice(crmPage * PAGE_SIZE, (crmPage + 1) * PAGE_SIZE);
  tb.innerHTML=pageLeads.map(l=>{
    const ds=l.last_contact?Math.floor((Date.now()-new Date(l.last_contact))/(1000*86400)):null;
    const isStale=staleIds.has(String(l.id));
    const contactCell=l.last_contact
      ?`<span style="color:${isStale?'var(--amb)':'inherit'}">${new Date(l.last_contact).toLocaleDateString('en-AU')}${isStale?` <span style="font-size:12px;font-family:var(--mono)">(${ds}d)</span>`:''}</span>`
      :`<span style="color:${isStale?'var(--amb)':'var(--ink3)'}">-${isStale?' ⚠':''}</span>`;
    return `
    <tr style="cursor:pointer" data-lead-id="${esc(l.id)}" class="lead-row">
      <td><strong>${esc(l.name||'-')}</strong></td>
      <td>${esc(l.company||'-')}</td>
      <td><span class="badge ${stageBadge(l.stage)}">${stageLabel(l.stage)}</span></td>
      ${IS_REP?'':`<td>${l.value?'$'+Number(l.value).toLocaleString():'-'}</td>`}
      <td>${esc(l.source||'-')}</td>
      <td>${contactCell}</td>
      <td style="max-width:130px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--ink2)">${esc(l.notes||'-')}</td>
      <td style="white-space:nowrap"><button class="btn btn-xs edit-lead-btn" data-lead-id="${esc(l.id)}" style="margin-right:4px">Edit</button>${l.phone?`<button class="btn btn-xs sales-sms-btn" data-lead-id="${esc(l.id)}" data-phone="${esc(l.phone)}" data-name="${esc(l.name||l.company||'')}">SMS</button>`:''}</td>
    </tr>`}).join('');
  tb.querySelectorAll('.lead-row').forEach(row => {
    row.addEventListener('click', e => {
      if (e.target.classList.contains('edit-lead-btn')) { e.stopPropagation(); return; }
      const id = row.dataset.leadId;
      if (LEAD_CACHE[id]) openEditLead(LEAD_CACHE[id]);
    });
  });
  tb.querySelectorAll('.edit-lead-btn').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      const id = btn.dataset.leadId;
      if (LEAD_CACHE[id]) openEditLead(LEAD_CACHE[id]);
    });
  });
  tb.querySelectorAll('.sales-sms-btn').forEach(btn => {
    btn.addEventListener('click', e => { e.stopPropagation(); openSalesConvThread(btn.dataset.leadId, btn.dataset.name, btn.dataset.phone); });
  });
  renderPager('crm-pager', crmPage, allLeads.length, p => { crmPage = p; renderCRM(); });
}
/* ═══ SENT EMAILS ═══
   The log the send function writes, read back. RLS already decides what is
   visible: everything for a full user, their own leads for a rep - so this
   panel needs no role check of its own beyond what the query returns. */
let _sentMail = [], _sentFilter = '', _sentPage = 0;
async function loadSentEmails() {
  const { data, error } = await db
    .from('sales_email_log')
    .select('id,lead_id,kind,to_email,reply_to,subject,body,sent_by,sent_at')
    .order('sent_at', { ascending: false })
    .limit(500);
  if (error) { $('sm-tbody').innerHTML = `<tr><td colspan="7" class="empty">Error: ${esc(error.message)}</td></tr>`; return; }
  _sentMail = data || [];

  // Lead names, so the table reads like a pipeline rather than a mail log.
  const ids = [...new Set(_sentMail.map(r => r.lead_id).filter(Boolean))];
  if (ids.length) {
    const { data: leads } = await db.from('leads').select('id,name,company').in('id', ids);
    (leads || []).forEach(l => { LEAD_CACHE[l.id] = { ...(LEAD_CACHE[l.id] || {}), ...l }; });
  }
  if (!IS_REP && !_reps.length) await ensureRepOptions();
  _sentPage = 0;
  renderSentEmails();
}
function setSentFilter(kind, btn) {
  _sentFilter = kind; _sentPage = 0;
  document.querySelectorAll('.sm-filter').forEach(b => b.classList.remove('active'));
  if (btn) btn.classList.add('active');
  renderSentEmails();
}
function renderSentEmails() {
  const week = Date.now() - 7 * 86400000;
  setText('sm-total', _sentMail.length || '-');
  setText('sm-info', _sentMail.filter(r => isOfferKind(r.kind)).length || '-');
  renderSentOfferFilters();
  setText('sm-followup', _sentMail.filter(r => r.kind === 'followup').length || '-');
  setText('sm-week', _sentMail.filter(r => new Date(r.sent_at).getTime() >= week).length || '-');

  const rows = _sentFilter ? _sentMail.filter(r => r.kind === _sentFilter) : _sentMail;
  const tb = $('sm-tbody');
  if (!rows.length) { tb.innerHTML = '<tr><td colspan="7" class="empty">Nothing sent yet.</td></tr>'; $('sm-pager').innerHTML = ''; return; }
  const pages = Math.ceil(rows.length / PAGE_SIZE);
  if (_sentPage >= pages) _sentPage = pages - 1;
  const page = rows.slice(_sentPage * PAGE_SIZE, (_sentPage + 1) * PAGE_SIZE);

  tb.innerHTML = page.map(r => {
    const l = LEAD_CACHE[r.lead_id] || {};
    const who = _reps.find(x => x.user_id === r.sent_by);
    return `<tr>
      <td style="font-family:var(--mono);font-size:12px;white-space:nowrap">${new Date(r.sent_at).toLocaleString('en-AU', {day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'})}</td>
      <td><strong>${esc(l.name || '-')}</strong>${l.company ? `<div style="font-size:12px;color:var(--ink3)">${esc(l.company)}</div>` : ''}</td>
      <td style="font-family:var(--mono);font-size:12px">${esc(r.to_email)}</td>
      <td>${emailKindBadge(r.kind)}</td>
      <td style="max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(r.subject)}</td>
      <td style="font-size:12px;color:var(--ink2)">${esc(who ? (who.name || who.email) : (r.reply_to || '-'))}</td>
      <td><button class="btn btn-xs" onclick="viewSentEmail('${esc(r.id)}')">View</button></td>
    </tr>`;
  }).join('');
  renderPager('sm-pager', _sentPage, rows.length, p => { _sentPage = p; renderSentEmails(); });
}
function emailKindBadge(kind) {
  const label = isOfferKind(kind) ? offerLabel(kind) + ' offer'
    : ({followup:'Follow-up', no_answer:'No answer', campaign:'Campaign', onboarding:'Onboarding'})[kind] || kind;
  return `<span class="badge ${isOfferKind(kind) ? 'bg-blu' : kind === 'no_answer' ? 'bg-amb' : 'bg-vio'}">${esc(label)}</span>`;
}
// One filter button per offer, built from Offers & pricing.
function renderSentOfferFilters() {
  const host = $('sm-offer-filters'); if (!host) return;
  if (!_offers) { ensureOffers().then(() => { if (_offers) renderSentOfferFilters(); }); return; }
  host.innerHTML = _offers.map(o => `<button class="btn btn-xs sm-filter${_sentFilter === o.template_kind ? ' active' : ''}" data-kind="${esc(o.template_kind)}" onclick="setSentFilter('${esc(o.template_kind)}',this)">${esc(o.name)}</button>`).join('');
}
function viewSentEmail(id) {
  const r = _sentMail.find(x => x.id === id) || _leadMail.find(x => x.id === id); if (!r) return;
  const l = LEAD_CACHE[r.lead_id] || {};
  setText('sm-sub', (l.name || '') + (l.company ? ' · ' + l.company : '') + ' · ' + new Date(r.sent_at).toLocaleString('en-AU'));
  setVal('sm-v-to', r.to_email);
  setVal('sm-v-replyto', r.reply_to || '-');
  setVal('sm-v-subject', r.subject);
  setVal('sm-v-body', r.body);
  $('m-sent-email').classList.toggle('stacked', $('m-lead-emails').classList.contains('open'));
  openModal('m-sent-email');
}

// Every email sent to one lead, from the Edit Lead modal. Same log and the same
// RLS as the Sent Emails panel, so a rep only ever sees their own leads' mail.
let _leadMail = [];
async function openLeadEmails() {
  const id = $('el-id').value;
  const l = LEAD_CACHE[id] || {};
  setVal('le-lead-id', id);
  setText('le-sub', (l.name || '') + (l.company ? ' · ' + l.company : '') + (l.email ? ' · ' + l.email : ''));
  $('le-tbody').innerHTML = '<tr><td colspan="5" class="empty">Loading...</td></tr>';
  closeModal('m-edit-lead');
  $('m-lead-emails').classList.add('stacked');
  openModal('m-lead-emails');

  const { data, error } = await db
    .from('sales_email_log')
    .select('id,lead_id,kind,to_email,reply_to,subject,body,sent_by,sent_at')
    .eq('lead_id', id)
    .order('sent_at', { ascending: false });
  if (error) { $('le-tbody').innerHTML = `<tr><td colspan="5" class="empty">Error: ${esc(error.message)}</td></tr>`; return; }
  _leadMail = data || [];
  if (!IS_REP && !_reps.length) await ensureRepOptions();
  if (!_leadMail.length) { $('le-tbody').innerHTML = '<tr><td colspan="5" class="empty">No emails sent to this lead yet.</td></tr>'; return; }
  $('le-tbody').innerHTML = _leadMail.map(r => {
    const who = _reps.find(x => x.user_id === r.sent_by);
    return `<tr>
      <td style="font-family:var(--mono);font-size:12px;white-space:nowrap">${new Date(r.sent_at).toLocaleString('en-AU', {day:'2-digit',month:'short',year:'2-digit',hour:'2-digit',minute:'2-digit'})}</td>
      <td>${emailKindBadge(r.kind)}</td>
      <td style="max-width:240px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(r.subject)}</td>
      <td style="font-size:12px;color:var(--ink2)">${esc(who ? (who.name || who.email) : (r.reply_to || '-'))}</td>
      <td><button class="btn btn-xs" onclick="viewSentEmail('${esc(r.id)}')">View</button></td>
    </tr>`;
  }).join('');
}
// Closing the list returns you to the lead you opened it from.
function closeLeadEmails() {
  const id = $('le-lead-id').value;
  closeModal('m-lead-emails');
  const l = LEAD_CACHE[id];
  if (l) openEditLead(l);
}

/* ═══ SALES EMAILS ═══
   Two templates, shared across the team, merged against the lead when a rep
   opens the draft. The rep can edit the draft for that one lead; the template
   is untouched. send-sales-email does the sending, the ownership check, the
   once-only guard and the stamp on the lead - none of which a browser should
   be trusted with. */
let _emailTpls = null;

// Jeff Jones → Jeff. Anything that is only a company name stays whole, because
// "Hi Apex Solar Group" reads better than "Hi Apex".
function firstName(name) {
  const n = String(name || '').trim();
  if (!n) return '';
  return n.split(/\s+/)[0];
}
// Placeholders with no value are dropped along with the space they leave, so a
// missing company never shows up as "Following up - ", and a blank guarantee
// leaves no empty gap in the email.
function mergeTemplate(text, vals) {
  return String(text || '')
    .replace(/\{(first_name|company_name|rep_name|rep_email|guarantee|offer_name|build_fee|monthly_fee)\}/g, (_, k) => vals[k] || '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/[ \t]+([,.;:!?])/g, '$1')
    .replace(/ -\s*$/gm, '')
    .trim();
}
// Templates by niche. sales_email_templates is the default every niche gets;
// sales_email_template_niches holds a niche's own version of any of them.
// Niches are matched in lower case, so "Solar" on a lead finds "solar".
const TPL_KINDS_FIXED = ['followup', 'onboarding', 'handoff'];
const tplKinds = () => [...(_offers || []).map(o => o.template_kind), ...TPL_KINDS_FIXED];

/* ═══ OFFERS & PRICING ═══
   sales_offers: each offer's name, build fee and monthly fee. A Send button on
   every lead, its own email template (Standard is info, Custom info_5k, added
   ones offer_<key>) and a plan on Send Onboarding + Invoice. Emails fill
   {offer_name}, {build_fee} and {monthly_fee} from here. */
let _offers = null;          // every offer, shown or not, in order
async function ensureOffers(force) {
  if (_offers && !force) return _offers;
  const { data, error } = await db.from('sales_offers')
    .select('key,name,build_fee,monthly_fee,description,invoice_desc,template_kind,sort,active').order('sort').order('created_at');
  if (error) { toast('Could not load offers: ' + error.message, true); return null; }
  _offers = data || [];
  return _offers;
}
const isOfferKind = k => k === 'info' || k === 'info_5k' || /^offer_[a-z0-9_]+$/.test(String(k || ''));
const offerByKind = k => (_offers || []).find(o => o.template_kind === k) || null;
const offerByKey = k => (_offers || []).find(o => o.key === k) || null;
const offerLabel = k => offerByKind(k)?.name || (k === 'info_5k' ? 'Custom' : k === 'info' ? 'Standard' : String(k || '').replace(/^offer_/, ''));
const offerMoney = n => n == null || n === '' ? '' : '$' + Number(n).toLocaleString('en-AU', { maximumFractionDigits: 2 });
// The offer a lead was sent, if any (older leads only have the two stamps).
const leadOfferKey = l => l.offer_key || (l.info_5k_sent_at ? 'custom' : l.info_sent_at ? 'standard' : null);
const offerVals = o => o ? { offer_name: o.name, build_fee: offerMoney(o.build_fee), monthly_fee: offerMoney(o.monthly_fee) } : {};

async function renderOffersEditor() {
  const host = $('offers-editor'); if (!host) return;
  const offers = await ensureOffers(true); if (!offers) return;
  const inp = (o, f, type, ph, w) => `<input class="fi" data-of="${f}" type="${type}" ${type === 'number' ? 'min="0" step="1"' : 'maxlength="' + (f === 'name' ? 40 : 120) + '"'} value="${esc(o ? (o[f] ?? '') : '')}" placeholder="${esc(ph)}" style="width:${w}">`;
  host.innerHTML = `<div class="twrap"><table>
    <thead><tr><th>Name (button: Send &lt;name&gt;)</th><th>Build fee (ex GST)</th><th>Monthly (ex GST)</th><th>Note for reps</th><th>On leads</th><th></th></tr></thead>
    <tbody>${offers.map(o => `<tr data-offer="${esc(o.key)}">
      <td>${inp(o, 'name', 'text', 'Standard', '150px')}</td>
      <td>${inp(o, 'build_fee', 'number', '2500', '110px')}</td>
      <td>${inp(o, 'monthly_fee', 'number', '600', '110px')}</td>
      <td>${inp(o, 'description', 'text', 'One service, one area', '200px')}</td>
      <td style="text-align:center"><input type="checkbox" data-of="active"${o.active ? ' checked' : ''}></td>
      <td style="white-space:nowrap"><button class="btn btn-p btn-xs" onclick="saveOffer('${esc(o.key)}')">Save</button>
        <button class="btn btn-danger btn-xs" onclick="removeOffer('${esc(o.key)}')">Remove</button></td>
    </tr>`).join('')}
    <tr data-offer="">
      <td>${inp(null, 'name', 'text', 'New offer name', '150px')}</td>
      <td>${inp(null, 'build_fee', 'number', 'Build fee', '110px')}</td>
      <td>${inp(null, 'monthly_fee', 'number', 'Monthly', '110px')}</td>
      <td>${inp(null, 'description', 'text', 'When to use it', '200px')}</td>
      <td></td>
      <td><button class="btn btn-sm" onclick="addOffer()">Add offer</button></td>
    </tr></tbody></table></div>`;
}
function offerRowVals(key) {
  const row = document.querySelector(`#offers-editor tr[data-offer="${CSS.escape(key)}"]`);
  const v = f => row.querySelector(`[data-of="${f}"]`);
  const num = f => v(f).value === '' ? null : Math.max(0, Number(v(f).value) || 0);
  return { name: v('name').value.trim(), build_fee: num('build_fee') ?? 0, monthly_fee: num('monthly_fee'),
    description: v('description').value.trim() || null, ...(v('active') ? { active: v('active').checked } : {}) };
}
async function saveOffer(key) {
  const vals = offerRowVals(key);
  if (!vals.name) { toast('Give the offer a name', true); return; }
  const o = offerByKey(key);
  // The invoice line follows the name, unless it was changed by hand.
  const autoDesc = n => `QuoteLeads ${n} - lead system build + first 30 days management`;
  if (o && (!o.invoice_desc || o.invoice_desc === autoDesc(o.name))) vals.invoice_desc = autoDesc(vals.name);
  const { error } = await db.from('sales_offers').update({ ...vals, updated_at: now() }).eq('key', key);
  if (error) { toast('Error: ' + error.message, true); return; }
  toast('Offer saved ✓');
  _emailTpls = null;
  await loadEmailTemplates(false);
}
async function addOffer() {
  const vals = offerRowVals('');
  if (!vals.name) { toast('Give the new offer a name', true); return; }
  const offers = await ensureOffers(); if (!offers) return;
  let key = vals.name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 24) || 'offer';
  for (let n = 2; offers.some(o => o.key === key); n++) key = key.replace(/_\d+$/, '') + '_' + n;
  const kind = 'offer_' + key;
  const { error } = await db.from('sales_offers').insert({ ...vals, key, template_kind: kind, active: true,
    sort: Math.max(0, ...offers.map(o => o.sort || 0)) + 1,
    invoice_desc: `QuoteLeads ${vals.name} - lead system build + first 30 days management` });
  if (error) { toast('Error: ' + error.message, true); return; }
  // Its email starts as a copy of the Standard offer email, prices as placeholders.
  const tpls = await ensureEmailTemplates();
  const from = tpls?.base?.info;
  const { data: { session } } = await db.auth.getSession();
  const { error: tErr } = await db.from('sales_email_templates').insert({ kind,
    subject: from?.subject || '{company_name}, your {offer_name} lead system',
    body: from?.body || 'Hi {first_name},\n\n{offer_name}: {build_fee} + GST build, then {monthly_fee}/month + GST.\n\n{guarantee}\n\nCheers,\n{rep_name}\nQuoteLeads',
    updated_at: now(), updated_by: session?.user?.id || null });
  if (tErr) toast('Offer added, but its email could not be created: ' + tErr.message, true);
  else toast(`${vals.name} added ✓ Edit its email below.`);
  _emailTpls = null;
  await loadEmailTemplates(false);
}
async function removeOffer(key) {
  const o = offerByKey(key); if (!o) return;
  const builtIn = o.template_kind === 'info' || o.template_kind === 'info_5k';
  if (!confirm(builtIn
    ? `Remove ${o.name}? It's one of the original offers, so it's hidden from leads (untick "On leads" to do the same) and its email is kept. Leads it was sent to keep it.`
    : `Remove ${o.name} and its email? Leads it was already sent to keep it.`)) return;
  const { error } = builtIn
    ? await db.from('sales_offers').update({ active: false, updated_at: now() }).eq('key', key)
    : await db.from('sales_offers').delete().eq('key', key);
  if (error) { toast('Error: ' + error.message, true); return; }
  if (!builtIn) {
    await db.from('sales_email_template_niches').delete().eq('kind', o.template_kind);
    await db.from('sales_email_templates').delete().eq('kind', o.template_kind);
  }
  toast(`${o.name} removed ✓`);
  _emailTpls = null;
  await loadEmailTemplates(false);
}
// One editor per offer, above the follow-up.
function renderOfferTemplateSections() {
  const host = $('tpl-offer-sections'); if (!host) return;
  host.innerHTML = (_offers || []).map(o => {
    const k = o.template_kind;
    const price = [o.build_fee != null ? offerMoney(o.build_fee) + ' + GST build' : '', o.monthly_fee != null ? offerMoney(o.monthly_fee) + '/month' : ''].filter(Boolean).join(', then ');
    return `<div class="sl">${esc(o.name)} Offer Email (Send ${esc(o.name)}${o.description ? ': ' + esc(o.description) : ''})${o.active ? '' : ' · hidden from leads'} <div class="sl-line"></div></div>
      <div style="font-size:12px;color:var(--ink3);margin:-4px 0 8px">{build_fee} and {monthly_fee} fill in as ${esc(price || 'set under Offers & pricing')}.</div>
      <div class="frow"><label class="flabel">Subject</label><input class="fi" id="tpl-${esc(k)}-subject"></div>
      <div class="frow"><label class="flabel">Body</label><textarea class="fta" id="tpl-${esc(k)}-body" style="min-height:300px;line-height:1.6"></textarea></div>
      <div style="display:flex;gap:8px;align-items:center;margin-bottom:22px">
        <button class="btn btn-p btn-sm" onclick="saveEmailTemplate('${esc(k)}')">Save ${esc(o.name)} email</button>
        <span id="tpl-${esc(k)}-note" style="font-size:12px;color:var(--ink3)"></span>
      </div>`;
  }).join('');
}
// One key per trade, whatever a lead's niche was typed as, so "Renovation",
// "Solar & batteries" or "Air conditioning" all find their trade's emails.
const NICHE_ALIASES = [
  [/^(solar|battery|batteries|solar.*batter|batter.*retrofit|pv)/, 'solar'],
  [/^(hvac|air ?con|aircon|heating|cooling|split system)/, 'hvac'],
  [/^(reno|renovation|renovations|kitchen|bathroom|extension)/, 'renovations'],
  [/^(roof|roofing|re-?roof)/, 'roofing'],
];
const nicheKey = n => {
  const k = String(n || '').trim().toLowerCase();
  for (const [re, key] of NICHE_ALIASES) if (re.test(k)) return key;
  return k;
};
const NICHE_NAMES = { hvac: 'HVAC', solar: 'Solar', renovations: 'Renovations', roofing: 'Roofing', ev: 'EV', ev_charger: 'EV Charger' };
const nicheName = n => !n ? 'All niches' : NICHE_NAMES[n] || String(n).replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
async function ensureEmailTemplates() {
  if (_emailTpls) return _emailTpls;
  const [b, n, l] = await Promise.all([
    db.from('sales_email_templates').select('kind,subject,body,updated_at'),
    db.from('sales_email_template_niches').select('kind,niche,subject,body,updated_at'),
    db.from('leads').select('niche').not('niche', 'is', null).limit(5000),
  ]);
  const err = b.error || n.error;
  if (err) { toast('Could not load templates: ' + err.message, true); return null; }
  const base = {}, niches = {};
  (b.data || []).forEach(t => { base[t.kind] = t; });
  (n.data || []).forEach(t => { (niches[t.niche] ??= {})[t.kind] = t; });
  const leadNiches = [...new Set((l.data || []).map(r => nicheKey(r.niche)).filter(Boolean))];
  _emailTpls = { base, niches, leadNiches };
  return _emailTpls;
}
// The version a lead in this niche gets: its niche's own, else the default.
function pickTemplate(tpls, kind, niche) {
  const k = nicheKey(niche);
  return (k && tpls.niches[k]?.[kind]) || tpls.base[kind] || null;
}
function knownNiches(tpls) {
  return [...new Set([...Object.keys(tpls.niches), ...tpls.leadNiches, ..._tplExtraNiches])].sort();
}
// For the Niche box on a lead: every niche we have templates for or have seen.
async function fillNicheList() {
  const tpls = await ensureEmailTemplates(); if (!tpls) return;
  const dl = $('niche-list');
  if (dl) dl.innerHTML = knownNiches(tpls).map(n => `<option value="${esc(n)}">`).join('');
}
let _tplNiche = '';          // the niche being edited; '' is the default
let _tplExtraNiches = [];    // added here but not saved yet
async function loadEmailTemplates(fromSelect) {
  if (fromSelect === true) _tplNiche = $('tpl-niche').value;
  else { _emailTpls = null; loadNoAnswerEmail(); renderTermsEditor(); }
  if (fromSelect !== true) { await renderOffersEditor(); renderOfferTemplateSections(); }
  const tpls = await ensureEmailTemplates(); if (!tpls) return;
  const list = knownNiches(tpls);
  if (_tplNiche && !list.includes(_tplNiche)) list.push(_tplNiche);
  $('tpl-niche').innerHTML = '<option value="">All niches (default)</option>'
    + list.map(n => `<option value="${esc(n)}">${esc(nicheName(n))}${tpls.niches[n] ? '' : ' (uses the default)'}</option>`).join('');
  $('tpl-niche').value = _tplNiche;
  const own = _tplNiche ? (tpls.niches[_tplNiche] || {}) : tpls.base;
  tplKinds().forEach(k => {
    if (!$('tpl-' + k + '-subject')) return;
    const t = own[k] || tpls.base[k];
    setVal('tpl-' + k + '-subject', t?.subject || '');
    setVal('tpl-' + k + '-body', t?.body || '');
    setText('tpl-' + k + '-note', _tplNiche && !own[k]
      ? `Showing the default. Save to give ${nicheName(_tplNiche)} its own version.`
      : t?.updated_at ? 'Last saved ' + new Date(t.updated_at).toLocaleString('en-AU') : '');
  });
  setText('tpl-niche-note', _tplNiche
    ? `Leads with the niche ${nicheName(_tplNiche)} get these. An email ${nicheName(_tplNiche)} has no version of uses the default.`
    : 'The default: what every lead gets unless its niche has its own version. Set a lead\'s niche on the lead.');
  $('tpl-niche-del').style.display = _tplNiche && tpls.niches[_tplNiche] ? '' : 'none';
}
function addTemplateNiche() {
  const k = nicheKey($('tpl-niche-new').value).replace(/[^a-z0-9 +&_-]/g, '').replace(/\s+/g, ' ').trim();
  if (!k) { toast('Type the niche first, e.g. roofing', true); return; }
  if (!_tplExtraNiches.includes(k)) _tplExtraNiches.push(k);
  setVal('tpl-niche-new', '');
  _tplNiche = k;
  loadEmailTemplates(false);
  toast(`Now editing ${nicheName(k)}. Change the emails and save each one.`);
}
async function deleteTemplateNiche() {
  if (!_tplNiche) return;
  if (!confirm(`Delete the ${nicheName(_tplNiche)} versions? Leads in ${nicheName(_tplNiche)} will get the default emails.`)) return;
  const { error } = await db.from('sales_email_template_niches').delete().eq('niche', _tplNiche);
  if (error) { toast('Error: ' + error.message, true); return; }
  _tplExtraNiches = _tplExtraNiches.filter(n => n !== _tplNiche);
  _tplNiche = '';
  loadEmailTemplates(false);
  toast('Deleted ✓');
}
/* ═══ TERMS ═══
   sales_terms: the guarantee and terms page a lead is sold on. Each set has
   the offer email wording ({guarantee} in offer emails), the welcome email
   wording ({guarantee} in ql-hq's welcome email once they sign up) and a
   terms link ({terms_link} in both). One is the default, picked in the send
   window unless someone chooses another; a set with an end date drops off the
   list after that day. The lead keeps the set it was sent (leads.terms_key). */
let _salesTerms = null;
async function ensureTerms(force) {
  if (_salesTerms && !force) return _salesTerms;
  const { data, error } = await db.from('sales_terms')
    .select('key,name,offer_text,welcome_text,terms_url,is_default,active,ends_on,sort').order('sort').order('created_at');
  if (error) { toast('Could not load terms: ' + error.message, true); return null; }
  _salesTerms = data || [];
  return _salesTerms;
}
const todayAU = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Australia/Sydney' });
const termsUsable = t => !!t && t.active !== false && (!t.ends_on || t.ends_on >= todayAU());
const termsByKey = k => (_salesTerms || []).find(t => t.key === k) || null;
const defaultTerms = () => (_salesTerms || []).find(t => t.is_default && termsUsable(t)) || null;
// The guarantee as it goes in an offer email, link filled in.
const termsOfferText = t => String(t?.offer_text || '').replace(/\{terms_link\}/g, t?.terms_url || '').trim();

async function renderTermsEditor() {
  const host = $('terms-editor'); if (!host) return;
  const list = await ensureTerms(true); if (!list) return;
  const { data: used } = await db.from('leads').select('terms_key').not('terms_key', 'is', null).limit(10000);
  const counts = {};
  (used || []).forEach(r => { counts[r.terms_key] = (counts[r.terms_key] || 0) + 1; });
  const today = todayAU();
  const card = (t) => {
    const k = t ? t.key : '';
    const ended = t && t.ends_on && t.ends_on < today;
    const n = t ? counts[t.key] || 0 : 0;
    const status = !t ? '' : [t.is_default ? '<b style="color:var(--acc)">Default</b>' : '',
      t.active ? '' : 'Hidden', ended ? 'Ended ' + new Date(t.ends_on + 'T00:00').toLocaleDateString('en-AU') : '',
      n ? `Sent to ${n} lead${n === 1 ? '' : 's'}` : 'Not sent yet'].filter(Boolean).join(' · ');
    return `<div data-terms="${esc(k)}" style="border:1px solid var(--bd);border-radius:var(--r);padding:12px 14px;margin-bottom:12px${t ? '' : ';border-style:dashed'}">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px;flex-wrap:wrap">
        <div style="font-family:var(--mono);font-size:12px;font-weight:600;color:var(--acc)">${t ? esc(t.name) : 'ADD NEW TERMS'}</div>
        <div style="font-size:12px;color:var(--ink3)">${status}</div>
      </div>
      <div style="display:flex;gap:10px;flex-wrap:wrap">
        <div class="frow" style="flex:1 1 220px"><label class="flabel">Name (shown in the send window)</label><input class="fi" data-tf="name" maxlength="60" value="${esc(t?.name || '')}" placeholder="e.g. December promo: 30-day refund"></div>
        <div class="frow" style="flex:2 1 300px"><label class="flabel">Terms link <span style="font-weight:400;color:var(--ink3)">fills {terms_link}</span></label><input class="fi" data-tf="terms_url" type="url" value="${esc(t?.terms_url || '')}" placeholder="https://quoteleads.com.au/..."></div>
        <div class="frow" style="flex:0 1 160px"><label class="flabel">Ends on <span style="font-weight:400;color:var(--ink3)">optional</span></label><input class="fi" data-tf="ends_on" type="date" value="${esc(t?.ends_on || '')}"></div>
      </div>
      <div class="frow"><label class="flabel">Offer email wording <span style="font-weight:400;color:var(--ink3)">fills {guarantee} in offer emails. Use {terms_link} for the link. Empty: no guarantee</span></label><textarea class="fta" data-tf="offer_text" style="min-height:${t ? 170 : 90}px;line-height:1.6">${esc(t?.offer_text || '')}</textarea></div>
      <div class="frow"><label class="flabel">Welcome email wording <span style="font-weight:400;color:var(--ink3)">fills {guarantee} in the welcome email once they sign up</span></label><textarea class="fta" data-tf="welcome_text" style="min-height:${t ? 140 : 90}px;line-height:1.6">${esc(t?.welcome_text || '')}</textarea></div>
      <div style="display:flex;gap:14px;align-items:center;flex-wrap:wrap">
        ${t ? `<label style="font-size:13px;display:flex;gap:6px;align-items:center"><input type="checkbox" data-tf="active"${t.active ? ' checked' : ''}> In the send window</label>
        <button class="btn btn-p btn-sm" onclick="saveTerms('${esc(k)}')">Save</button>
        ${t.is_default ? '' : `<button class="btn btn-sm" onclick="makeTermsDefault('${esc(k)}')">Make default</button>`}
        <button class="btn btn-sm" onclick="copyTerms('${esc(k)}')">Copy as new</button>
        ${n || t.is_default ? '' : `<button class="btn btn-danger btn-sm" onclick="deleteTerms('${esc(k)}')">Delete</button>`}`
        : `<button class="btn btn-p btn-sm" onclick="addTerms()">Add terms</button>`}
      </div>
    </div>`;
  };
  host.innerHTML = list.map(card).join('') + card(null);
}
function termsVals(key) {
  const box = document.querySelector(`#terms-editor [data-terms="${CSS.escape(key)}"]`);
  const v = f => box.querySelector(`[data-tf="${f}"]`);
  return { name: v('name').value.trim(), terms_url: v('terms_url').value.trim() || null,
    ends_on: v('ends_on').value || null, offer_text: v('offer_text').value.trim() || null,
    welcome_text: v('welcome_text').value.trim() || null, ...(v('active') ? { active: v('active').checked } : {}) };
}
function termsCheck(vals) {
  if (!vals.name) { toast('Give the terms a name', true); return false; }
  if (vals.terms_url && !/^https:\/\/\S+$/.test(vals.terms_url)) { toast('The terms link must start with https://', true); return false; }
  if ((vals.offer_text || vals.welcome_text || '').includes('{terms_link}') && !vals.terms_url) { toast('The wording uses {terms_link}, so add the terms link', true); return false; }
  return true;
}
async function saveTerms(key) {
  const vals = termsVals(key); if (!termsCheck(vals)) return;
  const t = termsByKey(key);
  if (t?.is_default && vals.active === false) { toast('The default terms can\'t be hidden. Make other terms the default first.', true); return; }
  const n = await db.from('leads').select('id', { count: 'exact', head: true }).eq('terms_key', key);
  const changed = t && ['offer_text', 'welcome_text', 'terms_url'].some(f => (t[f] || null) !== vals[f]);
  if (changed && n.count && !confirm(`These terms have been sent to ${n.count} lead${n.count === 1 ? '' : 's'}. Their welcome emails will use the new wording too.\n\nFor different terms, use "Copy as new" instead. Save anyway?`)) return;
  const { error } = await db.from('sales_terms').update({ ...vals, updated_at: now() }).eq('key', key);
  if (error) { toast('Error: ' + error.message, true); return; }
  toast('Terms saved ✓');
  await renderTermsEditor();
}
async function addTerms() {
  const vals = termsVals(''); if (!termsCheck(vals)) return;
  const list = await ensureTerms(true); if (!list) return;
  let key = vals.name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 24) || 'terms';
  for (let n = 2; list.some(t => t.key === key); n++) key = key.replace(/_\d+$/, '') + '_' + n;
  const { error } = await db.from('sales_terms').insert({ ...vals, key, active: true, is_default: false,
    sort: Math.max(0, ...list.map(t => t.sort || 0)) + 1 });
  if (error) { toast('Error: ' + error.message, true); return; }
  toast(`${vals.name} added ✓ Pick it in the send window, or make it the default.`);
  await renderTermsEditor();
}
function copyTerms(key) {
  const t = termsByKey(key); if (!t) return;
  const box = document.querySelector('#terms-editor [data-terms=""]');
  const set = (f, v) => { box.querySelector(`[data-tf="${f}"]`).value = v || ''; };
  set('name', t.name + ' (copy)'); set('terms_url', t.terms_url); set('ends_on', '');
  set('offer_text', t.offer_text); set('welcome_text', t.welcome_text);
  box.scrollIntoView({ behavior: 'smooth', block: 'center' });
  toast('Copied into Add new terms below. Change it, then Add terms.');
}
async function makeTermsDefault(key) {
  const t = termsByKey(key); if (!t) return;
  if (!termsUsable(t)) { toast('Those terms are hidden or ended. Show them, or clear the end date, first.', true); return; }
  if (!confirm(`Make "${t.name}" the default? Offer emails will go out with it unless someone picks other terms.`)) return;
  const off = await db.from('sales_terms').update({ is_default: false, updated_at: now() }).eq('is_default', true);
  if (off.error) { toast('Error: ' + off.error.message, true); return; }
  const { error } = await db.from('sales_terms').update({ is_default: true, active: true, updated_at: now() }).eq('key', key);
  if (error) { toast('Error: ' + error.message, true); await renderTermsEditor(); return; }
  toast(`${t.name} is now the default ✓`);
  await renderTermsEditor();
}
async function deleteTerms(key) {
  const t = termsByKey(key); if (!t) return;
  if (!confirm(`Delete "${t.name}"? It hasn't been sent to anyone.`)) return;
  const { error } = await db.from('sales_terms').delete().eq('key', key);
  if (error) { toast('Error: ' + error.message, true); return; }
  toast('Deleted ✓');
  await renderTermsEditor();
}

// The automatic no-answer follow-ups live in business_settings, not
// sales_email_templates: they have their own on/off and days, and only
// pipeline-no-answer-email sends them. Day 1, 3, 7 and 10, a text and an email.
const NA_DAYS = [1, 3, 7, 10];
async function loadNoAnswerEmail() {
  const {data, error} = await db.from('business_settings')
    .select('no_answer_email_enabled,no_answer_followups').limit(1).maybeSingle();
  if (error || !data) return;
  $('tpl-na-enabled').checked = !!data.no_answer_email_enabled;
  const steps = Array.isArray(data.no_answer_followups) ? data.no_answer_followups : [];
  $('tpl-na-steps').innerHTML = NA_DAYS.map(d => {
    const st = steps.find(x => Number(x.day) === d) || {};
    return `<div style="border:1px solid var(--bd);border-radius:var(--r);padding:12px 14px;margin-bottom:12px">
      <div style="font-family:var(--mono);font-size:12px;font-weight:600;color:var(--acc);margin-bottom:8px">DAY ${d}</div>
      <div class="frow"><label class="flabel">Text <span id="tpl-na-sms-count-${d}" style="font-weight:400;color:var(--ink3)"></span></label><textarea class="fta" id="tpl-na-sms-${d}" style="min-height:64px" maxlength="440" oninput="setText('tpl-na-sms-count-${d}', this.value.length + ' / 440 characters')">${esc(st.sms || '')}</textarea></div>
      <div class="frow"><label class="flabel">Email subject</label><input class="fi" id="tpl-na-subject-${d}" value="${esc(st.subject || '')}"></div>
      <div class="frow"><label class="flabel">Email</label><textarea class="fta" id="tpl-na-email-${d}" style="min-height:150px;line-height:1.6">${esc(st.email || '')}</textarea></div>
    </div>`;
  }).join('');
}
async function saveNoAnswerEmail() {
  const steps = NA_DAYS.map(d => ({
    day: d,
    sms: $('tpl-na-sms-' + d).value.trim(),
    subject: $('tpl-na-subject-' + d).value.trim(),
    email: $('tpl-na-email-' + d).value.trim(),
  }));
  const half = steps.find(st => !!st.subject !== !!st.email);
  if (half) { toast(`Day ${half.day}: give the email both a subject and a body, or leave both blank`, true); return; }
  if (!steps.some(st => st.sms || st.email)) { toast('Write at least one text or email', true); return; }
  const existing = await db.from('business_settings').select('id').limit(1).single();
  if (!existing.data) { toast('Save Business Settings once first', true); return; }
  const {error} = await db.from('business_settings').update({
    no_answer_email_enabled: $('tpl-na-enabled').checked, no_answer_followups: steps, updated_at: now(),
  }).eq('id', existing.data.id);
  if (error) { toast('Error: ' + error.message, true); return; }
  setText('tpl-na-note', 'Last saved just now');
  toast('No-answer follow-ups saved ✓');
}
async function saveEmailTemplate(kind) {
  const subject = $('tpl-' + kind + '-subject').value.trim();
  const body    = $('tpl-' + kind + '-body').value;
  if (!subject || !body.trim()) { toast('Subject and body are required', true); return; }
  const { data: { session } } = await db.auth.getSession();
  const row = { subject, body, updated_at: now(), updated_by: session?.user?.id || null };
  const { error } = _tplNiche
    ? await db.from('sales_email_template_niches').upsert({ kind, niche: _tplNiche, ...row }, { onConflict: 'kind,niche' })
    : await db.from('sales_email_templates').update(row).eq('kind', kind);
  if (error) { toast('Error: ' + error.message, true); return; }
  _emailTpls = null;
  await loadEmailTemplates(false);
  setText('tpl-' + kind + '-note', 'Last saved just now');
  toast(_tplNiche ? `Saved for ${nicheName(_tplNiche)} ✓` : 'Template saved ✓');
}

// Button state on the Edit Lead modal. Sent is sent - the greyed-out label is
// driven by the lead row, so it survives a refresh and another rep's send.
function renderLeadEmailButtons(l) {
  const host = $('el-offer-btns'), fup = $('el-send-followup'), note = $('el-email-note');
  if (!host) return;
  if (!_offers) { ensureOffers().then(() => { if (_offers && $('el-id').value === l.id) renderLeadEmailButtons(l); }); }
  if (!_salesTerms && l.terms_key && l.terms_key !== 'none') { ensureTerms().then(() => { if (_salesTerms && $('el-id').value === l.id) renderLeadEmailButtons(l); }); }
  const hasEmail = !!(l.email || '').trim();
  const fupSent = !!l.followup_sent_at;

  // One offer per lead, whichever it is (Offers & pricing under Templates).
  // Once one has gone, the rest are greyed out.
  const sentKey = leadOfferKey(l);
  const offerSent = !!sentKey;
  const shown = (_offers || []).filter(o => o.active || o.key === sentKey);
  host.innerHTML = shown.map(o => {
    const sent = o.key === sentKey;
    const off = offerSent || !hasEmail;
    const tip = [o.description, o.build_fee != null ? offerMoney(o.build_fee) + ' + GST build' : '', o.monthly_fee != null ? offerMoney(o.monthly_fee) + '/month + GST' : ''].filter(Boolean).join(' · ');
    return `<button class="btn btn-sm" onclick="openSendEmail('${esc(o.template_kind)}')" title="${esc(tip)}"${off ? ' disabled style="opacity:.5;cursor:default"' : ''}>${esc(sent ? o.name + ' Sent' : 'Send ' + o.name)}</button>`;
  }).join('');

  // Always offered, whether or not the info email went through this dashboard -
  // the ones sent by hand still need following up.
  fup.style.display = '';
  fup.textContent = fupSent ? 'Follow Up Sent' : 'Follow Up';
  fup.disabled = fupSent || !hasEmail;
  fup.style.opacity = fup.disabled ? '.5' : '';
  fup.style.cursor = fup.disabled ? 'default' : '';

  const when = d => new Date(d).toLocaleDateString('en-AU');
  const parts = [];
  if (offerSent) {
    const at = l.info_sent_at || l.info_5k_sent_at || l.offer_sent_at;
    parts.push((offerByKey(sentKey)?.name || 'Offer') + ' offer sent' + (at ? ' ' + when(at) : ''));
    if (l.terms_key) parts.push('Terms: ' + (l.terms_key === 'none' ? 'no guarantee' : termsByKey(l.terms_key)?.name || l.terms_key));
  }
  if (fupSent) parts.push('Follow-up sent ' + when(l.followup_sent_at));
  if (l.no_answer_email_sent_at) parts.push('No-answer email sent ' + when(l.no_answer_email_sent_at));
  if (l.onboarding_sent_at) parts.push('Onboarding + invoice sent ' + when(l.onboarding_sent_at));

  // Onboarding + invoice: once the offer has gone, once per lead.
  const onb = $('el-send-onboarding');
  if (onb) {
    onb.style.display = offerSent ? '' : 'none';
    onb.textContent = l.onboarding_sent_at ? 'Onboarding Sent' : 'Send Onboarding + Invoice';
    onb.disabled = !!l.onboarding_sent_at || !hasEmail;
    onb.style.opacity = onb.disabled ? '.5' : '';
    onb.style.cursor = onb.disabled ? 'default' : '';
  }
  note.textContent = !hasEmail ? 'No email address on this lead' : parts.join(' · ');

  const sent = $('el-sent-emails');
  if (sent) {
    sent.textContent = 'Sent emails';
    db.from('sales_email_log').select('id', { count: 'exact', head: true }).eq('lead_id', l.id)
      .then(({ count }) => { if ($('el-id').value === l.id && count != null) sent.textContent = 'Sent emails (' + count + ')'; });
  }
}

const sendTitle = kind => isOfferKind(kind) ? 'Send ' + offerLabel(kind) : kind === 'followup' ? 'Send Follow-Up' : 'Send Email';
// The draft being sent: the raw template, so it can be re-filled when an admin
// changes who it is sent as, and whether it has been edited since.
let _seDraft = null;

// Who an email goes out as: their name for {rep_name} and the signature, their
// address for {rep_email} and the reply-to. Reps can read their own row.
async function sendAsIdentity(userId, session) {
  let r = _reps.find(x => x.user_id === userId);
  if (!r) {
    const { data } = await db.from('sales_reps').select('user_id,name,email,reply_to_email').eq('user_id', userId).maybeSingle();
    r = data;
  }
  const isMe = userId === session?.user?.id;
  return {
    name:  r?.name || (isMe ? session?.user?.user_metadata?.name : '') || '',
    email: r?.reply_to_email || r?.email || (isMe ? session?.user?.email : '') || '',
  };
}

// The From name: the one in Business Settings with {rep_name} filled in, or
// "{rep_name} at QuoteLeads". With no rep name, just the rest of it.
let _salesFromNameTpl = null;
let _guaranteeText = null;
function fromNameFor(repName) {
  const t = String(_salesFromNameTpl || '').trim() || '{rep_name} at QuoteLeads';
  return repName ? t.replace(/\{rep_name\}/g, repName)
    : (t.replace(/\{rep_name\}\s*(at\s+)?/gi, '').replace(/\s{2,}/g, ' ').replace(/^[\s|,:\-]+/, '').trim() || 'QuoteLeads');
}
function fillSendDraft(identity) {
  _seDraft.identity = identity;
  const { tpl, lead } = _seDraft;
  const vals = {
    first_name:   firstName(lead.name),
    company_name: (lead.company || '').trim(),
    rep_name:     identity.name,
    rep_email:    identity.email,
    // The guarantee stays a placeholder in the message: send-sales-email puts
    // the saved guarantee in when it sends, so nobody can reword it here. It's
    // shown, read-only, under the message. None set: it's left out, gap and all.
    guarantee:    (_guaranteeText || '').trim() ? '{guarantee}' : '',
    // The offer's name and prices, from Offers & pricing.
    ...offerVals(offerByKind(_seDraft.kind)),
  };
  setVal('se-replyto', vals.rep_email || '');
  setVal('se-fromname', fromNameFor(identity.name));
  setVal('se-subject', mergeTemplate(tpl.subject, vals));
  setVal('se-body', mergeTemplate(tpl.body, vals));
  renderSendGuarantee();
  _seDraft.edited = false;
}

async function openSendEmail(kind) {
  const id = $('el-id').value;
  const lead = LEAD_CACHE[id];
  if (!lead) { toast('Open the lead again', true); return; }
  if (!(lead.email || '').trim()) { toast('This lead has no email address', true); return; }
  if (isOfferKind(kind) && !(await ensureOffers(true))) return;
  const tpls = await ensureEmailTemplates(); if (!tpls) return;
  // Which version: the lead's niche if it has one of this email, else the
  // default. Any niche with a version of it can be picked instead.
  const lk = nicheKey(lead.niche);
  const withKind = Object.keys(tpls.niches).filter(n => tpls.niches[n][kind]).sort();
  const tpl = pickTemplate(tpls, kind, lead.niche);
  const pickNiche = withKind.includes(lk) ? lk : '';
  if (!tpl) { toast('No ' + sendTitle(kind).replace(/^Send /, '') + ' template saved yet', true); return; }
  $('se-niche').innerHTML = (tpls.base[kind] ? '<option value="">Default (all niches)</option>' : '')
    + withKind.map(n => `<option value="${esc(n)}">${esc(nicheName(n))}</option>`).join('');
  $('se-niche').value = pickNiche;
  // Fetched each time, so a guarantee changed a minute ago is the one sent.
  {
    const { data: bs } = await db.from('business_settings').select('sales_from_name').limit(1).maybeSingle();
    _salesFromNameTpl = bs?.sales_from_name || '';
  }
  // Terms: an offer picks them here, the default first. Any other email uses
  // the terms this lead was already sent, else the default.
  if (!(await ensureTerms(true))) return;
  const termsSel = $('se-terms'), termsRow = $('se-terms-row');
  if (isOfferKind(kind)) {
    const usable = _salesTerms.filter(termsUsable);
    const def = defaultTerms();
    termsSel.innerHTML = usable.map(t => `<option value="${esc(t.key)}">${esc(t.name)}${t.is_default ? ' (default)' : ''}</option>`).join('')
      + (IS_REP ? '' : '<option value="">No guarantee</option>');
    termsSel.value = def ? def.key : (usable[0]?.key || '');
    termsRow.style.display = '';
  } else {
    termsSel.innerHTML = '';
    termsRow.style.display = 'none';
  }
  _guaranteeText = termsOfferText(isOfferKind(kind) ? termsByKey(termsSel.value) : (lead.terms_key === 'none' ? null : termsByKey(lead.terms_key) || defaultTerms()));

  const { data: { session } } = await db.auth.getSession();
  const myId = session?.user?.id;
  // Admins choose who it goes out as, starting with the lead's rep so an
  // assigned lead is never sent under a blank name. A rep is always themselves.
  let sendAs = myId;
  const fromRow = $('se-from-row');
  if (!IS_REP) {
    const reps = _reps.filter(r => r.active !== false);
    if (lead.owner_id && reps.some(r => r.user_id === lead.owner_id)) sendAs = lead.owner_id;
    const sel = $('se-from');
    sel.innerHTML = reps.map(r => `<option value="${esc(r.user_id)}">${esc(r.name || r.email)}</option>`).join('')
      + (reps.some(r => r.user_id === myId) ? '' : `<option value="${esc(myId)}">Me (${esc(session?.user?.email || '')})</option>`);
    sel.value = sendAs;
    fromRow.style.display = '';
  } else {
    fromRow.style.display = 'none';
  }

  _seDraft = { tpl, lead, kind, niche: $('se-niche').value, edited: false };
  fillSendDraft(await sendAsIdentity(sendAs, session));

  setVal('se-lead-id', id);
  setVal('se-kind', kind);
  renderSendGuarantee();
  setVal('se-to', lead.email);
  setText('se-title', sendTitle(kind));
  setText('se-sub', (lead.name || '') + (lead.company ? ' · ' + lead.company : ''));
  const btn = $('se-send'); btn.disabled = false; btn.textContent = 'Send email';
  closeModal('m-edit-lead');
  $('m-send-email').classList.add('stacked');
  openModal('m-send-email');
}

// Other terms for this offer. The guarantee goes in when it sends, so the
// message only changes if it had no {guarantee} because the last terms had none.
function changeSendTerms() {
  if (!_seDraft) return;
  const t = termsByKey($('se-terms').value);
  const had = !!(_guaranteeText || '').trim();
  _guaranteeText = termsOfferText(t);
  if (!had && _guaranteeText && !_seDraft.edited) fillSendDraft(_seDraft.identity || { name: '', email: '' });
  renderSendGuarantee();
}

async function changeSendAs() {
  if (!_seDraft) return;
  const { data: { session } } = await db.auth.getSession();
  const identity = await sendAsIdentity($('se-from').value, session);
  if (_seDraft.edited) {
    _seDraft.identity = identity;
    setVal('se-replyto', identity.email || '');
    setVal('se-fromname', fromNameFor(identity.name));
    toast('You edited the message, so the signature was left as is. Check it before sending.', true);
    return;
  }
  fillSendDraft(identity);
}
// Another niche's version of the same email. Edits to the draft are lost, so ask.
async function changeSendNiche() {
  if (!_seDraft) return;
  const tpls = await ensureEmailTemplates(); if (!tpls) return;
  const n = $('se-niche').value;
  const tpl = n ? tpls.niches[n]?.[_seDraft.kind] : tpls.base[_seDraft.kind];
  if (!tpl) return;
  if (_seDraft.edited && !confirm('Swap to the ' + (n ? nicheName(n) : 'default') + ' version? Your edits to this draft will be lost.')) {
    $('se-niche').value = _seDraft.niche ?? '';
    return;
  }
  _seDraft.tpl = tpl;
  _seDraft.niche = n;
  fillSendDraft(_seDraft.identity || { name: '', email: '' });
}
// Closing the draft returns you to the lead you opened it from.
function closeSendEmail() {
  const id = $('se-lead-id').value;
  closeModal('m-send-email');
  const l = LEAD_CACHE[id];
  if (l) openEditLead(l);
}

// The guarantee as it will go in, under the message, when the message has the
// {guarantee} placeholder (or should: a rep's offer email can't go without it).
function renderSendGuarantee() {
  const box = $('se-guarantee');
  if (!box) return;
  const g = (_guaranteeText || '').trim();
  const kind = $('se-kind').value;
  const has = $('se-body').value.includes('{guarantee}');
  const missing = !has && IS_REP && g && isOfferKind(kind);
  box.style.display = g && (has || missing) ? '' : 'none';
  setText('se-guarantee-text', g);
  setText('se-guarantee-note', missing
    ? 'The {guarantee} placeholder has been removed from the message. Put {guarantee} back where the guarantee should go: offer emails can\'t be sent without it.'
    : 'Goes in where {guarantee} is in the message. From the terms picked above, set by an admin under Templates > Terms, so it can\'t be changed here.');
  $('se-guarantee-note').style.color = missing ? 'var(--red)' : '';
}

async function sendSalesEmail() {
  const btn = $('se-send');
  const id = $('se-lead-id').value, kind = $('se-kind').value;
  const subject = $('se-subject').value.trim(), body = $('se-body').value.trim();
  if (!subject || !body) { toast('Subject and message are required', true); return; }
  if (IS_REP && isOfferKind(kind) && (_guaranteeText || '').trim() && !body.includes('{guarantee}')) {
    toast('Keep {guarantee} in the message: the guarantee is added when it sends', true); return;
  }
  const fromName = $('se-fromname').value.replace(/[<>"]/g, '').trim();
  const replyTo = $('se-replyto').value.trim();
  if (replyTo && !/^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/.test(replyTo)) { toast('The reply-to address does not look right', true); return; }

  btn.disabled = true; btn.textContent = 'Sending...';
  try {
    const { data: { session } } = await db.auth.getSession();
    const res = await fetch(`${_ep}/functions/v1/send-sales-email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${session.access_token}` },
      body: JSON.stringify({ lead_id: id, kind, subject, body, from_name: fromName, reply_to: replyTo,
        ...(isOfferKind(kind) ? { terms_key: $('se-terms').value || '' } : {}),
        ...(IS_REP ? {} : { send_as: $('se-from').value }) }),
    });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) { toast(out.error || 'Could not send', true); btn.disabled = false; btn.textContent = 'Send email'; return; }

    // Reflect the send locally so the buttons are right the moment the modal
    // closes, rather than waiting on the reload behind it.
    const l = LEAD_CACHE[id];
    if (l) {
      const at = out.sent_at || now();
      if (isOfferKind(kind)) {
        if (kind === 'info') l.info_sent_at = at;
        else if (kind === 'info_5k') l.info_5k_sent_at = at;
        else l.offer_sent_at = l.offer_sent_at || at;
        l.offer_key = offerByKind(kind)?.key || l.offer_key;
        if (out.terms_key) l.terms_key = out.terms_key;
      } else l.followup_sent_at = at;
      renderLeadEmailButtons(l);
    }
    closeSendEmail();
    toast(isOfferKind(kind) ? offerLabel(kind) + ' offer sent ✓' : 'Follow-up sent ✓');
    loadCRM();
  } catch (e) {
    toast('Could not send: ' + (e.message || e), true);
    btn.disabled = false; btn.textContent = 'Send email';
  }
}

/* ═══ SEND ONBOARDING + INVOICE ═══
   For a lead who has said yes to the offer: raises their build invoice and
   sends it with the onboarding email (Templates: onboarding) in one go, from
   the lead. A preview first; send-invoice decides who may send it (a rep, for
   their own lead only) and that it goes once. A failed send keeps the invoice
   as a draft, and trying again reuses it rather than raising another. */
let _soLead = null;

// A plan on Send Onboarding + Invoice is an offer: its build fee and invoice line.
function onboardingPlan(key) {
  const o = offerByKey(key) || (_offers || [])[0] || null;
  return { fee: Number(o?.build_fee ?? 0), desc: o?.invoice_desc || `QuoteLeads ${o?.name || 'Standard'} - lead system build + first 30 days management` };
}
function onboardingInvoice() {
  const l = _soLead;
  const plan = onboardingPlan($('so-plan').value);
  const sub = Math.max(0, parseFloat($('so-amount').value) || 0);
  const gst = Math.round(sub * 10) / 100;
  const today = new Date().toISOString().slice(0, 10);
  return {
    lead_id: l.id,
    client_id: null,
    client_name: l.company ? `${l.name || ''} - ${l.company}`.trim() : (l.name || 'Lead'),
    client_email: $('so-to').value.trim(),
    offer_type: 'managed',
    vertical: l.niche || '',
    line_items: [{ description: $('so-desc').value.trim() || plan.desc, qty: 1, unit_price: sub, line_total: sub }],
    subtotal: sub, gst_type: 'exclusive', gst_amount: gst, total: sub + gst,
    payment_details: null,
    status: 'draft',
    invoice_date: today,
    due_date: $('so-due').value || today,
    updated_at: new Date().toISOString(),
  };
}

function renderOnboardingTotal() {
  const sub = Math.max(0, parseFloat($('so-amount').value) || 0);
  const m = n => '$' + n.toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  setText('so-total', `Invoice total ${m(sub * 1.1)} (${m(sub)} + ${m(sub * 0.1)} GST)`);
}

function changeOnboardingPlan() {
  const plan = onboardingPlan($('so-plan').value);
  setVal('so-amount', plan.fee);
  setVal('so-desc', plan.desc);
  renderOnboardingTotal();
}

async function openSendOnboarding() {
  const id = $('el-id').value;
  const lead = LEAD_CACHE[id];
  if (!lead) { toast('Open the lead again', true); return; }
  if (!(lead.email || '').trim()) { toast('This lead has no email address', true); return; }
  if (!leadOfferKey(lead)) { toast('Send the offer first', true); return; }
  if (!(await ensureOffers(true))) return;
  if (lead.onboarding_sent_at) { toast('Onboarding has already been sent to this lead', true); return; }
  const tpls = await ensureEmailTemplates(); if (!tpls) return;
  const tpl = pickTemplate(tpls, 'onboarding', lead.niche);
  if (!tpl) { toast('No onboarding template saved yet (Templates)', true); return; }

  // Signed as the lead's rep, the way the offer was.
  const { data: { session } } = await db.auth.getSession();
  const identity = await sendAsIdentity(IS_REP ? session?.user?.id : (lead.owner_id || session?.user?.id), session);
  _soLead = lead;
  setVal('so-lead-id', id);
  setText('so-sub', (lead.name || '') + (lead.company ? ' · ' + lead.company : ''));
  const sentKey = leadOfferKey(lead);
  $('so-plan').innerHTML = _offers.filter(o => o.active || o.key === sentKey).map(o => {
    const m = [o.build_fee != null ? offerMoney(o.build_fee) + ' + GST build' : '', o.monthly_fee != null ? offerMoney(o.monthly_fee) + '/month + GST' : ''].filter(Boolean).join(', then ');
    return `<option value="${esc(o.key)}">${esc(o.name)}${m ? ': ' + esc(m) : ''}</option>`;
  }).join('');
  setVal('so-plan', offerByKey(sentKey) ? sentKey : (_offers[0]?.key || ''));
  changeOnboardingPlan();
  setVal('so-due', new Date().toISOString().slice(0, 10));
  setVal('so-to', lead.email);
  $('so-to').readOnly = IS_REP;   // a rep sends to the lead's own address
  const vals = { first_name: firstName(lead.name), company_name: (lead.company || '').trim(), rep_name: identity.name, rep_email: identity.email };
  setVal('so-subject', mergeTemplate(tpl.subject, vals));
  setVal('so-body', mergeTemplate(tpl.body, vals));
  const btn = $('so-send'); btn.disabled = false; btn.textContent = 'Send';
  closeModal('m-edit-lead');
  $('m-send-onboarding').classList.add('stacked');
  openModal('m-send-onboarding');
}

function closeSendOnboarding() {
  const id = $('so-lead-id').value;
  closeModal('m-send-onboarding');
  const l = LEAD_CACHE[id];
  if (l) openEditLead(l);
}

// The PDF as it will be attached, from what's in the form, without saving.
async function previewOnboardingInvoice() {
  if (!_soLead) return;
  await downloadInvoicePDF({ ...onboardingInvoice(), invoice_number: 'PREVIEW' });
}

// While sending: a popup the closer can't click away, and the browser asks
// before the tab is closed or reloaded, because the PDF is built here.
const _soBlockUnload = (e) => { e.preventDefault(); e.returnValue = ''; };
function onboardingSending(step) {
  const el = $('so-sending');
  if (step) {
    setText('so-sending-step', step);
    if (el.style.display !== 'flex') { el.style.display = 'flex'; window.addEventListener('beforeunload', _soBlockUnload); }
  } else {
    el.style.display = 'none';
    window.removeEventListener('beforeunload', _soBlockUnload);
  }
}

async function sendOnboarding() {
  if (!_soLead) return;
  const to = $('so-to').value.trim();
  const subject = $('so-subject').value.trim(), message = $('so-body').value.trim();
  if (!/^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/.test(to)) { toast('Enter the email address to send it to', true); return; }
  if (!subject || !message) { toast('Subject and message are required', true); return; }
  if (!(parseFloat($('so-amount').value) > 0)) { toast('Enter the build fee', true); return; }
  const btn = $('so-send');
  btn.disabled = true; btn.textContent = 'Sending...';
  onboardingSending('Creating the invoice');
  try {
    // Reuse this lead's unsent build invoice if an earlier try got that far.
    const payload = onboardingInvoice();
    const { data: drafts } = await db.from('invoices').select('id').eq('lead_id', payload.lead_id)
      .eq('status', 'draft').is('sent_at', null).order('created_at', { ascending: false }).limit(1);
    const res = drafts?.[0]
      ? await db.from('invoices').update(payload).eq('id', drafts[0].id).select().single()
      : await db.from('invoices').insert(payload).select().single();
    if (res.error) throw new Error(res.error.message);
    const inv = res.data;
    onboardingSending('Building the invoice PDF');
    const pdf = await downloadInvoicePDF(inv, false, true);
    onboardingSending('Sending the email');
    const { data: { session } } = await db.auth.getSession();
    if (!session) throw new Error('Not logged in');
    const r = await fetch(_ep + '/functions/v1/send-invoice', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + session.access_token },
      body: JSON.stringify({ invoice_id: inv.id, to, subject, message, pdf_base64: pdf, onboarding: true }),
    });
    const out = await r.json().catch(() => ({}));
    if (!r.ok || !out.ok) throw new Error(out.error || ('send-invoice ' + r.status));
    const l = LEAD_CACHE[_soLead.id];
    if (l) l.onboarding_sent_at = out.sent_at || now();
    onboardingSending(null);
    closeSendOnboarding();
    toast(`Onboarding + invoice ${inv.invoice_number || ''} sent to ${out.to} ✓`);
    loadCRM();
    if (typeof loadInvoices === 'function') loadInvoices();
  } catch (e) {
    onboardingSending(null);
    toast('Not sent: ' + (e instanceof Error ? e.message : String(e)), true);
    btn.disabled = false; btn.textContent = 'Send';
  }
}

/* ═══ WON LEAD → QUOTELEADSHQ CLIENT ═══
   Creating the account emails the client their password-setup link, so it is
   behind an explicit button and a confirm rather than the stage change: a
   mis-dragged card must not be able to email a customer. The lead carries
   hq_company_id once it is done, which is what stops a second account - not
   the disabled button, which only knows about one browser tab. */
let _hqVas = null;
function renderHqRow() {
  const row = $('el-hq-row'); if (!row) return;
  const l = LEAD_CACHE[$('el-id').value] || {};
  const stage = $('el-stage').value;
  const show = !IS_REP && stage === 'closed_won';
  row.style.display = show ? '' : 'none';
  if (!show) return;

  const created = !!l.hq_company_id;
  const assigned = !!l.hq_va_user_id;
  const btn = $('el-hq-create'), sel = $('el-hq-va'), asg = $('el-hq-assign'), note = $('el-hq-note');

  btn.textContent = created ? 'HQ Account Created' : 'Create HQ account';
  btn.disabled = created || !(l.email || '').trim();
  btn.style.opacity = btn.disabled ? '.5' : '';
  sel.style.display = created ? '' : 'none';
  asg.style.display = created ? '' : 'none';
  if (created) { ensureHqVaOptions(); sel.value = l.hq_va_user_id || ''; }

  const when = d => d ? new Date(d).toLocaleDateString('en-AU') : '';
  note.textContent = !(l.email || '').trim()
    ? 'Add an email address before creating the account'
    : !created
      ? 'Creates their QuoteLeadsHQ login and emails them a password-setup link.'
      : assigned
        ? `Account created ${when(l.hq_account_created_at)} · VA assigned ${when(l.hq_va_assigned_at)}`
        : `Account created ${when(l.hq_account_created_at)} · assign a VA and they get an email to check scope and introduce themselves`;
}

async function callHq(action, payload) {
  const { data: { session } } = await db.auth.getSession();
  const res = await fetch(`${_ep}/functions/v1/sync-to-hq`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${session.access_token}` },
    body: JSON.stringify({ action, ...payload }),
  });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(out.error || 'ql-hq call failed');
  return out;
}

async function ensureHqVaOptions() {
  const sel = $('el-hq-va'); if (!sel) return;
  if (_hqVas) return;
  try {
    const out = await callHq('list_vas', {});
    _hqVas = out.vas || [];
    const cur = sel.value;
    sel.innerHTML = '<option value="">Assign a VA…</option>' +
      _hqVas.map(v => `<option value="${esc(v.id)}">${esc(v.name || v.id)} (${v.assigned})</option>`).join('');
    sel.value = cur;
  } catch (e) { /* leave the picker empty; the note explains the state */ }
}

async function createHqAccount() {
  const id = $('el-id').value, l = LEAD_CACHE[id] || {};
  if (!confirm(`Create a QuoteLeadsHQ account for ${l.name || 'this lead'}?\n\n${l.email} will be emailed a link to set their password.`)) return;
  const btn = $('el-hq-create');
  btn.disabled = true; btn.textContent = 'Creating...';
  try {
    const out = await callHq('create_hq_account', { lead_id: id });
    l.hq_company_id = out.company_id;
    l.hq_account_created_at = now();
    renderHqRow();
    toast(out.existing ? 'Linked to their existing HQ account ✓' : 'HQ account created ✓');
    loadCRM();
  } catch (e) {
    toast(e.message, true);
    renderHqRow();
  }
}

async function assignHqVa() {
  const id = $('el-id').value, vaId = $('el-hq-va').value;
  if (!vaId) { toast('Pick a VA first', true); return; }
  const asg = $('el-hq-assign');
  asg.disabled = true; asg.textContent = 'Assigning...';
  try {
    const out = await callHq('assign_va', { lead_id: id, va_user_id: vaId });
    const l = LEAD_CACHE[id] || {};
    l.hq_va_user_id = vaId; l.hq_va_assigned_at = now();
    toast(out.notified ? 'VA assigned and notified ✓' : 'VA assigned ✓');
  } catch (e) {
    toast(e.message, true);
  }
  asg.disabled = false; asg.textContent = 'Assign';
  renderHqRow();
}

function checkConvertBanner() {
  // Converting a lead spins up a client record - out of scope for reps.
  const stage = $('el-stage').value;
  $('convert-banner').style.display = (!IS_REP && stage === 'closed_won') ? 'block' : 'none';
  if (!IS_REP && stage === 'closed_won') refreshBuildFeeNote();
  renderHqRow();
}

// A won deal's build fee can count in Financials before the client exists:
// it is logged to managed_order_log against the lead, with no client. Convert
// to Managed Ads later and that same row is handed to the new client, so the
// fee is never logged twice.
async function refreshBuildFeeNote() {
  const id = $('el-id').value, btn = $('el-fee-btn'), note = $('el-fee-note');
  if (!id || !btn) return;
  const { data } = await db.from('managed_order_log').select('amount,order_date').eq('lead_id', id).limit(1);
  if ($('el-id').value !== id) return;
  const row = (data || [])[0];
  if (row) {
    btn.style.display = 'none';
    note.textContent = 'Build fee ' + fmt(row.amount) + ' logged ' + new Date(row.order_date + 'T00:00:00').toLocaleDateString('en-AU', { day: 'numeric', month: 'short' }) + ' - counted in Financials.';
  } else {
    btn.style.display = '';
    note.textContent = 'Counts the Build Fee below in Financials now. Converting later will not log it twice.';
  }
}
async function logBuildFee() {
  const id = $('el-id').value;
  const value = parseFloat($('el-value').value) || 0;
  if (!(value > 0)) { toast('Enter the Build Fee first', true); return; }
  const { data: have } = await db.from('managed_order_log').select('id').eq('lead_id', id).limit(1);
  if ((have || []).length) { toast('Build fee already logged for this deal'); refreshBuildFeeNote(); return; }
  const { error } = await db.from('managed_order_log').insert([{
    lead_id: id, client_id: null, description: 'Build Fee', amount: value, order_date: localDateStr(), created_at: now(),
  }]);
  if (error) { toast('Could not log the fee: ' + error.message, true); return; }
  await db.from('leads').update({ value, updated_at: now() }).eq('id', id);
  toast(fmt(value) + ' build fee logged - in Financials now');
  refreshBuildFeeNote();
}
// Stage saves the moment it is picked - the same write dragging the card
// between kanban columns makes, so the two routes behave alike. Everything
// else in this modal still waits for Save changes; only the stage jumps the
// queue, because it is the one field both reps and admins open a lead purely
// to flip, and making them confirm it twice was friction with nothing behind
// it. Nothing the user has typed into the other fields is written here.
let _stageSaving = false;
async function saveStageNow() {
  const sel = $('el-stage'); if (!sel) return;
  const id = $('el-id').value;
  const stage = sel.value;
  const prev = $('el-stage-orig').value;
  if (!id || !stage || stage === prev || _stageSaving) return;

  _stageSaving = true; sel.disabled = true;
  let error;
  if (IS_REP) {
    // Reps write through the guarded RPC - the leads UPDATE policy blocks them
    // outright, exactly as it does on the Save changes path and on drag.
    ({ error } = await db.rpc('rep_update_lead_stage', { p_lead_id: id, p_stage: stage }));
  } else {
    const upd = { stage, updated_at: now() };
    if (['call_back','proposal','closed_won'].includes(stage)) upd.contactable = true;
    if (prev === 'closed_won') upd.lead_type = null;
    ({ error } = await db.from('leads').update(upd).eq('id', id));
  }
  _stageSaving = false; sel.disabled = false;

  if (error) {
    // Put the dropdown back where it was, so it never shows a stage the row
    // does not have.
    sel.value = prev; checkConvertBanner();
    toast('Stage not saved: ' + error.message, true);
    return;
  }
  setVal('el-stage-orig', stage);
  // Mirror the auto-contactable the write just made, so a later Save changes
  // from the still-open modal does not put a stale value back.
  if (['call_back','proposal','closed_won'].includes(stage)) setVal('el-contactable','true');
  // The move can push the follow-up date forward (leads_push_followup: 2 days
  // for Proposal). Show the new date, or Save changes writes the old one back
  // and the lead shows "follow-up due" straight away.
  // Moving out of New Lead also logs a contact (leads_contacted_on_first_move),
  // so pick up the new last-contacted date and count as well.
  const { data: fu } = await db.from('leads').select('next_followup,last_contact,contact_count').eq('id', id).maybeSingle();
  if (fu && $('el-id').value === id) {
    setVal('el-next-followup', fu.next_followup || '');
    const lc = fu.last_contact ? sydneyDate(fu.last_contact) : '';
    setVal('el-last-contact', lc); setVal('el-last-contact-orig', lc);
    setVal('el-contact-count-orig', String(fu.contact_count || 0));
  }
  toast('→ ' + stageLabel(stage));
  loadCRM();
}
function openEditLead(l) {
  setVal('el-id',l.id);setVal('el-name',l.name);setVal('el-company',l.company);
  setVal('el-email',l.email);setVal('el-phone',l.phone);setVal('el-niche',l.niche||'');fillNicheList();
  // Legacy stages (onboarding / proposal_sent) predate the six
  // kanban columns and are still on real rows. Setting a <select> to a value it
  // has no option for leaves it blank, and saving would then write an empty
  // stage - so carry the current value in as an option and let it round-trip.
  const stageSel = $('el-stage');
  if (stageSel) {
    stageSel.querySelectorAll('option[data-legacy]').forEach(o => o.remove());
    if (l.stage && !Array.from(stageSel.options).some(o => o.value === l.stage)) {
      const o = document.createElement('option');
      o.value = l.stage; o.textContent = stageLabel(l.stage); o.dataset.legacy = '1';
      stageSel.appendChild(o);
    }
  }
  setVal('el-stage',l.stage);
  setVal('el-stage-orig',l.stage||'');
  setVal('el-value',l.value);
  setSourceKeep('el-source',l.source);setVal('el-notes',l.notes);
  setVal('el-contactable',l.contactable===true?'true':l.contactable===false?'false':'');
  // Sydney date: the UTC one is the day before for any morning contact.
  const lc = l.last_contact ? sydneyDate(l.last_contact) : '';
  setVal('el-last-contact', lc);
  setVal('el-last-contact-orig', lc);
  setVal('el-contact-count-orig', l.contact_count != null ? String(l.contact_count) : '0');
  setVal('el-next-followup', l.next_followup || '');
  setText('edit-lead-sub',(l.name||'')+(l.company?' · '+l.company:''));
  if (!IS_REP) ensureRepOptions().then(() => setVal('el-owner', l.owner_id || ''));
  // Reps view lead details read-only apart from Stage, which they may change
  // here as well as by dragging the card (drag needs a mouse - on a phone the
  // modal is the only way).
  ['el-name','el-company','el-email','el-phone','el-source','el-notes','el-contactable','el-last-contact','el-next-followup'].forEach(id => {
    const e = $(id); if (e) e.disabled = IS_REP;
  });
  const saveBtn = $('el-save');
  // Reps only have the stage to change and it has already saved itself by the
  // time they reach the button, so it closes rather than promising a save.
  if (saveBtn) saveBtn.textContent = IS_REP ? 'Done' : 'Save changes';
  checkConvertBanner();
  renderHqRow();
  renderLeadEmailButtons(l);
  openModal('m-edit-lead');
}

// Fill the Edit-Lead owner dropdown with the current sales reps (admin only).
async function ensureRepOptions() {
  if (IS_REP) return;
  const sel = $('el-owner'); if (!sel) return;
  if (!_reps.length) {
    try { const r = await callRepEdge('list_reps'); _reps = r.reps || []; } catch (e) { /* leave unassigned-only */ }
  }
  const cur = sel.value;
  sel.innerHTML = '<option value="">- Unassigned</option>' +
    _reps.map(r => `<option value="${r.user_id}">${esc(r.name || r.email)}${r.active ? '' : ' (inactive)'}</option>`).join('');
  sel.value = cur;
}
// Ticks off a "follow-up due" flag: logs the contact and clears the follow-up
// date (mark_followup_done), so the card's flag goes. Reps can do their own.
async function markFollowupDone(e,id) {
  e.stopPropagation();
  const {error}=await db.rpc('mark_followup_done',{p_lead:id});
  if (error) { toast('Error: '+error.message,true); return; }
  toast('Follow-up done ✓');
  loadCRM();
}
async function toggleContactable(e,id,value) {
  e.stopPropagation();
  if (IS_REP) return;   // reps are view-only
  const {error}=await db.from('leads').update({contactable:value,updated_at:now()}).eq('id',id);
  if (error) { toast('Error: '+error.message,true); return; }
  loadCRM();
}
async function convertLead(targetType) {
  const id = $('el-id').value;
  const name = $('el-name').value.trim();
  const company = $('el-company').value.trim();
  const email = $('el-email').value.trim();
  const phone = $('el-phone').value.trim();
  const value = parseFloat($('el-value').value) || 0;
  await db.from('leads').update({stage:'closed_won',lead_type:targetType,updated_at:now()}).eq('id',id);
  let clientData;
  if (targetType === 'ppl') {
    clientData = {type:'ppl',company_name:company||name,contact_name:name,email,phone,lead_price:0,stage:'active_client',created_at:now()};
  } else {
    // management_fee is the monthly retainer and drives MRR, so it starts at 0
    // and is set on the client once the real recurring figure is agreed. The
    // build fee below is a one-off and belongs in the order log instead.
    clientData = {type:'managed',company_name:company||name,contact_name:name,email,phone,management_fee:0,stage:'active',created_at:now()};
  }
  // The new client's id comes back so the build fee can be logged against it.
  const {data: created, error} = await db.from('clients').insert([clientData]).select('id').single();
  if (error) { toast('Client creation failed: '+error.message, true); return; }

  // The build fee is a one-off, so it is logged as a custom order rather than
  // left sitting in the lead record where nothing bills from it. It is NOT
  // written to management_fee: that field is the monthly retainer and feeds
  // MRR, so a one-off charge landing there would count itself as recurring
  // revenue every month forever, on top of this order.
  let feeLogged = false;
  // A fee already logged from the pipeline goes to the new client as it is.
  const {data: preFee} = targetType === 'managed' && created?.id
    ? await db.from('managed_order_log').select('id').eq('lead_id', id).is('client_id', null).limit(1)
    : {data: []};
  if ((preFee || []).length) {
    const {error: moveErr} = await db.from('managed_order_log').update({client_id: created.id}).eq('id', preFee[0].id);
    if (moveErr) toast('Client created, but the logged build fee was not attached: '+moveErr.message, true);
    else feeLogged = true;
  } else if (targetType === 'managed' && value > 0 && created?.id) {
    const {error: ordErr} = await db.from('managed_order_log').insert([{
      client_id: created.id,
      lead_id: id,
      description: 'Build Fee',
      amount: value,
      order_date: localDateStr(),
      created_at: now(),
    }]);
    // Best effort: the client exists either way, and failing the whole
    // conversion over the log line would leave a half-converted lead behind.
    if (ordErr) toast('Client created, but the build fee did not log: '+ordErr.message, true);
    else feeLogged = true;
  }

  closeModal('m-edit-lead');
  toast(targetType === 'ppl'
    ? '✓ Moved to PPL Clients'
    : `✓ Moved to Managed Ads${feeLogged ? ` - ${fmt(value)} build fee logged` : ''}`);
  loadCRM();
  if (targetType==='ppl') loadPPL(); else loadManaged();
  setTimeout(() => {
    const target = targetType === 'ppl' ? 'ppl' : 'managed';
    const btn = document.querySelector(`[data-panel="${target}"]`);
    nav(target, btn);
  }, 800);
}
async function updateLead() {
  const id=$('el-id').value;
  const stage=$('el-stage').value;
  if (IS_REP) {
    // Stage and nothing else, and the dropdown saves on change, so there is
    // usually nothing left to write by the time the button is pressed.
    if (stage === $('el-stage-orig').value) { closeModal('m-edit-lead'); return; }
    // Enforced server-side, not here: the leads UPDATE policy blocks reps
    // outright, so this guarded RPC is the only write they can make - it
    // re-checks that the caller is a rep who owns the lead.
    const {error}=await db.rpc('rep_update_lead_stage',{p_lead_id:id,p_stage:stage});
    if (error) { toast('Error: '+error.message,true); return; }
    closeModal('m-edit-lead'); loadCRM(); toast('→ '+stageLabel(stage));
    return;
  }
  const cRaw=$('el-contactable').value;
  const autoContactable=['call_back','proposal','closed_won'].includes(stage);
  const contactable=autoContactable?true:cRaw==='true'?true:cRaw==='false'?false:null;
  const newLastContact = $('el-last-contact').value || null;
  const origLastContact = $('el-last-contact-orig').value || null;
  const origCount = parseInt($('el-contact-count-orig').value||'0', 10) || 0;
  const contactIncrement = (newLastContact && (!origLastContact || newLastContact > origLastContact)) ? 1 : 0;
  // Last Contacted is written only when it was changed, so Save never
  // rewrites a stored time as midnight. Today means now; another day, midday.
  const lastContactPatch = newLastContact === origLastContact ? {} : {
    last_contact: !newLastContact ? null
      : newLastContact === sydneyToday() ? new Date().toISOString()
      : newLastContact + 'T12:00:00+10:00' };
  const d={name:$('el-name').value.trim(),company:$('el-company').value.trim(),niche:$('el-niche').value.trim(),email:$('el-email').value.trim(),phone:$('el-phone').value.trim(),stage,value:parseFloat($('el-value').value)||null,source:$('el-source').value,notes:$('el-notes').value.trim(),contactable,...lastContactPatch,next_followup:$('el-next-followup').value||null,contact_count:origCount+contactIncrement,updated_at:now()};
  // Only full users can (re)assign a lead's owner; reps can't touch it.
  if (!IS_REP) d.owner_id = $('el-owner').value || null;
  if (!d.name) { toast('Name required',true); return; }
  const {error}=await db.from('leads').update(d).eq('id',id);
  if (error) { toast('Error: '+error.message,true); return; }
  closeModal('m-edit-lead'); loadCRM(); toast('Lead updated ✓');
}
async function deleteLead() {
  if (!confirm('Delete this lead?')) return;
  const {error}=await db.from('leads').delete().eq('id',$('el-id').value);
  if (error) { toast('Error: '+error.message,true); return; }
  closeModal('m-edit-lead'); loadCRM(); toast('Lead deleted');
}
async function saveLead() {
  const name=$('l-name').value.trim();
  if (!name) { toast('Contact name required',true); return; }
  const {data,error}=await db.rpc('add_lead',{
    p_name:name,
    p_company:$('l-company').value.trim()||null,
    p_email:$('l-email').value.trim()||null,
    p_phone:$('l-phone').value.trim()||null,
    p_stage:$('l-stage').value,
    p_lead_type:'managed',
    p_value:parseFloat($('l-value').value)||null,
    p_source:$('l-source').value||null,
    p_notes:$('l-notes').value.trim()||null,
  });
  if (error) { toast('DB error: '+error.message,true); return; }
  if (data?.duplicate) { toast('A lead with that name and contact already exists',true); return; }
  ['l-name','l-company','l-email','l-phone','l-value','l-notes'].forEach(id=>{$(id).value='';});
  setVal('l-stage','new_lead');
  closeModal('m-lead'); loadCRM(); toast('Lead saved ✓');
}

// Set a Source dropdown without losing a value it has no option for (e.g. a
// lowercase 'website' from an online purchase): saving the form must never
// silently change where a lead came from, since Meta reporting reads it.
function setSourceKeep(id, v) {
  const sel = $(id); if (!sel) return;
  const val = v == null ? '' : String(v);
  if (![...sel.options].some(o => o.value === val)) {
    const o = document.createElement('option'); o.value = val; o.textContent = val; sel.appendChild(o);
  }
  sel.value = val;
}
