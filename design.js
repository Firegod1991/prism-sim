// The rover design screen: every number the simulator uses, grouped, with its unit
// and source, a live set of design checks, and load, save and share.
import { FIELDS, getPath, normalise, defaultDesign, saveDesign, encode, checks, isPrism } from './rover.js';

const esc = (t) => String(t).replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
const fmt = (v, d = 1) => (isFinite(v) ? (+v).toFixed(d) : 'no surplus');

export function openDesigner(current) {
  let d = normalise(current);
  const root = document.createElement('div');
  root.id = 'dz';
  const groups = [...new Set(FIELDS.map((f) => f[0]))];
  root.innerHTML = `
    <div class="dzbox">
      <div class="dzhead">
        <div><div class="dzkick">Rover design</div><div class="dztitle" id="dzName"></div></div>
        <button id="dzClose" class="dzx" title="Close without applying">Close</button>
      </div>
      <p class="dzlead">Every number the simulator uses to model the rover. Change any of them, or load a
        design file, and both the mission and explore mode run on it. Sources show under each value.
        The 3D model is the Prism rover stretched to your chassis, wheels and panels.</p>
      <div class="dzbar">
        <button id="dzApply">Apply and drive</button>
        <button id="dzLink" class="g">Copy share link</button>
        <button id="dzSave" class="g">Save design file</button>
        <label class="dzfile g">Load design file<input id="dzLoad" type="file" accept=".json,application/json"></label>
        <button id="dzReset" class="g">Back to Prism</button>
        <span id="dzMsg"></span>
      </div>
      <div class="dzchk" id="dzChecks"></div>
      <div class="dzform">${groups.map((g) => `
        <details class="dzg" ${g === 'Rover' || g === 'Battery' ? 'open' : ''}><summary>${g}</summary>
          ${FIELDS.filter((f) => f[0] === g).map(([, path, label, unit, def, mn, mx, src]) => `
            <label class="dzf"><span class="dzl">${esc(label)}${unit ? ' <i>' + esc(unit) + '</i>' : ''}</span>
              <input data-p="${path}" ${typeof def === 'number' ? `type="number" step="any" min="${mn}" max="${mx}" inputmode="decimal"` : 'type="text" maxlength="120"'}>
              <span class="dzs">${esc(src)}${typeof def === 'number' ? ' · Prism ' + def : ''}</span></label>`).join('')}
        </details>`).join('')}
      </div>
    </div>`;
  document.body.appendChild(root);
  const $ = (id) => root.querySelector('#' + id);
  const inputs = [...root.querySelectorAll('input[data-p]')];
  const fill = () => {
    for (const el of inputs) {
      const v = getPath(d, el.dataset.p);
      el.value = v;
      const def = getPath(defaultDesign(), el.dataset.p);
      el.classList.toggle('chg', v !== def);
    }
    $('dzName').textContent = d.name;
    renderChecks();
  };
  const renderChecks = () => {
    const c = checks(d);
    const row = (k, v, bad) => `<div class="dzc${bad ? ' bad' : ''}"><span>${k}</span><b>${v}</b></div>`;
    $('dzChecks').innerHTML =
      row('Weight on the Moon', fmt(c.weight_N, 0) + ' N')
      + row('Battery, nominal and usable at the bus', fmt(c.battery_nominal_Wh / 1000, 2) + ' / ' + fmt(c.battery_usable_Wh / 1000, 2) + ' kWh')
      + row('Bus voltage, nominal', fmt(c.bus_V, 1) + ' V')
      + row('One panel, clean and after dust', fmt(c.panel_clean_W, 0) + ' / ' + fmt(c.panel_dust_W, 0) + ' W')
      + row('Both panels to the sun, at the bus', fmt(c.both_panels_bus_W, 0) + ' W')
      + row('Parked load, drilling load', fmt(c.parked_W, 0) + ' / ' + fmt(c.drilling_W, 0) + ' W')
      + row('Recharge 20 to 100 percent, both panels', isFinite(c.recharge_h) ? fmt(c.recharge_h, 1) + ' h' : 'never, load exceeds the array', !isFinite(c.recharge_h) || c.recharge_h > 48)
      + row('Time at the drilling load, 30 percent reserve', fmt(c.psr_hours_at_drilling, 1) + ' h', c.psr_hours_at_drilling < 4)
      + row('17.5 day night at the hibernation load', fmt(c.night_Wh / 1000, 2) + ' kWh, margin ' + fmt(c.night_margin * 100, 0) + ' %', c.night_margin < 0)
      + row('Wheel torque, 12 deg design case x2', fmt(c.design_torque_Nm, 2) + ' N m, margin ' + fmt(c.torque_margin, 2) + 'x', c.torque_margin < 1)
      + row('Square step climbed, level ground', fmt(c.step_m * 100, 1) + ' cm at ' + fmt(c.climb_limit_deg, 0) + ' deg')
      + row('Static tip angle, side and fore', fmt(c.tip_side_deg, 0) + ' / ' + fmt(c.tip_fore_deg, 0) + ' deg', c.tip_side_deg < 25 || c.tip_fore_deg < 25)
      + `<p class="dzcn">Quick checks from the numbers above. The simulator runs the full models while you drive.</p>`;
  };
  for (const el of inputs) {
    el.addEventListener('input', () => {
      const v = el.type === 'number' ? (el.value === '' ? NaN : +el.value) : el.value;
      const o = JSON.parse(JSON.stringify(d));
      const ks = el.dataset.p.split('.');
      let a = o; for (let i = 0; i < ks.length - 1; i++) a = a[ks[i]];
      a[ks[ks.length - 1]] = v;
      d = normalise(o);
      el.classList.toggle('chg', getPath(d, el.dataset.p) !== getPath(defaultDesign(), el.dataset.p));
      $('dzName').textContent = d.name;
      renderChecks();
    });
    el.addEventListener('blur', () => { el.value = getPath(d, el.dataset.p); });
    el.addEventListener('keydown', (e) => e.stopPropagation());
    el.addEventListener('keyup', (e) => e.stopPropagation());
  }
  const msg = (t) => { $('dzMsg').textContent = t; clearTimeout(msg.t); msg.t = setTimeout(() => { $('dzMsg').textContent = ''; }, 4000); };
  const close = () => root.remove();
  $('dzClose').onclick = close;
  $('dzReset').onclick = () => { d = defaultDesign(); fill(); msg('Back to Prism'); };
  $('dzApply').onclick = () => {
    saveDesign(d);
    const h = isPrism(d) ? '' : '#d=' + encode(d);
    history.replaceState(null, '', location.pathname + location.search + h);
    location.reload();
  };
  $('dzLink').onclick = async () => {
    const url = location.origin + location.pathname + (isPrism(d) ? '' : '#d=' + encode(d));
    try { await navigator.clipboard.writeText(url); msg('Link copied'); }
    catch (e) { prompt('Copy this link', url); }
  };
  $('dzSave').onclick = () => {
    const blob = new Blob([JSON.stringify(d, null, 2) + '\n'], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = (d.name || 'rover').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '') + '_design.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  $('dzLoad').onchange = async (e) => {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    try { d = normalise(JSON.parse(await f.text())); fill(); msg('Loaded ' + f.name); }
    catch (err) { msg('That file is not a design file'); }
    e.target.value = '';
  };
  root.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  fill();
  return root;
}
