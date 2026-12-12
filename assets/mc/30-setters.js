'use strict';
// ── Setters (Team > Setters) ───────────────────────────────────────────────
// Admin creates and manages setter logins through setter-api. A setter signs
// in to Mission Control and sees only Pay per appointment (the booking queue).

let settersList = [];

async function callSetterApi(action, payload = {}) {
  const { data: sess } = await db.auth.getSession();
  const res = await fetch(`${_ep}/functions/v1/setter-api`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sess?.session?.access_token}` },
    body: JSON.stringify({ action, ...payload }),
  });
  const data = await res.json().catch(() => ({ error: 'bad_response' }));
  if (data.error) throw new Error(data.error);
  return data;
}

async function loadSetters() {
  const tb = $('setters-body');
  try {
    const { setters } = await callSetterApi('list_setters');
    settersList = setters || [];
  } catch (e) {
    tb.innerHTML = `<tr><td colspan="6" class="empty">Could not load setters: ${esc(e.message)}</td></tr>`;
    return;
  }
  setText('setter-kpi-total', settersList.length);
  setText('setter-kpi-active', settersList.filter(s => s.active).length);
  setText('setter-kpi-month', settersList.reduce((n, s) => n + (s.booked_month || 0), 0));
  if (!settersList.length) { tb.innerHTML = '<tr><td colspan="6" class="empty">No setters yet. Add one to give them access to the booking queue.</td></tr>'; return; }
  tb.innerHTML = settersList.map(s => `<tr>
    <td><b>${esc(s.name || '-')}</b><br><span style="color:var(--ink3);font-size:12px">${esc(s.email)}</span></td>
    <td style="font-family:var(--mono)">${esc(s.phone || '-')}</td>
    <td style="font-family:var(--mono)">${s.booked_month || 0}</td>
    <td style="font-family:var(--mono)">${s.booked_total || 0}</td>
    <td>${s.active ? '<span style="color:var(--grn)">Active</span>' : '<span style="color:var(--ink3)">Disabled</span>'}</td>
    <td style="white-space:nowrap">
      <button class="btn btn-xs" onclick="openSetterModal('${s.user_id}')">Edit</button>
      <button class="btn btn-xs" onclick="resetSetterPassword('${s.user_id}')">Reset password</button>
      <button class="btn btn-xs" onclick="toggleSetter('${s.user_id}', ${!s.active})">${s.active ? 'Disable' : 'Enable'}</button>
      <button class="btn btn-xs" style="color:var(--red)" onclick="deleteSetter('${s.user_id}')">Delete</button>
    </td>
  </tr>`).join('');
}

function openSetterModal(id) {
  const s = settersList.find(x => x.user_id === id) || {};
  $('setter-id').value = s.user_id || '';
  $('setter-title').textContent = s.user_id ? 'Edit Network setter' : 'New Network setter';
  $('setter-name').value = s.name || '';
  $('setter-email').value = s.email || '';
  $('setter-email').disabled = !!s.user_id;
  $('setter-phone').value = s.phone || '';
  $('setter-pass').value = '';
  $('setter-pass-row').style.display = s.user_id ? 'none' : '';
  openModal('m-setter');
}

async function saveSetter() {
  const id = $('setter-id').value;
  const name = $('setter-name').value.trim(), email = $('setter-email').value.trim(), phone = $('setter-phone').value.trim();
  try {
    if (id) {
      await callSetterApi('update_setter', { user_id: id, name, phone });
      toast('Setter updated');
    } else {
      const password = $('setter-pass').value;
      if (!name || !email) { toast('Enter a name and email', true); return; }
      if (password.length < 8) { toast('Password must be at least 8 characters', true); return; }
      await callSetterApi('create_setter', { name, email, phone, password });
      toast(`Setter created. They sign in at Mission Control with ${email}.`);
    }
    closeModal('m-setter');
    loadSetters();
  } catch (e) { toast(e.message, true); }
}

async function resetSetterPassword(id) {
  const s = settersList.find(x => x.user_id === id);
  const password = prompt(`New password for ${s?.name || s?.email} (at least 8 characters)`);
  if (password === null) return;
  try { await callSetterApi('set_password', { user_id: id, password }); toast('Password updated'); }
  catch (e) { toast(e.message, true); }
}

async function toggleSetter(id, active) {
  try { await callSetterApi('set_active', { user_id: id, active }); toast(active ? 'Setter enabled' : 'Setter disabled. They can no longer sign in.'); loadSetters(); }
  catch (e) { toast(e.message, true); }
}

async function deleteSetter(id) {
  const s = settersList.find(x => x.user_id === id);
  if (!confirm(`Delete ${s?.name || s?.email}? Their login is removed permanently. Visits they booked stay on record.`)) return;
  try { await callSetterApi('delete_setter', { user_id: id }); toast('Setter deleted'); loadSetters(); }
  catch (e) { toast(e.message, true); }
}
