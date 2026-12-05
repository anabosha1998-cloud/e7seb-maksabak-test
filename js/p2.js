/* Phase 2: suppliers, purchases, stock, stocktake, waste, returns, cash accounts. Needs window.P1 (shared helpers). */
(function(){
  'use strict';
  const P = window.P1, S = P._state, el = P.el, clear = P.clear, num = P.num, fmtM = P.fmtM, fmtP = P.fmtP, setStatus = P.setStatus, runOp = P.runOp, friendlyError = P.friendlyError;
  const $ = id => document.getElementById(id);
  const sb = () => window.__e7sb || null;
  const T = { sups:[], purs:[], pitems:[], stock:[], accs:[], pays:[], rets:[], ritems:[], loaded:false, tab:'purchase' };
  const ingById = id => S.ings.find(i => i.id === id);
  const unitById = id => S.units.find(u => u.id === id);
  const fmtQ = v => String(parseFloat(num(v).toFixed(3)));
  const kinds = { waste:'هالك', damage:'تالف', internal_use:'استخدام داخلي', sample:'عينة' };
  const accKinds = { cash:'كاش', wallet:'محفظة', bank:'بنك' };
  const cairoToday = () => new Date(new Date().toLocaleString('en-US', { timeZone:'Africa/Cairo' })).toISOString().slice(0, 10);

  const css = document.createElement('style');
  css.textContent = '.p2-tabs{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px}.p2-tabs button{padding:8px 12px;border-radius:10px;border:1px solid #ccd;background:#fff;cursor:pointer;font:inherit}.p2-tabs button.active{background:#1f6f5c;color:#fff;border-color:#1f6f5c}.p2-tbl{width:100%;border-collapse:collapse;font-size:14px}.p2-tbl th,.p2-tbl td{padding:6px 8px;border-bottom:1px solid #e3e6ea;text-align:right}.p2-wrap{overflow-x:auto}.p2-row{display:grid;grid-template-columns:2fr 1fr 1fr 1fr auto;gap:6px;margin-bottom:6px;align-items:end}.p2-low{color:#b3261e;font-weight:700}.p2-ok{color:#1f6f5c;font-weight:700}.p2-sum{background:#f3f7f5;border-radius:10px;padding:10px;margin:10px 0;line-height:1.8}.p2-box{border:1px solid #e3e6ea;border-radius:12px;padding:10px;margin:10px 0}@media(max-width:560px){.p2-row{grid-template-columns:1fr 1fr}}';
  document.head.appendChild(css);

  async function load(){
    const c = sb();
    const q = (t, s) => c.from(t).select(s).eq('business_id', S.biz);
    const [su, pu, pi, st, ac, py, rt, ri] = await Promise.all([
      q('suppliers', 'id,name,phone,archived_at').order('name'),
      q('purchases', 'id,supplier_id,business_date,subtotal,discount,shipping,total,status,cancel_reason,created_at').order('created_at', { ascending:false }).limit(60),
      q('purchase_items', 'id,purchase_id,ingredient_id,qty_entered,unit_id,qty_base,line_gross,line_net,line_landed'),
      c.from('ingredient_stock').select('ingredient_id,qty,value').eq('business_id', S.biz),
      q('cash_accounts', 'id,name,kind,archived_at').order('created_at'),
      q('payments', 'id,account_id,entry_type,amount,doc_type,doc_id,business_date,reason,created_at').order('created_at', { ascending:false }),
      q('purchase_returns', 'id,purchase_id,refund_amount,stock_value_out,variance,business_date'),
      q('purchase_return_items', 'purchase_item_id,qty_base')
    ]);
    const e = [su, pu, pi, st, ac, py, rt, ri].find(x => x.error); if(e) throw e.error;
    T.sups = su.data; T.purs = pu.data; T.pitems = pi.data; T.stock = st.data; T.accs = ac.data; T.pays = py.data; T.rets = rt.data; T.ritems = ri.data; T.loaded = true;
  }
  async function refresh(){ try { await P.loadAll(); await load(); } catch(e) {} render(); }

  const sel = (opts, val, attrs) => { const s = el('select', attrs || {}); opts.forEach(o => { const x = el('option', { value:o[0], text:o[1] }); if(String(o[0]) === String(val)) x.selected = true; s.appendChild(x); }); return s; };
  const field = (label, node) => el('div', null, [el('label', { text:label }), node]);
  const inp = (type, ph, extra) => el('input', Object.assign({ type, placeholder:ph || '' }, extra || {}));
  const card = (title, kids) => el('div', { class:'card' }, [el('h2', { text:title })].concat(kids));
  const goIngredients = () => { if(window.showPage) window.showPage('ing'); };
  const emptyIngsCard = (what) => card(what, [
    el('p', { class:'hint', id:'no-ings-msg', text:'لسه مفيش مكونات مسجلة في مشروعك. المكونات هي أساس كل حاجة: الشراء والوصفات والمخزون والرصيد الافتتاحي، فابدأ بإضافة مكون واحد على الأقل.' }),
    el('div', { class:'btn-row' }, [el('button', { class:'btn btn-primary', id:'go-ing', text:'روح ضيف مكون من «المكونات»', on:{ click: goIngredients } })])
  ]);
  const accBal = id => T.pays.filter(p => p.account_id === id).reduce((a, p) => a + num(p.amount), 0);
  const stockOf = id => T.stock.find(s => s.ingredient_id === id);
  const activeIngs = () => S.ings.filter(i => !i.archived_at);
  const pu = i => P.puOf(i.base_unit_id);
  const baseUnitName = i => pu(i).name;
  const unitsFor = i => { const b = unitById(i.base_unit_id); return S.units.filter(u => b && u.kind === b.kind); };
  const owedOf = p => { // display only; the database computes the real figure (purchase_owed)
    const r = T.rets.filter(x => x.purchase_id === p.id).reduce((a, x) => a + num(x.refund_amount), 0);
    const ids = T.rets.filter(x => x.purchase_id === p.id).map(x => x.id);
    const m = T.pays.filter(y => (y.doc_type === 'purchase' && y.doc_id === p.id) || (y.doc_type === 'purchase_return' && ids.indexOf(y.doc_id) >= 0)).reduce((a, y) => a + num(y.amount), 0);
    return num(p.total) - r + m;
  };

  /* ---------- suppliers ---------- */
  const supKey = { key:null };
  function viewSuppliers(root){
    const name = inp('text', 'اسم المورد', { maxlength:120 }), phone = inp('text', 'التليفون', { maxlength:40 }), st = el('div', { class:'p1-status' });
    const list = el('div');
    T.sups.forEach(s => list.appendChild(el('div', { class:'p2-box' }, [el('b', { text:s.name + (s.archived_at ? ' (مؤرشف)' : '') }), el('span', { text:' ' + (s.phone || '') }),
      el('button', { class:'btn btn-ghost', style:'margin-inline-start:10px', text:s.archived_at ? 'رجّعه' : 'أرشفه', on:{ click: async () => { await runOp(st, { key:null }, () => sb().rpc('archive_supplier', { p_supplier:s.id, p_archive:!s.archived_at }), refresh); } } })])));
    root.appendChild(card('الموردين', [el('div', { class:'p1-grid' }, [field('الاسم', name), field('التليفون', phone)]),
      el('div', { class:'btn-row' }, [el('button', { class:'btn btn-primary', id:'sup-add', text:'إضافة مورد', on:{ click: async () => {
        if(!name.value.trim()){ setStatus(st, 'err', 'اكتب اسم المورد'); return; }
        await runOp(st, supKey, key => sb().rpc('create_supplier', { p_business:S.biz, p_name:name.value.trim(), p_phone:phone.value, p_notes:null, p_key:key }), refresh); } } })]), st, list]));
  }

  /* ---------- purchase ---------- */
  const purKey = { key:null };
  let draft = [{ ing:'', qty:'', unit:'', total:'' }];
  function viewPurchase(root){
    if(!activeIngs().length){ root.appendChild(emptyIngsCard('فاتورة شراء')); return; }
    const sup = sel([['', 'من غير مورد']].concat(T.sups.filter(s => !s.archived_at).map(s => [s.id, s.name])), '', { id:'pur-sup' });
    const date = inp('date', '', { id:'pur-date', value:cairoToday(), max:cairoToday() });
    const disc = inp('number', '0', { id:'pur-disc', min:0, step:'any', value:'0' }), ship = inp('number', '0', { id:'pur-ship', min:0, step:'any', value:'0' });
    const acc = sel([['', 'غير مدفوعة (آجل)']].concat(T.accs.filter(a => !a.archived_at).map(a => [a.id, a.name + ' (' + fmtM(accBal(a.id)) + ')'])), '', { id:'pur-acc' });
    const paid = inp('number', '0', { id:'pur-paid', min:0, step:'any', value:'0' });
    const st = el('div', { class:'p1-status', id:'pur-status' }), sum = el('div', { class:'p2-sum', id:'pur-sum' });
    const rows = el('div', { id:'pur-rows' });
    function calc(){
      const sub = draft.reduce((a, r) => a + num(r.total), 0), d = num(disc.value), s = num(ship.value);
      clear(sum); sum.appendChild(el('div', { text:'الإجمالي قبل الخصم: ' + fmtM(sub) + ' | الخصم: ' + fmtM(d) + ' | الشحن: ' + fmtM(s) }));
      sum.appendChild(el('b', { text:'إجمالي الفاتورة: ' + fmtM(sub - d + s) + ' ج' }));
      sum.appendChild(el('div', { class:'hint', text:'الخصم والشحن بيتوزعوا على البنود بنسبة قيمتها، والحساب النهائي بيتعمل في قاعدة البيانات.' }));
    }
    function drawRows(){
      clear(rows);
      draft.forEach((r, idx) => {
        const ing = ingById(r.ing);
        const iSel = sel([['', 'اختار مكون']].concat(activeIngs().map(i => [i.id, i.name])), r.ing, { 'aria-label':'مكون' });
        const q = inp('number', 'الكمية', { min:0, step:'any', value:r.qty, 'aria-label':'الكمية' });
        const uSel = sel(ing ? unitsFor(ing).map(u => [u.id, u.name_ar]) : [['', 'وحدة']], r.unit || (ing ? pu(ing).u.id : ''), { 'aria-label':'الوحدة' });
        const t = inp('number', 'إجمالي سعر البند', { min:0, step:'any', value:r.total, 'aria-label':'إجمالي سعر البند' });
        iSel.addEventListener('change', () => { r.ing = iSel.value; r.unit = ''; drawRows(); calc(); });
        q.addEventListener('input', () => { r.qty = q.value; }); uSel.addEventListener('change', () => { r.unit = uSel.value; });
        t.addEventListener('input', () => { r.total = t.value; calc(); });
        rows.appendChild(el('div', { class:'p2-row' }, [iSel, q, uSel, t, el('button', { class:'btn btn-ghost', text:'✕', 'aria-label':'شيل البند', on:{ click: () => { draft.splice(idx, 1); if(!draft.length) draft.push({ ing:'', qty:'', unit:'', total:'' }); drawRows(); calc(); } } })]));
      });
    }
    drawRows(); calc(); disc.addEventListener('input', calc); ship.addEventListener('input', calc);
    const save = el('button', { class:'btn btn-primary', id:'pur-save', text:'حفظ فاتورة الشراء', on:{ click: async () => {
      const items = []; 
      for(const r of draft){ const ing = ingById(r.ing); if(!ing || !(num(r.qty) > 0) || !(num(r.total) > 0)){ setStatus(st, 'err', 'كل بند لازم مكون وكمية وسعر أكبر من صفر'); return; } items.push({ ingredient_id:r.ing, qty:num(r.qty), unit_id:r.unit || pu(ing).u.id, line_total:num(r.total) }); }
      if(num(paid.value) > 0 && !acc.value){ setStatus(st, 'err', 'اختار حساب الدفع'); return; }
      const ok = await runOp(st, purKey, key => sb().rpc('create_purchase', { p_business:S.biz, p_branch:null, p_supplier:sup.value || null, p_date:date.value || null, p_items:items,
        p_discount:num(disc.value), p_shipping:num(ship.value), p_note:null, p_account:acc.value || null, p_paid:num(paid.value), p_key:key }), refresh);
      if(ok) draft = [{ ing:'', qty:'', unit:'', total:'' }];
    } } });
    root.appendChild(card('فاتورة شراء جديدة', [el('div', { class:'p1-grid' }, [field('المورد', sup), field('تاريخ الفاتورة', date), field('الخصم (ج)', disc), field('الشحن (ج)', ship)]),
      el('h3', { text:'البنود' }), rows, el('button', { class:'btn btn-ghost', id:'pur-addrow', text:'+ بند', on:{ click: () => { draft.push({ ing:'', qty:'', unit:'', total:'' }); drawRows(); } } }), sum,
      el('div', { class:'p1-grid' }, [field('الدفع من', acc), field('المبلغ المدفوع (ج)', paid)]), el('div', { class:'btn-row' }, [save]), st]));
    root.appendChild(purList());
  }

  function purList(){
    const box = card('آخر الفواتير', []);
    if(!T.purs.length) box.appendChild(el('p', { class:'hint', text:'مفيش فواتير لسه.' }));
    T.purs.forEach(p => {
      const its = T.pitems.filter(i => i.purchase_id === p.id), sp = T.sups.find(s => s.id === p.supplier_id), st = el('div', { class:'p1-status' });
      const head = el('div', null, [el('b', { text:p.business_date + ' · ' + (sp ? sp.name : 'من غير مورد') + ' · ' + fmtM(p.total) + ' ج' }), el('span', { text:p.status === 'cancelled' ? '  (ملغية: ' + (p.cancel_reason || '') + ')' : '  متبقي للمورد: ' + fmtM(owedOf(p)) + ' ج' })]);
      const body = el('div', { class:'p2-box' }, [head]);
      its.forEach(i => { const ing = ingById(i.ingredient_id); const rq = T.ritems.filter(r => r.purchase_item_id === i.id).reduce((a, r) => a + num(r.qty_base), 0);
        body.appendChild(el('div', { class:'hint', text:(ing ? ing.name : '?') + ': ' + fmtQ(i.qty_entered) + ' ' + ((unitById(i.unit_id) || {}).name_ar || '') + ' بـ ' + fmtM(i.line_landed) + ' ج (واصل)' + (rq ? ' · مرتجع ' + fmtQ(rq / (ing ? pu(ing).f : 1)) : '') })); });
      if(p.status === 'active'){
        const reason = inp('text', 'سبب الإلغاء', { maxlength:200 });
        body.appendChild(el('div', { class:'btn-row' }, [
          el('button', { class:'btn btn-ghost', text:'إلغاء الفاتورة', on:{ click: async () => { if(!reason.value.trim()){ setStatus(st, 'err', 'اكتب سبب الإلغاء'); return; } await runOp(st, { key:null }, key => sb().rpc('cancel_purchase', { p_purchase:p.id, p_reason:reason.value, p_key:key }), refresh); } } }), reason,
          el('button', { class:'btn btn-ghost', text:'مرتجع', on:{ click: () => returnBox(p, its, body) } }),
          el('button', { class:'btn btn-ghost', text:'دفع', on:{ click: () => payBox(p, body) } })]));
      }
      body.appendChild(st); box.appendChild(body);
    });
    return box;
  }
  const newK = () => (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : 'k' + Date.now() + Math.random().toString(36).slice(2);

  function payBox(p, body){
    const acc = sel(T.accs.filter(a => !a.archived_at).map(a => [a.id, a.name + ' (' + fmtM(accBal(a.id)) + ')']), '', {}), amt = inp('number', 'المبلغ', { min:0, step:'any', value:String(Math.max(0, owedOf(p)).toFixed(2)) }), st = el('div', { class:'p1-status' }), kh = { key:null };
    const b = el('div', { class:'p2-box' }, [el('div', { class:'p1-grid' }, [field('من حساب', acc), field('المبلغ', amt)]), el('button', { class:'btn btn-primary', text:'تسجيل الدفع', on:{ click: async () => { if(!acc.value){ setStatus(st, 'err', 'اعمل حساب الأول'); return; } await runOp(st, kh, key => sb().rpc('pay_purchase', { p_purchase:p.id, p_account:acc.value, p_amount:num(amt.value), p_date:null, p_key:key }), refresh); } } }), st]);
    body.appendChild(b);
  }
  function returnBox(p, its, body){
    const st = el('div', { class:'p1-status' }), kh = { key:null }, qs = {};
    const b = el('div', { class:'p2-box' }, [el('b', { text:'مرتجع للمورد (الكمية بوحدة الشراء: كيلو / لتر / قطعة)' })]);
    its.forEach(i => { const ing = ingById(i.ingredient_id); const rq = T.ritems.filter(r => r.purchase_item_id === i.id).reduce((a, r) => a + num(r.qty_base), 0);
      const q = inp('number', '0', { min:0, step:'any', value:'0' }); qs[i.id] = q;
      b.appendChild(el('div', { class:'p1-grid' }, [el('div', { text:(ing ? ing.name : '?') + ' (متاح للإرجاع ' + fmtQ((num(i.qty_base) - rq) / (ing ? pu(ing).f : 1)) + ' ' + (ing ? baseUnitName(ing) : '') + ')' }), q])); });
    const refund = inp('number', 'المبلغ المسترد (اتسبه فاضي = حسب سعر الفاتورة)', { min:0, step:'any' }), reason = inp('text', 'السبب'), acc = sel([['', 'من غير استلام فلوس']].concat(T.accs.filter(a => !a.archived_at).map(a => [a.id, a.name])), '', {});
    b.appendChild(el('div', { class:'p1-grid' }, [field('المبلغ المسترد', refund), field('السبب', reason), field('استلمت الفلوس في', acc)]));
    b.appendChild(el('button', { class:'btn btn-primary', text:'تسجيل المرتجع', on:{ click: async () => {
      const items = Object.keys(qs).filter(k => num(qs[k].value) > 0).map(k => { const it = its.find(z => z.id === k); const ing = it && ingById(it.ingredient_id); return { purchase_item_id:k, qty:parseFloat((num(qs[k].value) * (ing ? pu(ing).f : 1)).toFixed(6)) }; });
      if(!items.length){ setStatus(st, 'err', 'اكتب كمية لبند واحد على الأقل'); return; }
      await runOp(st, kh, key => sb().rpc('create_purchase_return', { p_purchase:p.id, p_items:items, p_refund:refund.value === '' ? null : num(refund.value), p_reason:reason.value, p_account:acc.value || null, p_date:null, p_key:key }), refresh);
    } } })); b.appendChild(st); body.appendChild(b);
  }

  /* ---------- stock ---------- */
  const openKey = {};
  function viewStock(root){
    if(!activeIngs().length){ root.appendChild(emptyIngsCard('المخزون')); return; }
    const tb = el('table', { class:'p2-tbl', id:'stock-tbl' }); tb.appendChild(el('tr', null, ['المكون', 'الرصيد', 'القيمة (ج)', 'متوسط التكلفة', 'الحد الأدنى', ''].map(h => el('th', { text:h }))));
    activeIngs().forEach(i => {
      const f = pu(i).f, s = stockOf(i.id), qb = s ? num(s.qty) : 0, q = qb / f, v = s ? num(s.value) : 0, low = qb < num(i.min_stock);
      const tr = el('tr', null, [el('td', { text:i.name }), el('td', { text:fmtQ(q) + ' ' + baseUnitName(i), class:low ? 'p2-low' : '' }), el('td', { text:fmtM(v) }), el('td', { text:q > 0 ? fmtM(v / q) : '-' }), el('td', { text:fmtQ(num(i.min_stock) / f) }), el('td', { text:low ? 'ناقص' : 'كفاية', class:low ? 'p2-low' : 'p2-ok' })]);
      tb.appendChild(tr);
    });
    root.appendChild(card('المخزون', [el('p', { class:'hint', text:'الرصيد بيتغير من الشراء والمرتجع والهالك والجرد بس. التكلفة بمتوسط مرجح.' }), el('div', { class:'p2-wrap' }, [tb])]));
    // opening stock
    const fresh = activeIngs().filter(i => !stockOf(i.id));
    const ing = sel([['', 'اختار مكون']].concat(fresh.map(i => [i.id, i.name])), '', { id:'open-ing' }), q = inp('number', 'الكمية', { id:'open-qty', min:0, step:'any' }), v = inp('number', 'إجمالي القيمة (ج)', { id:'open-val', min:0, step:'any' }), st = el('div', { class:'p1-status', id:'open-status' }), uS = el('select', { id:'open-unit' });
    function uFill(){ clear(uS); const i = ingById(ing.value); if(i) unitsFor(i).forEach(u => { const o = el('option', { value:u.id, text:u.name_ar }); if(u.id === pu(i).u.id) o.selected = true; uS.appendChild(o); }); }
    ing.addEventListener('change', uFill); uFill();
    if(!fresh.length){
      root.appendChild(card('رصيد افتتاحي', [el('p', { class:'hint', id:'open-none', text:'كل المكونات عندها رصيد أو حركة مسجلة بالفعل، والرصيد الافتتاحي بيتسجل مرة واحدة لكل مكون قبل أي حركة. لو محتاج تعدّل رصيد، استخدم «جرد».' })]));
    } else {
      root.appendChild(card('رصيد افتتاحي', [el('p', { class:'hint', text:'بيتسجل مرة واحدة لكل مكون وقبل أي حركة تانية.' }), el('div', { class:'p1-grid' }, [field('المكون', ing), field('الكمية', q), field('الوحدة', uS), field('إجمالي القيمة', v)]),
        el('div', { class:'btn-row' }, [el('button', { class:'btn btn-primary', id:'open-save', text:'تسجيل الرصيد الافتتاحي', on:{ click: async () => { if(!ing.value || !(num(q.value) > 0)){ setStatus(st, 'err', 'اختار مكون واكتب كمية'); return; } openKey[ing.value] = openKey[ing.value] || { key:null };
          await runOp(st, openKey[ing.value], key => sb().rpc('set_opening_stock', { p_ingredient:ing.value, p_branch:null, p_qty:num(q.value), p_unit:uS.value, p_total_value:num(v.value), p_date:null, p_key:key }), refresh); } } })]), st]));
    }
    // adjustments
    const aI = sel([['', 'اختار مكون']].concat(activeIngs().map(i => [i.id, i.name])), '', { id:'adj-ing' }), aK = sel(Object.keys(kinds).map(k => [k, kinds[k]]), 'waste', { id:'adj-kind' }), aQ = inp('number', 'الكمية', { id:'adj-qty', min:0, step:'any' }), aU = el('select', { id:'adj-unit' }), aR = inp('text', 'السبب (إجباري)', { id:'adj-reason', maxlength:300 }), aS = el('div', { class:'p1-status', id:'adj-status' }), ak = { key:null };
    function aFill(){ clear(aU); const i = ingById(aI.value); if(i) unitsFor(i).forEach(u => { const o = el('option', { value:u.id, text:u.name_ar }); if(u.id === pu(i).u.id) o.selected = true; aU.appendChild(o); }); }
    aI.addEventListener('change', aFill); aFill();
    root.appendChild(card('هالك / تالف / استخدام داخلي / عينات', [el('div', { class:'p1-grid' }, [field('المكون', aI), field('النوع', aK), field('الكمية', aQ), field('الوحدة', aU), field('السبب', aR)]),
      el('div', { class:'btn-row' }, [el('button', { class:'btn btn-primary', id:'adj-save', text:'تسجيل', on:{ click: async () => { if(!aI.value || !(num(aQ.value) > 0) || !aR.value.trim()){ setStatus(aS, 'err', 'المكون والكمية والسبب إجباريين'); return; }
        await runOp(aS, ak, key => sb().rpc('record_adjustment', { p_ingredient:aI.value, p_branch:null, p_kind:aK.value, p_qty:num(aQ.value), p_unit:aU.value, p_reason:aR.value, p_date:null, p_key:key }), refresh); } } })]), aS]));
  }

  /* ---------- stocktake ---------- */
  const stkKey = { key:null };
  function viewStocktake(root){
    const st = el('div', { class:'p1-status', id:'stk-status' }), rows = [];
    const tb = el('table', { class:'p2-tbl' }); tb.appendChild(el('tr', null, ['المكون', 'الرصيد بالنظام', 'العدّ الفعلي', 'سبب الفرق'].map(h => el('th', { text:h }))));
    activeIngs().forEach(i => { const f = pu(i).f, s = stockOf(i.id), q = s ? num(s.qty) / f : 0, c = inp('number', 'اتسبه فاضي = من غير عدّ', { min:0, step:'any', 'aria-label':'العدّ ' + i.name }), r = inp('text', 'السبب', { maxlength:300, 'aria-label':'سبب ' + i.name });
      rows.push({ i, q, c, r, f }); tb.appendChild(el('tr', null, [el('td', { text:i.name }), el('td', { text:fmtQ(q) + ' ' + baseUnitName(i) }), el('td', null, [c]), el('td', null, [r])])); });
    root.appendChild(card('جرد', [el('p', { class:'hint', text:'اكتب العدّ الفعلي للمكونات اللي عدّيتها بس. أي فرق لازم له سبب، وبيتسجل كحركة جرد.' }), el('div', { class:'p2-wrap' }, [tb]),
      el('div', { class:'btn-row' }, [el('button', { class:'btn btn-primary', id:'stk-save', text:'تسجيل الجرد', on:{ click: async () => {
        const items = []; for(const x of rows){ if(x.c.value === '') continue; const cq = num(x.c.value); if(Math.abs(Math.round(cq * x.f * 1e6) - Math.round(x.q * x.f * 1e6)) > 0 && !x.r.value.trim()){ setStatus(st, 'err', 'اكتب سبب الفرق في ' + x.i.name); return; } items.push({ ingredient_id:x.i.id, counted_qty:cq, unit_id:pu(x.i).u.id, reason:x.r.value }); }
        if(!items.length){ setStatus(st, 'err', 'مفيش عدّ مكتوب'); return; }
        await runOp(st, stkKey, key => sb().rpc('record_stocktake', { p_business:S.biz, p_branch:null, p_date:null, p_items:items, p_note:null, p_key:key }), refresh); } } })]), st]));
  }

  /* ---------- accounts ---------- */
  const accKey = { key:null };
  function viewAccounts(root){
    const n = inp('text', 'اسم الحساب', { id:'acc-name', maxlength:120 }), k = sel(Object.keys(accKinds).map(x => [x, accKinds[x]]), 'cash', { id:'acc-kind' }), o = inp('number', 'رصيد افتتاحي', { id:'acc-open', min:0, step:'any', value:'0' }), st = el('div', { class:'p1-status', id:'acc-status' });
    const list = el('div', { id:'acc-list' });
    T.accs.forEach(a => { const adj = inp('number', 'تسوية (+/-)', { step:'any' }), why = inp('text', 'السبب'), s2 = el('div', { class:'p1-status' });
      list.appendChild(el('div', { class:'p2-box' }, [el('b', { text:a.name + ' (' + accKinds[a.kind] + '): ' + fmtM(accBal(a.id)) + ' ج' }), el('div', { class:'p1-grid' }, [adj, why]),
        el('button', { class:'btn btn-ghost', text:'تسجيل تسوية', on:{ click: async () => { if(!num(adj.value) || !why.value.trim()){ setStatus(s2, 'err', 'اكتب مبلغ وسبب'); return; } await runOp(s2, { key:null }, key => sb().rpc('adjust_cash_account', { p_account:a.id, p_amount:num(adj.value), p_reason:why.value, p_key:key }), refresh); } } }), s2])); });
    root.appendChild(card('الخزن والحسابات', [el('div', { class:'p1-grid' }, [field('الاسم', n), field('النوع', k), field('رصيد افتتاحي', o)]), el('div', { class:'btn-row' }, [el('button', { class:'btn btn-primary', id:'acc-add', text:'إضافة حساب', on:{ click: async () => { if(!n.value.trim()){ setStatus(st, 'err', 'اكتب اسم الحساب'); return; }
      await runOp(st, accKey, key => sb().rpc('create_cash_account', { p_business:S.biz, p_branch:null, p_name:n.value.trim(), p_kind:k.value, p_opening:num(o.value), p_key:key }), refresh); } } })]), st, list]));
    const cs = el('div', { class:'p1-status', id:'chk-status' });
    root.appendChild(card('فحص السلامة', [el('p', { class:'hint', text:'بيقارن الأرصدة المخزنة بسجل الحركات وبيتأكد إن الفواتير والحسابات متطابقة.' }), el('button', { class:'btn btn-ghost', id:'chk-btn', text:'افحص دلوقتي', on:{ click: async () => {
      setStatus(cs, 'wait', 'بيفحص...'); const r = await sb().rpc('check_integrity', { p_business:S.biz }); if(r.error){ setStatus(cs, 'err', friendlyError(r.error)); return; }
      setStatus(cs, r.data.ok ? 'ok' : 'err', r.data.ok ? 'كل الأرقام متطابقة ✓' : 'فيه مشاكل: ' + JSON.stringify(r.data.issues)); } } }), cs]));
  }

  const tabs = [['purchase', 'فاتورة شراء', viewPurchase], ['stock', 'المخزون', viewStock], ['stocktake', 'جرد', viewStocktake], ['suppliers', 'الموردين', viewSuppliers], ['accounts', 'الخزن', viewAccounts]];
  function render(){
    const root = $('stock-body'); if(!root) return; clear(root);
    const bar = el('div', { class:'p2-tabs', role:'tablist' });
    tabs.forEach(t => bar.appendChild(el('button', { id:'p2tab-' + t[0], class:T.tab === t[0] ? 'active' : '', text:t[1], role:'tab', on:{ click: () => { T.tab = t[0]; render(); } } })));
    root.appendChild(bar);
    if(S.status === 'read_only') root.appendChild(el('div', { class:'p1-banner ro', text:'المشروع في وضع القراءة فقط.' }));
    tabs.find(t => t[0] === T.tab)[2](root);
  }
  async function onShow(p){
    if(p !== 'stock') return;
    const login = $('stock-login'), body = $('stock-body'); login.style.display = 'none';
    try { const ok = await P.ensureReady(); if(!ok){ login.style.display = ''; body.style.display = 'none'; return; } await load(); body.style.display = ''; render(); }
    catch(e){ login.style.display = ''; login.textContent = 'حصلت مشكلة في التحميل: ' + friendlyError(e); }
  }
  window.P2 = { onShow, _state:T };
})();
