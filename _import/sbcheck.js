const URL_ = 'https://ktcbxjgsqqircqvbgjsp.supabase.co';
const KEY_ = 'sb_publishable_pHJBoG2f1uITcOirpUhW9g_sC8R1C_E';
const H = { apikey: KEY_, Authorization: 'Bearer ' + KEY_, 'Content-Type': 'application/json' };
async function get(t, q) {
  const r = await fetch(`${URL_}/rest/v1/${t}?${q || 'select=*'}`, { headers: Object.assign({ 'Accept-Profile': 'public' }, H) });
  if (!r.ok) throw new Error(t + ' ' + r.status + ' ' + await r.text());
  return r.json();
}
(async () => {
  const st = await get('settings', 'select=key,value&order=key');
  console.log('settings ' + st.length);
  st.slice(0, 80).forEach(s => console.log('  ' + s.key + ' = ' + String(s.value).slice(0, 60)));
  const sc = await get('schools', 'select=*');
  console.log('schools ' + sc.length);
})();
