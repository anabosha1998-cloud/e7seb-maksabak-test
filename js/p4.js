/* Phase 4: expenses (paid / accrued) + reports (profit after recorded expenses, inventory value, cash flow, CSV). Needs window.P1. */
(function(){
  'use strict';
  const P = window.P1, S = P._state, el = P.el, clear = P.clear, num = P.num, fmtM = P.fmtM, setStatus = P.setStatus, friendlyError = P.friendlyError;
  const $ = id => document.getElementById(id);
  const sb = () => window.__e7sb || null;
  const today = () => new Date(new Date().toLocaleString('en-US', { timeZone:'Africa/Cairo' })).toISOString().slice(0, 10);
  const monthStart = () => today().slice(0, 8) + '01';
  const cats = [['rent','إيجار'],['salaries','رواتب'],['electricity','كهربا'],['gas','غاز'],['transport','نقل ومواصلات'],['marketing','تسويق'],['maintenance','صيانة'],['other','مصروفات أخرى']];
  const catName = c => { const x = cats.find(y => y[0] === c); return x ? x[1] : c; };
  const accKinds = { cash:'كاش', wallet:'محفظة', bank:'بنك' };
  const T = { exp:[], accs:[], loaded:false, tab:'add', pnl:null, inv:null, cf:null, from:'', to:'', key:null };

  const css = document.createElement('style');
  css.textContent = '.p4-tabs{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px}.p4-tabs button{padding:8px 12px;border-radius:10px;border:1px solid #ccd;background:#fff;cursor:pointer;font:inherit}.p4-tabs button.active{background:#1f6f5c;color:#fff;border-color:#1f6f5c}.p4-tbl{width:100%;border-collapse:collapse;font-size:14px}.p4-tbl th,.p4-tbl td{padding:6px 8px;border-bottom:1px solid #e3e6ea;text-align:right}.p4-wrap{overflow-x:auto}.p4-box{border:1px solid #e3e6ea;border-radius:12px;padding:10px;margin:10px 0}.p4-kpi{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:10px 0}.p4-kpi>div{background:#fff;border:1px solid #e3e6ea;border-radius:10px;padding:10px}.p4-kpi b{display:block;font-size:19px;margin-top:4px}.p4-row{display:grid;grid-template-columns:2fr 1fr 1fr auto;gap:6px;margin-bottom:6px;align-items:end}.p4-line{display:flex;justify-content:space-between;gap:10px;padding:5px 0;border-bottom:1px dashed #e3e6ea}.p4-line b{white-space:nowrap}.p4-total{display:flex;justify-content:space-between;gap:10px;padding:8px 0;font-weight:700;border-top:2px solid #1f6f5c;margin-top:6px}.p4-note{color:#6b7280;font-size:13px;margin-top:6px}.p4-acts{display:flex;flex-wrap:wrap;gap:6px}.p4-acts button{padding:6px 10px;border-radius:8px;border:1px solid #ccd;background:#fff;cursor:pointer;font:inherit}.p4-paid{color:#1f6f5c;font-weight:700}.p4-acc{color:#b26a00;font-weight:700}@media(max-width:560px){.p4-row{grid-template-columns:1fr 1fr}.p4-kpi{grid-template-columns:1fr}}';
  document.head.appendChild(css);

  const sel = (opts, val, attrs) => { const s = el('select', attrs || {}); opts.forEach(o => { const x = el('option', { value:o[0], text:o[1] }); if(String(o[0]) === String(val)) x.selected = true; s.appendChild(x); }); return s; };
  const field = (label, node) => el('div', null, [el('label', { text:label }), node]);
  const inp = (type, ph, extra) => el('input', Object.assign({ type, placeholder:ph || '' }, extra || {}));
  const card = (title, kids) => el('div', { class:'card' }, [el('h2', { text:title })].concat(kids));
  const newKey = () => 'p4-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
  const accBal = id => T.accs.find(a => a.id === id) ? T.pays.filter(p => p.account_id === id).reduce((a, p) => a + num(p.amount), 0) : 0;

  async function load(){
    const c = sb();
    const q = (t, s) => c.from(t).select(s).eq('business_id', S.biz);
    const [ex, ac, py] = await Promise.all([
      q('expenses', 'id,category,amount,expense_date,note,status,account_id,payment_id,paid_at,archived_at,created_at').order('expense_date', { ascending:false }).limit(200),
      q('cash_accounts', 'id,name,kind,archived_at').order('created_at'),
      q('payments', 'id,account_id,amount')
    ]);
    const e = [ex, ac, py].find(x => x.error); if(e) throw e.error;
    T.exp = ex.data || []; T.accs = ac.data || []; T.pays = py.data || []; T.loaded = true;
    if(!T.from){ T.from = monthStart(); T.to = today(); }
  }
  const live = () => T.exp.filter(e => !e.archived_at);
  const inPeriod = (e, f, t) => e.expense_date >= f && e.expense_date <= t;
  const sumOf = (f, t, st) => live().filter(e => inPeriod(e, f, t) && (!st || e.status === st)).reduce((a, e) => a + num(e.amount), 0);

  /* ---------- add expense ---------- */
  function viewAdd(root){
    const cat = sel(cats, 'rent', { id:'exp-cat' });
    const amount = inp('number', '0', { id:'exp-amount', min:'0.01', step:'any', inputmode:'decimal' });
    const date = inp('date', '', { id:'exp-date', value:today(), max:today() });
    const note = inp('text', 'ملاحظة (اختياري)', { id:'exp-note', maxlength:200 });
    const status = sel([['paid','مدفوع دلوقتي (بيطلع من الخزنة)'],['accrued','مستحق (اتسجل بس، لسه ما اتدفعش)']], 'paid', { id:'exp-status' });
    const acc = sel([['', 'اختار الخزنة']].concat(T.accs.filter(a => !a.archived_at).map(a => [a.id, a.name + ' — ' + accKinds[a.kind] + ' (' + fmtM(accBal(a.id)) + ')'])), '', { id:'exp-acc' });
    const st = el('div', { class:'p1-status', id:'exp-status-msg' });
    const accWrap = el('div', { id:'exp-acc-wrap' }, [field('الخزنة اللي اتدفع منها', acc)]);
    const sync = () => { accWrap.style.display = status.value === 'paid' ? '' : 'none'; };
    status.addEventListener('change', sync); sync();
    const save = el('button', { class:'btn btn-primary', id:'exp-save', text:'سجّل المصروف', on:{ click: async () => {
      if(!amount.value || num(amount.value) <= 0){ setStatus(st, 'err', 'اكتب مبلغ أكبر من صفر'); return; }
      if(status.value === 'paid' && !acc.value){ setStatus(st, 'err', 'اختار الخزنة اللي اتدفع منها'); return; }
      setStatus(st, 'wait', 'بيسجل...');
      const r = await sb().rpc('create_expense', { p_business:S.biz, p_category:cat.value, p_amount:num(amount.value), p_date:date.value, p_note:note.value, p_status:status.value, p_account:status.value === 'paid' ? acc.value : null, p_key:newKey() });
      if(r.error){ setStatus(st, 'err', friendlyError(r.error)); return; }
      setStatus(st, 'ok', 'اتسجل المصروف');
      amount.value = ''; note.value = '';
      await load(); render();
    } } });
    root.appendChild(card('مصروف جديد', [
      el('p', { class:'hint', text:'المصروف المسجل بيقلل الربح بعد المصروفات في الفترة اللي تاريخه فيها، سواء اتدفع أو لسه مستحق. المدفوع بس هو اللي بيطلع من الخزنة. المشتريات والتغليف مش مصروفات هنا.' }),
      el('div', { class:'p1-grid' }, [field('نوع المصروف', cat), field('المبلغ (ج)', amount)]),
      el('div', { class:'p1-grid' }, [field('التاريخ', date), field('الحالة', status)]),
      accWrap,
      field('ملاحظة', note),
      el('div', { class:'btn-row' }, [save]), st
    ]));
  }

  /* ---------- list ---------- */
  function viewList(root){
    const from = inp('date', '', { id:'exp-from', value:monthStart() });
    const to = inp('date', '', { id:'exp-to', value:today() });
    const body = el('div', { id:'exp-list-body' });
    const paint = () => {
      clear(body);
      const f = from.value, t = to.value;
      const rec = sumOf(f, t), paid = sumOf(f, t, 'paid');
      body.appendChild(el('div', { class:'p4-kpi' }, [
        el('div', null, [el('span', { text:'مصروفات الفترة (مسجلة)' }), el('b', { id:'exp-kpi-rec', text:fmtM(rec) + ' ج' })]),
        el('div', null, [el('span', { text:'منها مدفوع' }), el('b', { id:'exp-kpi-paid', text:fmtM(paid) + ' ج' })]),
        el('div', null, [el('span', { text:'لسه مستحق' }), el('b', { id:'exp-kpi-acc', text:fmtM(rec - paid) + ' ج' })]),
        el('div', null, [el('span', { text:'عدد المصروفات' }), el('b', { text:String(live().filter(e => inPeriod(e, f, t)).length) })])
      ]));
      const rows = live().filter(e => inPeriod(e, f, t));
      if(!rows.length){ body.appendChild(el('p', { class:'hint', text:'مفيش مصروفات في الفترة دي.' })); return; }
      const tbl = el('table', { class:'p4-tbl' });
      tbl.appendChild(el('thead', null, [el('tr', null, ['التاريخ','النوع','المبلغ','الحالة','ملاحظة',''].map(h => el('th', { text:h })))]));
      const tb = el('tbody');
      rows.forEach(e => {
        const acts = el('div', { class:'p4-acts' });
        if(e.status === 'accrued'){
          acts.appendChild(el('button', { text:'ادفع', 'data-pay':e.id, on:{ click: async ev => {
            const acc = T.accs.filter(a => !a.archived_at)[0];
            if(!acc){ alert('مفيش خزنة. افتح خزنة الأول من المخزن والمشتريات.'); return; }
            if(!confirm('تدفع ' + fmtM(num(e.amount)) + ' ج من خزنة «' + acc.name + '»؟')) return;
            ev.target.disabled = true;
            const r = await sb().rpc('pay_expense', { p_expense:e.id, p_account:acc.id, p_date:today(), p_key:newKey() });
            if(r.error){ alert(friendlyError(r.error)); ev.target.disabled = false; return; }
            await load(); render();
          } } }));
        }
        acts.appendChild(el('button', { text:e.archived_at ? 'رجّعه' : 'أرشفة', 'data-arch':e.id, on:{ click: async ev => {
          ev.target.disabled = true;
          const r = await sb().rpc('archive_expense', { p_expense:e.id, p_archive:!e.archived_at });
          if(r.error){ alert(friendlyError(r.error)); ev.target.disabled = false; return; }
          await load(); render();
        } } }));
        tb.appendChild(el('tr', { 'data-exp':e.id }, [
          el('td', { text:e.expense_date }),
          el('td', { text:catName(e.category) }),
          el('td', { text:fmtM(num(e.amount)) }),
          el('td', null, [el('span', { class:e.status === 'paid' ? 'p4-paid' : 'p4-acc', text:e.status === 'paid' ? 'مدفوع' : 'مستحق' })]),
          el('td', { text:e.note || '—' }),
          el('td', null, [acts])
        ]));
      });
      tbl.appendChild(tb);
      body.appendChild(el('div', { class:'p4-wrap' }, [tbl]));
      const arch = T.exp.filter(e => e.archived_at);
      if(arch.length) body.appendChild(el('p', { class:'p4-note', text:'فيه ' + arch.length + ' مصروف مؤرشف مش داخل الحساب.' }));
    };
    const go = el('button', { class:'btn btn-primary', text:'اعرض', on:{ click: paint } });
    root.appendChild(card('المصروفات', [
      el('div', { class:'p1-grid' }, [field('من تاريخ', from), field('لتاريخ', to)]),
      el('div', { class:'btn-row' }, [go]), body
    ]));
    paint();
  }

  /* ---------- reports ---------- */
  function money(x){ return fmtM(num(x)) + ' ج'; }
  function buildPnlRows(p){
    const rows = [
      ['إجمالي المبيعات في الفترة', num(p.gross_sales), 'net'],
      ['مرتجعات المبيعات في الفترة', -num(p.sales_returns), 'net'],
      ['صافي المبيعات بعد المرتجعات', p.net_sales, 'total'],
      ['تكلفة الخامات (COGS)', -num(p.cogs_ingredients), 'cost'],
      ['منها تكلفة مرتجعة (داخل COGS، مش بتتحسب تاني)', num(p.return_cost_reversed), 'info'],
      ['التكلفة الثابتة (تغليف وغيره)', -num(p.cogs_fixed), 'cost'],
      ['إجمالي الربح', p.gross_profit, 'total'],
      ['خسائر الهالك والاستهلاك', -num(p.waste_losses), 'cost'],
      ['خسائر مرتجعات تالفة', -num(p.damaged_return_loss), 'cost'],
      ['خسائر إلغاء بعد التحضير', -num(p.cancel_after_prep_loss), 'cost'],
      ['تسويات الجرد', num(p.stocktake_adjustment), 'other'],
      ['فرق مرتجع شراء', num(p.supplier_return_variance), 'other'],
      ['تخفيض تكلفة مشتريات مستهلكة', num(p.supplier_consumed_refund), 'other'],
      ['تعويضات موردين', num(p.supplier_compensation), 'other'],
      ['المصروفات المسجلة', -num(p.expenses_recorded), 'cost']
    ];
    const shown = Math.round(rows.filter(r => r[2] !== 'total' && r[2] !== 'info').reduce((a, r) => a + Math.round(num(r[1]) * 100) / 100, 0) * 100) / 100;
    const diff = Math.round((num(p.profit_after_expenses) - shown) * 100) / 100;
    return { rows, shown, diff };
  }
  function viewReports(root){
    const from = inp('date', '', { id:'rep-from', value:monthStart() });
    const to = inp('date', '', { id:'rep-to', value:today() });
    const st = el('div', { class:'p1-status', id:'rep-status' });
    const out = el('div', { id:'rep-out' });
    const go = el('button', { class:'btn btn-primary', id:'rep-go', text:'اعرض التقارير', on:{ click: async () => {
      setStatus(st, 'wait', 'بيحسب...');
      const c = sb();
      const [p, i, cf] = await Promise.all([
        c.rpc('pnl_report', { p_business:S.biz, p_from:from.value, p_to:to.value }),
        c.rpc('inventory_value', { p_business:S.biz }),
        c.rpc('cash_flow', { p_business:S.biz, p_from:from.value, p_to:to.value })
      ]);
      const err = p.error || i.error || cf.error;
      if(err){ setStatus(st, 'err', friendlyError(err)); return; }
      T.pnl = p.data; T.inv = i.data; T.cf = cf.data; T.from = from.value; T.to = to.value;
      setStatus(st, 'ok', 'تم'); paint();
    } } });
    const csv = el('button', { class:'btn btn-ghost', id:'rep-csv', text:'نزّل CSV', on:{ click: () => {
      if(!T.pnl){ alert('اعرض التقرير الأول.'); return; }
      const p = T.pnl, b = buildPnlRows(p);
      const lines = [['البند','القيمة']];
      b.rows.forEach(r => lines.push([r[0], num(r[1]).toFixed(2)]));
      if(Math.abs(b.diff) >= 0.005) lines.push(['فرق تقريب العرض', b.diff.toFixed(2)]);
      lines.push(['الربح بعد المصروفات المسجلة', num(p.profit_after_expenses).toFixed(2)]);
      lines.push([p.note || 'ده مش صافي الربح النهائي', '']);
      lines.push(['', '']);
      lines.push(['قيمة المخزون', num(T.inv.total_value).toFixed(2)]);
      lines.push(['مكونات فيها رصيد', String(T.inv.ingredients_with_stock)]);
      lines.push(['رصيد الخزن أول الفترة', num(T.cf.opening_balance).toFixed(2)]);
      lines.push(['داخل', num(T.cf.cash_in).toFixed(2)]);
      lines.push(['خارج', num(T.cf.cash_out).toFixed(2)]);
      lines.push(['صافي التدفق', num(T.cf.net_flow).toFixed(2)]);
      lines.push(['رصيد الخزن آخر الفترة', num(T.cf.closing_balance).toFixed(2)]);
      lines.push(['الفترة', T.from + ' إلى ' + T.to]);
      const text = lines.map(r => r.map(x => '"' + String(x).replace(/"/g, '""') + '"').join(',')).join('\r\n');
      const blob = new Blob(['\ufeff' + text], { type:'text/csv;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'تقرير-الأرباح-' + T.from + '-' + T.to + '.csv';
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(a.href), 3000);
    } } });
    function paint(){
      clear(out);
      if(!T.pnl) return;
      const p = T.pnl, b = buildPnlRows(p);
      const box = el('div', { class:'p4-box', id:'rep-pnl' });
      box.appendChild(el('div', { class:'p4-line' }, [el('span', { text:'الفترة' }), el('b', { text:T.from + ' ← ' + T.to })]));
      b.rows.forEach(r => {
        const isTotal = r[2] === 'total';
        const line = el('div', { class:'p4-line' }, [el('span', { text:r[0] }), el('b', { text:money(r[1]) })]);
        if(isTotal) line.style.fontWeight = '700';
        if(r[2] === 'info'){ line.style.opacity = '0.7'; line.style.fontSize = '13px'; }
        box.appendChild(line);
      });
      if(Math.abs(b.diff) >= 0.005){
        box.appendChild(el('div', { class:'p4-line', id:'rep-rounding' }, [el('span', { text:'فرق تقريب العرض' }), el('b', { text:money(b.diff) })]));
      }
      box.appendChild(el('div', { class:'p4-total', id:'rep-profit' }, [el('span', { text:'الربح بعد المصروفات المسجلة' }), el('b', { text:money(p.profit_after_expenses) })]));
      box.appendChild(el('p', { class:'p4-note', id:'rep-note', text:p.note || 'ده مش صافي الربح النهائي' }));
      box.appendChild(el('p', { class:'p4-note', text:'مش داخل: ضرائب، إهلاك، تمويل، مسحوبات المالك، وأي مصروف لسه ما اتسجلش. المصروفات المدفوعة في الفترة: ' + money(p.expenses_paid) + ' — الفرق بينها وبين المسجلة هو المستحق اللي لسه ما اتدفعش.' }));
      out.appendChild(box);
      const inv = el('div', { class:'p4-box', id:'rep-inv' }, [
        el('div', { class:'p4-line' }, [el('span', { text:'قيمة المخزون (بسعر الشراء الواصل)' }), el('b', { text:money(T.inv.total_value) })]),
        el('p', { class:'p4-note', text:'عدد المكونات اللي فيها رصيد: ' + T.inv.ingredients_with_stock + ' — بتاريخ ' + (T.inv.as_of || '') })
      ]);
      out.appendChild(card('قيمة المخزون', [inv]));
      const cf = el('div', { class:'p4-box', id:'rep-cash' }, [
        el('div', { class:'p4-line' }, [el('span', { text:'رصيد الخزن أول الفترة' }), el('b', { text:money(T.cf.opening_balance) })]),
        el('div', { class:'p4-line' }, [el('span', { text:'داخل' }), el('b', { text:money(T.cf.cash_in) })]),
        el('div', { class:'p4-line' }, [el('span', { text:'خارج' }), el('b', { text:money(T.cf.cash_out) })]),
        el('div', { class:'p4-line' }, [el('span', { text:'صافي التدفق' }), el('b', { text:money(T.cf.net_flow) })]),
        el('div', { class:'p4-total' }, [el('span', { text:'رصيد الخزن آخر الفترة' }), el('b', { text:money(T.cf.closing_balance) })])
      ]);
      out.appendChild(card('الحركة النقدية', [cf]));
    }
    root.appendChild(card('التقارير', [
      el('p', { class:'hint', text:'تقرير الأرباح بيخصم المصروفات المسجلة في الفترة (مدفوعة أو مستحقة) من إجمالي الربح. الرقم اللي بيطلع مش صافي الربح النهائي، لأنه مش شامل الضرايب والإهلاك والتمويل ومسحوبات المالك.' }),
      el('div', { class:'p1-grid' }, [field('من تاريخ', from), field('لتاريخ', to)]),
      el('div', { class:'btn-row' }, [go, csv]), st, out
    ]));
    if(T.pnl) paint();
  }

  const tabs = [['add','مصروف جديد',viewAdd],['list','المصروفات',viewList]];
  function render(){
    const root = $('expenses-body'); if(!root) return; clear(root);
    const bar = el('div', { class:'p4-tabs', role:'tablist' });
    tabs.forEach(t => bar.appendChild(el('button', { id:'p4tab-' + t[0], class:T.tab === t[0] ? 'active' : '', text:t[1], role:'tab', on:{ click: () => { T.tab = t[0]; render(); } } })));
    root.appendChild(bar);
    if(S.status === 'read_only') root.appendChild(el('div', { class:'p1-banner ro', text:'المشروع في وضع القراءة فقط.' }));
    tabs.find(t => t[0] === T.tab)[2](root);
  }
  function renderReports(){
    const root = $('reports-body'); if(!root) return; clear(root);
    if(S.status === 'read_only') root.appendChild(el('div', { class:'p1-banner ro', text:'المشروع في وضع القراءة فقط.' }));
    viewReports(root);
  }
  async function onShow(p){
    if(p === 'expenses'){
      const login = $('expenses-login'), body = $('expenses-body'); login.style.display = 'none';
      try { const ok = await P.ensureReady(); if(!ok){ login.style.display = ''; body.style.display = 'none'; return; } await load(); body.style.display = ''; render(); }
      catch(e){ login.style.display = ''; login.textContent = 'حصلت مشكلة في التحميل: ' + friendlyError(e); }
    }
    if(p === 'reports'){
      const login = $('reports-login'), body = $('reports-body'); login.style.display = 'none';
      try { const ok = await P.ensureReady(); if(!ok){ login.style.display = ''; body.style.display = 'none'; return; } body.style.display = ''; renderReports(); }
      catch(e){ login.style.display = ''; login.textContent = 'حصلت مشكلة في التحميل: ' + friendlyError(e); }
    }
  }
  if(window.showPage && !window.showPage.__p4){
    const orig = window.showPage;
    const wrapped = function(p){ orig(p); onShow(p); };
    wrapped.__p4 = true;
    window.showPage = wrapped;
  }
  window.P4 = { onShow, _state:T };
})();
