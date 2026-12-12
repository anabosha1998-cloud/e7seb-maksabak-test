/* Phase 3: customers, sales, collections, cancel (two kinds), sale returns (good / damaged), sales dashboard. Needs window.P1 (shared helpers). */
(function(){
  'use strict';
  const P = window.P1, S = P._state, el = P.el, clear = P.clear, num = P.num, fmtM = P.fmtM, setStatus = P.setStatus, runOp = P.runOp, friendlyError = P.friendlyError;
  const $ = id => document.getElementById(id);
  const sb = () => window.__e7sb || null;
  const T = { custs:[], sales:[], items:[], rets:[], pays:[], accs:[], prods:[], loaded:false, tab:'sale', open:null, sum:null, pnl:null, from:'', to:'' };
  let flash = '';
  const today = () => new Date(new Date().toLocaleString('en-US', { timeZone:'Africa/Cairo' })).toISOString().slice(0, 10);
  const monthStart = () => { const d = today(); return d.slice(0, 8) + '01'; };
  const conds = { good:'صالح', damaged:'غير صالح (تالف)' };
  const cancelKinds = { entry_error:'إدخال بالغلط (البيع ما اتنفذش)', after_prep:'العميل لغى بعد التجهيز' };
  const accKinds = { cash:'كاش', wallet:'محفظة', bank:'بنك' };

  const css = document.createElement('style');
  css.textContent = '.p3-tabs{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px}.p3-tabs button{padding:8px 12px;border-radius:10px;border:1px solid #ccd;background:#fff;cursor:pointer;font:inherit}.p3-tabs button.active{background:#1f6f5c;color:#fff;border-color:#1f6f5c}.p3-tbl{width:100%;border-collapse:collapse;font-size:14px}.p3-tbl th,.p3-tbl td{padding:6px 8px;border-bottom:1px solid #e3e6ea;text-align:right}.p3-wrap{overflow-x:auto}.p3-box{border:1px solid #e3e6ea;border-radius:12px;padding:10px;margin:10px 0}.p3-sum{background:#f3f7f5;border-radius:10px;padding:10px;margin:10px 0;line-height:1.9}.p3-kpi{display:grid;grid-template-columns:1fr 1fr;gap:8px}.p3-kpi>div{background:#fff;border:1px solid #e3e6ea;border-radius:10px;padding:10px}.p3-kpi b{display:block;font-size:19px;margin-top:4px}.p3-row{display:grid;grid-template-columns:2fr 1fr 1fr auto;gap:6px;margin-bottom:6px;align-items:end}.p3-note{color:#6b7280;font-size:13px;margin-top:6px}.p3-acts{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px}.p3-acts button{padding:6px 10px;border-radius:8px;border:1px solid #ccd;background:#fff;cursor:pointer;font:inherit}.p3-cancelled{color:#b3261e;font-weight:700}.p3-ok{color:#1f6f5c;font-weight:700}@media(max-width:560px){.p3-row{grid-template-columns:1fr 1fr}.p3-kpi{grid-template-columns:1fr}}';
  document.head.appendChild(css);

  async function load(){
    const c = sb();
    const q = (t, s) => c.from(t).select(s).eq('business_id', S.biz);
    const [cu, sa, si, rt, py, ac, pr] = await Promise.all([
      q('customers', 'id,name,phone,archived_at').order('name'),
      q('sales', 'id,customer_id,business_date,subtotal,discount,total,status,cancel_kind,cancel_reason,created_at').order('created_at', { ascending:false }).limit(80),
      q('sale_items', 'id,sale_id,product_name,qty,unit_price,line_net,cost_total,has_stock'),
      q('sale_returns', 'id,sale_id,refund_total,business_date'),
      q('payments', 'id,account_id,entry_type,amount,doc_type,doc_id,business_date').order('created_at', { ascending:false }),
      q('cash_accounts', 'id,name,kind,archived_at').order('created_at'),
      q('products', 'id,name,recipe_id,archived_at,packaging_cost,other_costs,payload')
    ]);
    const e = [cu, sa, si, rt, py, ac, pr].find(x => x.error); if(e) throw e.error;
    T.custs = cu.data || []; T.sales = sa.data || []; T.items = si.data || []; T.rets = rt.data || [];
    T.pays = py.data || []; T.accs = ac.data || []; T.prods = pr.data || []; T.loaded = true;
    if(!T.from){ T.from = monthStart(); T.to = today(); }
  }
  async function refresh(){ try { await P.loadAll(); await load(); } catch(e) {} T.open = null; render(); }

  const sel = (opts, val, attrs) => { const s = el('select', attrs || {}); opts.forEach(o => { const x = el('option', { value:o[0], text:o[1] }); if(String(o[0]) === String(val)) x.selected = true; s.appendChild(x); }); return s; };
  const field = (label, node) => el('div', null, [el('label', { text:label }), node]);
  const inp = (type, ph, extra) => el('input', Object.assign({ type, placeholder:ph || '' }, extra || {}));
  const card = (title, kids) => el('div', { class:'card' }, [el('h2', { text:title })].concat(kids));
  const accBal = id => T.pays.filter(p => p.account_id === id).reduce((a, p) => a + num(p.amount), 0);
  const liveProds = () => T.prods.filter(p => !p.archived_at);
  const liveCusts = () => T.custs.filter(c => !c.archived_at);
  const custName = id => { const c = T.custs.find(x => x.id === id); return c ? c.name : '—'; };
  const itemsOf = id => T.items.filter(i => i.sale_id === id);
  const retsOf = id => T.rets.filter(r => r.sale_id === id);
  const refundedOf = id => retsOf(id).reduce((a, r) => a + num(r.refund_total), 0);
  const collectedOf = id => { const rids = retsOf(id).map(r => r.id);
    return T.pays.filter(y => (y.doc_type === 'sale' && y.doc_id === id) || (y.doc_type === 'sale_return' && rids.indexOf(y.doc_id) >= 0)).reduce((a, y) => a + num(y.amount), 0); };
  const owedOf = s => s.status !== 'active' ? 0 : num(s.total) - refundedOf(s.id) - collectedOf(s.id);
  const soldQty = (itemId, cond) => T.retItemsOf ? 0 : 0;
  const priceOf = p => { try { const v = p.payload && p.payload.price; return num(v); } catch(e) { return 0; } };
  const productLabel = p => p.name + (p.recipe_id ? '' : ' (من غير وصفة)');

  /* ---------- new sale ---------- */
  let draft = [{ pid:'', qty:'1', price:'' }];
  const saleKey = { key:null };
  function viewSale(root){
    const cust = sel([['', 'من غير عميل (بيع مدفوع)']].concat(liveCusts().map(c => [c.id, c.name + (c.phone ? ' — ' + c.phone : '')])), '', { id:'sale-cust' });
    const date = inp('date', '', { id:'sale-date', value:today(), max:today() });
    const mode = sel([['full', 'مدفوع بالكامل'], ['part', 'دفعة مقدمة والباقي آجل'], ['credit', 'آجل بالكامل']], 'full', { id:'sale-mode' });
    const acc = sel([['', 'اختار الخزنة']].concat(T.accs.filter(a => !a.archived_at).map(a => [a.id, a.name + ' (' + fmtM(accBal(a.id)) + ')'])), '', { id:'sale-acc' });
    const paid = inp('number', '0', { id:'sale-paid', min:0, step:'any', value:'0' });
    const disc = inp('number', '0', { id:'sale-disc', min:0, step:'any', value:'0' });
    const note = inp('text', 'ملاحظة (اختياري)', { id:'sale-note', maxlength:200 });
    const st = el('div', { class:'p1-status', id:'sale-status' });
    const sum = el('div', { class:'p3-sum', id:'sale-sum' });
    const rows = el('div', { id:'sale-rows' });

    function totals(){
      const sub = draft.reduce((a, r) => a + Math.round(num(r.qty) * num(r.price) * 100) / 100, 0);
      const d = num(disc.value), tot = Math.round((sub - d) * 100) / 100;
      return { sub, d, tot };
    }
    function paint(){
      clear(rows);
      draft.forEach((r, i) => {
        const ps = sel([['', 'اختار المنتج']].concat(liveProds().map(p => [p.id, productLabel(p)])), r.pid, { id:'sale-prod-' + i });
        const q = inp('number', 'الكمية', { min:0, step:'any', value:r.qty, id:'sale-qty-' + i });
        const pr = inp('number', 'سعر البيع', { min:0, step:'any', value:r.price, id:'sale-price-' + i });
        ps.addEventListener('change', () => { r.pid = ps.value; const p = liveProds().find(x => x.id === r.pid); if(p && !num(r.price)) { r.price = String(priceOf(p) || ''); pr.value = r.price; } paint(); });
        q.addEventListener('input', () => { r.qty = q.value; paintSum(); });
        pr.addEventListener('input', () => { r.price = pr.value; paintSum(); });
        rows.appendChild(el('div', { class:'p3-row' }, [ps, q, pr, el('button', { class:'btn btn-ghost', text:'✕', on:{ click: () => { if(draft.length > 1){ draft.splice(i, 1); paint(); } } } })]));
      });
      rows.appendChild(el('button', { class:'add-btn', id:'sale-add', text:'＋ ضيف بند', on:{ click: () => { draft.push({ pid:'', qty:'1', price:'' }); paint(); } } }));
      paintSum();
    }
    function paintSum(){
      const t = totals();
      const modeV = mode.value;
      const pv = modeV === 'full' ? t.tot : (modeV === 'credit' ? 0 : num(paid.value));
      paid.value = modeV === 'full' ? String(t.tot) : paid.value;
      clear(sum);
      sum.appendChild(el('div', { text:'الإجمالي قبل الخصم: ' + fmtM(t.sub) + ' ج | الخصم: ' + fmtM(t.d) + ' ج' }));
      sum.appendChild(el('div', { text:'إجمالي البيع: ' + fmtM(t.tot) + ' ج' }));
      sum.appendChild(el('div', { text:'المحصّل دلوقتي: ' + fmtM(pv) + ' ج | المتبقي على العميل: ' + fmtM(Math.max(0, t.tot - pv)) + ' ج' }));
      sum.appendChild(el('div', { class:'p3-note', text:'التكلفة الحقيقية للبند بتتحسب من المخزون وقت الحفظ، وبتتخزن مع البيع ومبتتغيرش بعد كده.' }));
    }
    mode.addEventListener('change', paintSum);
    paid.addEventListener('input', paintSum);
    disc.addEventListener('input', paintSum);

    root.appendChild(card('بيع جديد', [
      el('p', { class:'hint', text:'اختار المنتجات والكمية وسعر البيع. لو البيع آجل لازم تختار عميل. الخصم بيتوزع على البنود بالقرش.' }),
      el('div', { class:'p1-grid' }, [field('العميل', cust), field('التاريخ', date)]),
      el('div', { class:'p1-grid' }, [field('طريقة الدفع', mode), field('الخزنة', acc), field('المدفوع دلوقتي', paid), field('الخصم', disc)]),
      field('ملاحظة', note), rows, sum,
      el('div', { class:'btn-row' }, [el('button', { class:'btn btn-primary', id:'sale-save', text:'احفظ البيع', on:{ click: async () => {
        const t = totals();
        const its = draft.filter(r => r.pid && num(r.qty) > 0).map(r => ({ product_id:r.pid, qty:num(r.qty), unit_price:num(r.price) }));
        if(!its.length){ setStatus(st, 'err', 'ضيف بند واحد على الأقل'); return; }
        if(t.tot <= 0){ setStatus(st, 'err', 'إجمالي البيع لازم يكون أكبر من صفر'); return; }
        const mv = mode.value;
        const pv = mv === 'full' ? t.tot : (mv === 'credit' ? 0 : num(paid.value));
        if(pv > 0 && !acc.value){ setStatus(st, 'err', 'اختار الخزنة اللي هتتحصل فيها الفلوس'); return; }
        if(pv < t.tot && !cust.value){ setStatus(st, 'err', 'البيع الآجل لازم يكون ليه عميل'); return; }
        if(pv > t.tot){ setStatus(st, 'err', 'المدفوع أكبر من إجمالي البيع'); return; }
        const ok = await runOp(st, saleKey, key => sb().rpc('record_sale', { p_business:S.biz, p_branch:null, p_customer:cust.value || null, p_date:date.value || null, p_items:its, p_discount:t.d, p_note:note.value || null, p_account:acc.value || null, p_paid:pv, p_key:key }), refresh);
        if(ok){ flash = 'تم حفظ البيع ✓ — ' + fmtM(t.tot) + ' ج'; draft = [{ pid:'', qty:'1', price:'' }]; T.tab = 'sale'; render(); }
      } } })]), st]));
    paint();
  }

  /* ---------- sales list ---------- */
  function viewList(root){
    const wrap = el('div', { class:'p3-wrap' });
    const tbl = el('table', { class:'p3-tbl', id:'sale-list' });
    tbl.appendChild(el('thead', null, [el('tr', null, ['التاريخ', 'العميل', 'الإجمالي', 'المحصّل', 'المتبقي', 'التكلفة', 'إجمالي الربح', 'الحالة'].map(h => el('th', { text:h })))]));
    const tb = el('tbody');
    if(!T.sales.length) tb.appendChild(el('tr', null, [el('td', { colspan:'8', text:'مفيش مبيعات مسجلة لسه.' })]));
    T.sales.forEach(s => {
      const its = itemsOf(s.id), cost = its.reduce((a, i) => a + num(i.cost_total), 0), net = num(s.total) - refundedOf(s.id);
      const owed = owedOf(s);
      const state = s.status === 'active' ? el('span', { class:'p3-ok', text:'سارية' }) : el('span', { class:'p3-cancelled', text:'ملغية — ' + (cancelKinds[s.cancel_kind] || s.cancel_kind || '') });
      tb.appendChild(el('tr', { 'data-sale':s.id }, [
        el('td', { text:s.business_date }), el('td', { text:custName(s.customer_id) }), el('td', { text:fmtM(s.total) }),
        el('td', { text:fmtM(collectedOf(s.id)) }), el('td', { text:fmtM(owed) }), el('td', { text:fmtM(cost) }), el('td', { text:fmtM(net - cost) }), el('td', null, [state])]));
      const line = el('td', { colspan:'8' });
      line.appendChild(el('div', { class:'p3-note', text:'بنود: ' + (its.map(i => i.product_name + ' × ' + fmtM(i.qty) + ' بـ' + fmtM(i.unit_price)).join(' / ') || '—') + (s.cancel_reason ? ' | سبب الإلغاء: ' + s.cancel_reason : '') }));
      if(s.status === 'active'){
        const acts = el('div', { class:'p3-acts' });
        if(owed > 0) acts.appendChild(el('button', { id:'sale-pay-' + s.id, text:'تحصيل', on:{ click: () => { T.open = { id:s.id, mode:'pay' }; render(); } } }));
        acts.appendChild(el('button', { id:'sale-ret-' + s.id, text:'مرتجع', on:{ click: () => { T.open = { id:s.id, mode:'return' }; render(); } } }));
        acts.appendChild(el('button', { id:'sale-cancel-' + s.id, text:'إلغاء', on:{ click: () => { T.open = { id:s.id, mode:'cancel' }; render(); } } }));
        line.appendChild(acts);
      }
      if(T.open && T.open.id === s.id){
        if(T.open.mode === 'pay') line.appendChild(payForm(s, owed));
        if(T.open.mode === 'cancel') line.appendChild(cancelForm(s));
        if(T.open.mode === 'return') line.appendChild(returnForm(s));
      }
      tb.appendChild(el('tr', null, [line]));
    });
    tbl.appendChild(tb); wrap.appendChild(tbl); root.appendChild(card('المبيعات', [wrap]));
  }
  function payForm(s, owed){
    const amt = inp('number', 'المبلغ', { id:'pay-amt', min:0, step:'any', value:String(owed) });
    const acc = sel([['', 'اختار الخزنة']].concat(T.accs.filter(a => !a.archived_at).map(a => [a.id, a.name])), '', { id:'pay-acc' });
    const st = el('div', { class:'p1-status', id:'pay-status' });
    return el('div', { class:'p3-box' }, [el('b', { text:'تحصيل من العميل (المتبقي ' + fmtM(owed) + ' ج)' }),
      el('div', { class:'p1-grid' }, [field('المبلغ', amt), field('الخزنة', acc)]),
      el('div', { class:'btn-row' }, [el('button', { class:'btn btn-primary', id:'pay-save', text:'سجل التحصيل', on:{ click: async () => {
        if(num(amt.value) <= 0){ setStatus(st, 'err', 'اكتب مبلغ صحيح'); return; }
        if(!acc.value){ setStatus(st, 'err', 'اختار الخزنة'); return; }
        await runOp(st, { key:null }, key => sb().rpc('pay_sale', { p_sale:s.id, p_account:acc.value, p_amount:num(amt.value), p_date:null, p_key:key }), refresh);
      } } })]), st]);
  }
  function cancelForm(s){
    const kind = sel(Object.keys(cancelKinds).map(k => [k, cancelKinds[k]]), 'entry_error', { id:'cancel-kind' });
    const why = inp('text', 'سبب الإلغاء (إجباري)', { id:'cancel-why', maxlength:200 });
    const st = el('div', { class:'p1-status', id:'cancel-status' });
    return el('div', { class:'p3-box' }, [el('b', { text:'إلغاء البيع' }),
      el('p', { class:'p3-note', text:'«إدخال بالغلط»: المخزون والفلوس بيرجعوا زي الأول والتكلفة بتختفي. «بعد التجهيز»: الفلوس بترجع والمكونات بتفضل مستهلكة والتكلفة بتتحول لخسارة مرة واحدة.' }),
      el('div', { class:'p1-grid' }, [field('نوع الإلغاء', kind), field('السبب', why)]),
      el('div', { class:'btn-row' }, [el('button', { class:'btn btn-primary', id:'cancel-save', text:'نفذ الإلغاء', on:{ click: async () => {
        if(!why.value.trim()){ setStatus(st, 'err', 'لازم تكتب سبب الإلغاء'); return; }
        await runOp(st, { key:null }, key => sb().rpc('cancel_sale', { p_sale:s.id, p_kind:kind.value, p_reason:why.value.trim(), p_key:key }), refresh);
      } } })]), st]);
  }
  function returnForm(s){
    const its = itemsOf(s.id);
    const st = el('div', { class:'p1-status', id:'ret-status' });
    const why = inp('text', 'سبب المرتجع (اختياري)', { id:'ret-why', maxlength:200 });
    const acc = sel([['', 'من غير خزنة (مفيش فلوس تترد)']].concat(T.accs.filter(a => !a.archived_at).map(a => [a.id, a.name])), '', { id:'ret-acc' });
    const rows = its.map(i => {
      const q = inp('number', 'الكمية', { min:0, step:'any', value:'0', id:'ret-qty-' + i.id });
      const c = sel([['good', conds.good], ['damaged', conds.damaged]], 'good', { id:'ret-cond-' + i.id });
      return el('div', { class:'p3-box' }, [el('b', { text:i.product_name + ' — الكمية المتبقية للإرجاع ' + fmtM(i.qty) + ' بسعر ' + fmtM(i.unit_price) }),
        el('div', { class:'p1-grid' }, [field('الكمية المرتجعة', q), field('حالتها', c)])]);
    });
    return el('div', { class:'p3-box' }, [el('b', { text:'مرتجع بيع' }),
      el('p', { class:'p3-note', text:'الصالح بيرجع للمخزون بتكلفته الأصلية، والتالف مبيرجعش وبتتحول تكلفته لخسارة. لو العميل دفع أكتر من المتبقي بعد المرتجع لازم تختار خزنة لرد الزيادة.' })].concat(rows).concat([
      el('div', { class:'p1-grid' }, [field('السبب', why), field('الخزنة', acc)]),
      el('div', { class:'btn-row' }, [el('button', { class:'btn btn-primary', id:'ret-save', text:'احفظ المرتجع', on:{ click: async () => {
        const items = its.map(i => ({ sale_item_id:i.id, qty:num(document.getElementById('ret-qty-' + i.id).value), condition:document.getElementById('ret-cond-' + i.id).value })).filter(x => x.qty > 0);
        if(!items.length){ setStatus(st, 'err', 'اكتب كمية في بند واحد على الأقل'); return; }
        await runOp(st, { key:null }, key => sb().rpc('create_sale_return', { p_sale:s.id, p_items:items, p_reason:why.value || null, p_account:acc.value || null, p_date:null, p_key:key }), refresh);
      } } })]), st]));
  }

  /* ---------- customers ---------- */
  const custKey = { key:null };
  function viewCustomers(root){
    const name = inp('text', 'اسم العميل', { id:'cust-name', maxlength:120 }), phone = inp('text', 'التليفون (اختياري)', { id:'cust-phone', maxlength:40 });
    const st = el('div', { class:'p1-status', id:'cust-status' });
    const list = el('div', { id:'cust-list' });
    T.custs.forEach(c => {
      const owed = T.sales.filter(s => s.customer_id === c.id).reduce((a, s) => a + owedOf(s), 0);
      list.appendChild(el('div', { class:'p3-box' }, [el('b', { text:c.name + (c.archived_at ? ' (مؤرشف)' : '') }), el('span', { text:' ' + (c.phone || '') }),
        el('div', { class:'p3-note', text:'مستحق على العميل: ' + fmtM(owed) + ' ج' }),
        el('button', { class:'btn btn-ghost', style:'margin-inline-start:10px', text:c.archived_at ? 'رجّعه' : 'أرشفه', on:{ click: async () => { await runOp(st, { key:null }, () => sb().rpc('archive_customer', { p_customer:c.id, p_archive:!c.archived_at }), refresh); } } })]));
    });
    if(!T.custs.length) list.appendChild(el('p', { class:'hint', text:'مفيش عملاء لسه. ضيف عميل عشان تقدر تسجل بيع آجل.' }));
    root.appendChild(card('العملاء', [el('div', { class:'p1-grid' }, [field('الاسم', name), field('التليفون', phone)]),
      el('div', { class:'btn-row' }, [el('button', { class:'btn btn-primary', id:'cust-add', text:'إضافة عميل', on:{ click: async () => {
        if(!name.value.trim()){ setStatus(st, 'err', 'اكتب اسم العميل'); return; }
        const ok = await runOp(st, custKey, key => sb().rpc('create_customer', { p_business:S.biz, p_name:name.value.trim(), p_phone:phone.value || null, p_key:key }), refresh);
        if(ok){ name.value = ''; phone.value = ''; }
      } } })]), st, list]));
  }

  /* ---------- dashboard ---------- */
  function viewDash(root){
    const from = inp('date', '', { id:'dash-from', value:T.from, max:today() }), to = inp('date', '', { id:'dash-to', value:T.to, max:today() });
    const out = el('div', { id:'dash-out' });
    const st = el('div', { class:'p1-status', id:'dash-status' });
    function paint(){
      clear(out);
      if(!T.sum){ out.appendChild(el('p', { class:'hint', text:'اضغط «اعرض» عشان تشوف أرقام الفترة.' })); return; }
      const s = T.sum;
      const kpi = el('div', { class:'p3-kpi' });
      [['صافي المبيعات', fmtM(s.net_sales) + ' ج'], ['إجمالي الربح', fmtM(s.gross_profit) + ' ج'],
       ['خسائر الهالك والاستهلاك', fmtM(num(s.waste_losses) + num(s.damaged_return_loss) + num(s.cancel_after_prep_loss)) + ' ج'],
       ['عدد المبيعات', String(s.sales_count)]].forEach(k => kpi.appendChild(el('div', null, [el('span', { class:'p3-note', text:k[0] }), el('b', { text:k[1] })])));
      out.appendChild(kpi);
      const det = el('div', { class:'p3-sum' });
      det.appendChild(el('div', { text:'من ' + s.from + ' إلى ' + s.to }));
      det.appendChild(el('div', { text:'تكلفة الخامات: ' + fmtM(s.cogs_ingredients) + ' ج | التكلفة الثابتة: ' + fmtM(s.cogs_fixed) + ' ج' }));
      det.appendChild(el('div', { text:'هالك واستهلاك: ' + fmtM(s.waste_losses) + ' ج | مرتجع تالف: ' + fmtM(s.damaged_return_loss) + ' ج | إلغاء بعد التجهيز: ' + fmtM(s.cancel_after_prep_loss) + ' ج | تسويات جرد: ' + fmtM(s.stocktake_adjustment) + ' ج' }));
      if(T.pnl){
        det.appendChild(el('div', { id:'dash-exp', text:'الربح بعد المصروفات المسجلة: ' + fmtM(T.pnl.profit_after_expenses) + ' ج' }));
        det.appendChild(el('div', { class:'p3-note', id:'dash-exp-note', text:T.pnl.note || 'ده مش صافي الربح النهائي' }));
      } else {
        det.appendChild(el('div', { id:'dash-exp', text:'المصروفات بتتفعل في المرحلة 4' }));
      }
      out.appendChild(det);
    }
    root.appendChild(card('لوحة المبيعات', [
      el('p', { class:'hint', text:'صافي المبيعات = الإجمالي − الخصم − المرتجعات. إجمالي الربح = صافي المبيعات − تكلفة البضاعة المباعة (خامات من المخزون وقت البيع + التكلفة الثابتة). الملغي مش داخل.' }),
      el('div', { class:'p1-grid' }, [field('من تاريخ', from), field('لتاريخ', to)]),
      el('div', { class:'btn-row' }, [el('button', { class:'btn btn-primary', id:'dash-go', text:'اعرض', on:{ click: async () => {
        setStatus(st, 'wait', 'بيحسب...');
        const r = await sb().rpc('sale_summary', { p_business:S.biz, p_from:from.value, p_to:to.value });
        if(r.error){ setStatus(st, 'err', stockMsg(friendlyError(r.error))); return; }
        T.sum = r.data; T.from = from.value; T.to = to.value;
        const p = await sb().rpc('pnl_report', { p_business:S.biz, p_from:from.value, p_to:to.value });
        T.pnl = p.error ? null : p.data;
        setStatus(st, 'ok', 'تم'); paint();
      } } })]), st, out]));
    paint();
  }



  function stockMsg(msg){
    const m = String(msg || '').match(/المخزون مش كفاية:\s*(.+?)\s+ناقص\s+([\d.]+)\s*\(المتاح\s+([\d.]+)\)/);
    if(!m) return msg;
    const name = m[1], need = parseFloat(m[2]), have = parseFloat(m[3]);
    const unit = have >= 1000 ? 'كيلو' : '';
    const div = have >= 1000 ? 1000 : 1;
    const f = v => { const x = Math.round(v / div * 100) / 100; return x.toLocaleString('en-US'); };
    return 'المخزون مش كفاية: ' + name + ' — ناقص ' + f(need) + ' ' + unit + ' والمتاح ' + f(have) + ' ' + unit;
  }
  /* ---------- quick day sales ---------- */
  function viewDay(root){
    const qs = {};
    const st = el('div', { class:'p1-status', id:'day-status' });
    const rows = el('div', { id:'day-rows' });
    const prods = liveProds();
    const cashAcc = T.accs.filter(a => !a.archived_at && a.kind === 'cash')[0] || T.accs.filter(a => !a.archived_at)[0] || null;
    const tot = el('div', { class:'p3-sum', id:'day-sum' });
    const review = el('div', { class:'p3-review', id:'day-review' });
    review.style.display = 'none';
    review.style.background = '#fff8e1';
    review.style.border = '1px solid #e0c68a';
    review.style.borderRadius = '10px';
    review.style.padding = '10px';
    review.style.margin = '10px 0';
    const money = v => Math.round(num(v) * 100) / 100;
    // مفتاح العملية بيتولد مرة لكل مسودة، وبيفضل نفسه في إعادة المحاولة، وبيتجدد بعد النجاح
    // أو لما الكميات تتغير — كده دبل كليك أو انقطاع الاتصال ما بيعملوش بيعة تانية.
    let draftKey = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2);
    let busy = false;
    const newKey = () => { if(!busy) draftKey = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2); };
    function total(){ return money(prods.reduce((a, p) => a + num(qs[p.id] ? qs[p.id].value : 0) * priceOf(p), 0)); }
    function recordedToday(){ return money(T.sales.filter(s => s.status !== 'cancelled' && s.business_date === today()).reduce((a, s) => a + num(s.total) - T.rets.filter(r => r.sale_id === s.id).reduce((b, r) => b + num(r.refund_total), 0), 0)); }
    function paintSum(){ const t = total(), rec = recordedToday(); clear(tot);
      tot.appendChild(el('div', { id:'day-recorded', text:'إجمالي مبيعات اليوم المسجلة: ' + fmtM(rec) + ' ج' }));
      tot.appendChild(el('div', { id:'day-draft', text:'الكميات اللي فوق لسه ما اتحفظتش: ' + fmtM(t) + ' ج' }));
      tot.appendChild(el('div', { class:'p3-note', text: cashAcc ? ('الدفع كاش على «' + cashAcc.name + '»، والمخزن بيتخصم لوحده على حسب وصفة كل منتج.') : 'مفيش خزنة متاحة، سجّل خزنة الأول عشان الفلوس تتحسب.' })); }
    if(!prods.length){ rows.appendChild(el('div', { class:'p3-note', text:'مفيش منتجات محفوظة. احسب منتج واحفظه الأول من «حاسبة التكلفة» أو «منتجاتي».' })); }
    prods.forEach(p => {
      const q = inp('number', '0', { min:0, step:'any', value:'0', id:'day-qty-' + p.id });
      qs[p.id] = q;
      q.addEventListener('input', () => { paintSum(); newKey(); hideReview(); });
      rows.appendChild(el('div', { class:'p3-row' }, [el('div', { text:productLabel(p) + ' — ' + fmtM(priceOf(p)) + ' ج' }), q]));
    });
    root.appendChild(card('مبيعات اليوم', [
      el('p', { class:'hint', text:'اكتب الكمية اللي بعتها من كل منتج، واضغط حفظ مرة واحدة. كل بيعة بتتسجل بكاش على الخزنة، والمخزن بيتخصم تلقائي.' }),
      rows, tot, review,
      el('div', { class:'btn-row' }, [el('button', { class:'btn btn-primary', id:'day-save', text:'احفظ مبيعات اليوم', on:{ click: async () => {
        if(busy) return;
        const its = prods.filter(p => num(qs[p.id].value) > 0).map(p => ({ product_id:p.id, qty:num(qs[p.id].value), unit_price:priceOf(p) }));
        if(!its.length){ setStatus(st, 'err', 'اكتب كمية لواحد على الأقل'); return; }
        const t = total();
        if(t <= 0){ setStatus(st, 'err', 'إجمالي مبيعات اليوم لازم يكون أكبر من صفر'); return; }
        showReview(its, t);
      } } })]), st]));
    function hideReview(){ review.style.display = 'none'; }
    function showReview(its, t){
      setStatus(st, '', '');
      clear(review);
      review.appendChild(el('div', { class:'p3-review-title', text:'راجع قبل الحفظ' }));
      its.forEach(i => {
        const p = prods.find(x => x.id === i.product_id) || {};
        review.appendChild(el('div', { class:'p3-review-row', text:'• ' + productLabel(p) + ' × ' + i.qty + ' = ' + fmtM(money(i.qty * i.unit_price)) + ' ج' }));
      });
      review.appendChild(el('div', { class:'p3-review-row', text:'الإجمالي: ' + fmtM(t) + ' ج — كاش على «' + (cashAcc ? cashAcc.name : 'مفيش خزنة') + '»' }));
      review.appendChild(el('div', { class:'p3-note', text:'المخزون هيتخصم فورًا، ومفيش خصم ولا آجل في الشاشة السريعة.' }));
      review.appendChild(el('div', { class:'btn-row' }, [
        el('button', { class:'btn btn-primary', id:'day-confirm', text:'تأكيد الحفظ', on:{ click: () => doSave(its, t) } }),
        el('button', { class:'btn', id:'day-back', text:'رجوع', on:{ click: hideReview } })
      ]));
      review.style.display = '';
    }
    async function doSave(its, t){
      if(busy) return;
      busy = true;
      const btns = document.querySelectorAll('#day-confirm, #day-save');
      btns.forEach(b => { b.disabled = true; });
      setStatus(st, 'wait', 'بيسجل...');
      try {
        const r = await sb().rpc('record_sale', { p_business:S.biz, p_branch:null, p_customer:null, p_date:today(), p_items:its, p_discount:0, p_note:'مبيعات اليوم', p_account:(cashAcc ? cashAcc.id : null), p_paid:t, p_key:draftKey });
        if(r.error){ setStatus(st, 'err', stockMsg(friendlyError(r.error))); return; }
        draftKey = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2);
        hideReview();
        Object.keys(qs).forEach(k => { qs[k].value = '0'; });
        paintSum();
        try { await load(); } catch(e) {}
        paintSum();
        setStatus(st, 'ok', 'تم حفظ مبيعات اليوم: ' + fmtM(t) + ' ج');
      } catch(e) {
        setStatus(st, 'err', 'الاتصال اتقطع قبل ما نوصل التأكيد. اضغط «تأكيد الحفظ» تاني — نفس البيعة، مش هتتسجل مرتين.');
      } finally {
        busy = false;
        document.querySelectorAll('#day-confirm, #day-save').forEach(b => { b.disabled = false; });
      }
    }
    paintSum();
  }

  const tabs = [['sale', 'بيع جديد', viewSale], ['day', 'مبيعات اليوم', viewDay], ['list', 'المبيعات', viewList], ['cust', 'العملاء', viewCustomers], ['dash', 'لوحة المبيعات', viewDash]];
  function render(){
    const root = $('sales-body'); if(!root) return; clear(root);
    const bar = el('div', { class:'p3-tabs', role:'tablist' });
    tabs.forEach(t => bar.appendChild(el('button', { id:'p3tab-' + t[0], class:T.tab === t[0] ? 'active' : '', text:t[1], role:'tab', on:{ click: () => { T.tab = t[0]; T.open = null; render(); } } })));
    root.appendChild(bar);
    if(S.status === 'read_only') root.appendChild(el('div', { class:'p1-banner ro', text:'المشروع في وضع القراءة فقط.' }));
    tabs.find(t => t[0] === T.tab)[2](root);
    if(flash){ const f = el('div', { id:'p3-flash' }); setStatus(f, 'ok', flash); root.insertBefore(f, bar.nextSibling); flash = ''; }
  }
  async function onShow(p){
    if(p !== 'sales') return;
    const login = $('sales-login'), body = $('sales-body'); login.style.display = 'none';
    try { const ok = await P.ensureReady(); if(!ok){ login.style.display = ''; body.style.display = 'none'; return; } await load(); body.style.display = ''; render(); }
    catch(e){ login.style.display = ''; login.textContent = 'حصلت مشكلة في التحميل: ' + friendlyError(e); }
  }
  // showPage lives in p0-calc.js and only knows P1/P2; wrap it so the sales page loads too.
  if(window.showPage && !window.showPage.__p3){
    const orig = window.showPage;
    const wrapped = function(p){ orig(p); onShow(p); };
    wrapped.__p3 = true;
    window.showPage = wrapped;
  }
  window.P3 = { onShow, _state:T };
})();
