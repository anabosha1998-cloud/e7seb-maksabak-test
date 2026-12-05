(function(){
  'use strict';
  const $ = id => document.getElementById(id);
  function el(tag, props, kids){
    const n = document.createElement(tag);
    if(props) for(const k in props){
      if(k === 'text') n.textContent = props[k];
      else if(k === 'class') n.className = props[k];
      else if(k === 'on') for(const ev in props.on) n.addEventListener(ev, props.on[ev]);
      else if(k === 'value') n.value = props[k];
      else n.setAttribute(k, props[k]);
    }
    (kids || []).forEach(c => { if(c) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return n;
  }
  function clear(n){ while(n.firstChild) n.removeChild(n.firstChild); }
  function num(v){ const x = Number(v); return isFinite(x) ? x : 0; }
  // display only: up to 8 decimals for unit prices, trailing zeros trimmed
  function fmtP(v){ return String(parseFloat(num(v).toFixed(8))); }
  function fmtM(v){ return num(v).toFixed(2); }
  function sb(){ return window.__e7sb || null; }

  const S = { user:null, biz:null, status:'active', units:[], ings:[], recs:[], items:[], prods:[], ready:false, busy:false };
  const unitById = id => S.units.find(u => u.id === id);
  const ingById = id => S.ings.find(i => i.id === id);

  function setStatus(node, kind, text){ node.className = 'p1-status ' + kind; node.textContent = text; }
  function friendlyError(e){
    const m = (e && e.message) || String(e || '');
    if(/CONFLICT/.test(m) || (e && e.code === '40001')) return 'اتغير من جهاز تاني، حدّث الصفحة وجرب تاني.';
    if(/read_only|قراءة فقط/.test(m)) return 'المشروع في وضع القراءة فقط دلوقتي.';
    if(/Failed to fetch|NetworkError|network/i.test(m)) return 'مفيش اتصال بالإنترنت.';
    return m;
  }
  function newKey(){ return (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : 'k' + Date.now() + Math.random().toString(36).slice(2); }

  // Runs one financial operation with a stable key. States: saving / saved / failed (with retry) / uncertain (checked with the database).
  async function runOp(statusNode, keyHolder, call, after){
    if(!navigator.onLine){ setStatus(statusNode, 'err', 'مفيش إنترنت، المسودة محفوظة على جهازك. اضغط حفظ تاني لما النت يرجع.'); return false; }
    if(S.busy) return false;
    S.busy = true;
    if(!keyHolder.key) keyHolder.key = newKey();
    setStatus(statusNode, 'wait', 'بيحفظ...');
    try {
      const { data, error } = await call(keyHolder.key);
      if(error) throw error;
      keyHolder.key = null;
      setStatus(statusNode, 'ok', 'تم الحفظ ✓');
      S.busy = false;
      if(after) await after(data);
      return true;
    } catch(e) {
      // lost reply? ask the database about this key before saying "failed"
      let confirmed = null;
      try {
        if(S.biz && keyHolder.key){
          setStatus(statusNode, 'wait', 'غير مؤكد، بنتأكد من قاعدة البيانات...');
          const r = await sb().rpc('get_operation_status', { p_business: S.biz, p_key: keyHolder.key });
          if(!r.error && r.data && r.data.done) confirmed = r.data;
        }
      } catch(_) {}
      S.busy = false;
      if(confirmed){
        keyHolder.key = null;
        setStatus(statusNode, 'ok', 'العملية كانت اتنفذت فعلاً (تم الحفظ ✓)');
        if(after) await after(confirmed.result);
        return true;
      }
      setStatus(statusNode, 'err', 'فشل الحفظ: ' + friendlyError(e) + ' (اضغط حفظ تاني للإعادة بنفس العملية)');
      if(/CONFLICT|40001/.test((e && e.message) || '') || (e && e.code === '40001')) keyHolder.key = null;
      return false;
    }
  }

  async function loadAll(){
    const c = sb();
    const [u, i, r, ri, p, b] = await Promise.all([
      c.from('units').select('id,code,name_ar,kind').order('code'),
      c.from('ingredients').select('id,name,base_unit_id,current_price,min_stock,row_version,archived_at').eq('business_id', S.biz).order('name'),
      c.from('recipes').select('id,name,yield_qty,row_version,archived_at').eq('business_id', S.biz).order('name'),
      c.from('recipe_items').select('id,recipe_id,ingredient_id,qty,unit_id,waste_pct').eq('business_id', S.biz),
      c.from('products').select('id,name,recipe_id,archived_at,packaging_cost,other_costs').eq('business_id', S.biz),
      c.from('businesses').select('id,status').eq('id', S.biz)
    ]);
    const err = [u,i,r,ri,p,b].find(x => x.error);
    if(err) throw err.error;
    S.units = u.data || []; S.ings = i.data || []; S.recs = r.data || []; S.items = ri.data || []; S.prods = p.data || [];
    S.status = (b.data && b.data[0] && b.data[0].status) || 'active';
  }

  function renderMode(box){
    clear(box);
    if(S.status === 'read_only') box.appendChild(el('div', { class:'p1-banner ro', text:'المشروع في وضع القراءة فقط: تقدر تشوف وتصدّر، بس مفيش تعديل.' }));
  }
  const ro = () => S.status === 'read_only';

  async function ensureReady(){
    const c = sb();
    $('ing-login').style.display = 'none'; $('rec-login').style.display = 'none';
    if(!c){ return false; }
    const { data } = await c.auth.getSession();
    S.user = data && data.session ? data.session.user : null;
    if(!S.user){
      $('ing-login').style.display = ''; $('rec-login').style.display = '';
      $('ing-body').style.display = 'none'; $('rec-body').style.display = 'none';
      return false;
    }
    const w = await c.rpc('ensure_workspace');
    if(w.error){ $('ing-login').style.display = ''; $('ing-login').textContent = 'معرفناش نجهز مشروعك: ' + friendlyError(w.error); return false; }
    S.biz = w.data;
    await loadAll();
    S.ready = true;
    $('ing-body').style.display = ''; $('rec-body').style.display = '';
    return true;
  }

  /* ================= ingredients ================= */
  const addKey = { key:null };
  function fillUnitSelect(sel, kindFilter, selected){
    clear(sel);
    S.units.filter(u => !kindFilter || u.kind === kindFilter).forEach(u => {
      const o = el('option', { value:u.id, text:u.name_ar }); if(u.id === selected) o.selected = true; sel.appendChild(o);
    });
  }
  function baseUnits(){ return S.units.filter(u => ['g','ml','pc'].includes(u.code)); }
  // purchase unit shown to the user: flour/sugar per kg, milk/oil per litre, eggs per piece. Stored value stays per base unit.
  const PU = { g:{ code:'kg', f:1000 }, ml:{ code:'l', f:1000 }, pc:{ code:'pc', f:1 } };
  function puOf(baseUnitId){
    const bu = unitById(baseUnitId); const m = bu && PU[bu.code];
    if(!m) return { bu:bu, u:bu, f:1, name:bu ? bu.name_ar : '' };
    const u = S.units.find(x => x.code === m.code) || bu;
    return { bu:bu, u:u, f:m.f, name:u.name_ar };
  }
  const toPurchase = (v, f) => parseFloat((num(v) * f).toFixed(6));
  const toBase = (v, f) => parseFloat((num(v) / f).toFixed(8));
  function syncAddLabels(){
    const p = puOf($('ing-new-unit').value);
    $('ing-new-price-l').textContent = 'السعر (ج لكل ' + p.name + ')';
    $('ing-new-min-l').textContent = 'الحد الأدنى (بال' + (p.bu ? p.bu.name_ar : '') + ')';
  }

  function renderIngredients(){
    renderMode($('ing-mode'));
    const sel = $('ing-new-unit'); const prevU = sel.value; clear(sel);
    baseUnits().forEach(u => { const p = PU[u.code]; sel.appendChild(el('option', { value:u.id, text:(u.code === 'g' ? 'وزن (كيلو)' : u.code === 'ml' ? 'سائل (لتر)' : 'عدد (قطعة)') })); });
    if(prevU) sel.value = prevU;
    syncAddLabels();
    $('ing-add-btn').disabled = ro();
    const list = $('ing-list'); clear(list);
    const showArch = $('ing-show-arch').checked;
    const rows = S.ings.filter(i => showArch || !i.archived_at);
    if(!rows.length){ list.appendChild(el('div', { class:'sub', text:'لسه مفيش مكونات. ضيف أول مكون من فوق.' })); return; }
    rows.forEach(i => list.appendChild(ingRow(i)));
  }

  function ingRow(i){
    const bu = unitById(i.base_unit_id); const pu = puOf(i.base_unit_id);
    const st = el('div', { class:'p1-status' });
    const box = el('div', { class:'p1-row' });
    box.appendChild(el('div', { class:'top' }, [
      el('span', { class:'nm', text:i.name + (i.archived_at ? ' (مؤرشف)' : '') }),
      el('span', { class:'sub', text:'السعر: ' + fmtP(toPurchase(i.current_price, pu.f)) + ' ج لكل ' + pu.name })
    ]));
    box.appendChild(el('div', { class:'sub', text:'الحد الأدنى: ' + fmtP(i.min_stock) + ' ' + (bu ? bu.name_ar : '') }));
    if(!i.archived_at){
      // price change
      const priceIn = el('input', { type:'number', min:'0', step:'any', placeholder:'السعر الجديد (ج لكل ' + pu.name + ')' });
      const reason = el('input', { type:'text', maxlength:'200', placeholder:'السبب (اختياري)' });
      const kh = { key:null };
      const btn = el('button', { class:'btn btn-primary', text:'تغيير السعر', on:{ click: async () => {
        const v = priceIn.value.trim();
        if(v === '' || num(v) < 0){ setStatus(st, 'err', 'اكتب سعر صحيح.'); return; }
        await runOp(st, kh, key => sb().rpc('set_ingredient_price', { p_ingredient:i.id, p_price:toBase(v, pu.f), p_unit:i.base_unit_id, p_key:key, p_reason: reason.value.trim() || null }), refreshAll);
      } } });
      btn.disabled = ro();
      box.appendChild(el('details', { class:'p1-d' }, [el('summary', { text:'تغيير السعر' }), el('div', { class:'p1-grid' }, [priceIn, reason]), btn]));
      // name / min stock
      const nameIn = el('input', { type:'text', maxlength:'120', value:i.name });
      const minIn = el('input', { type:'number', min:'0', step:'any', value:String(num(i.min_stock)) });
      const kh2 = { key:null };
      const btn2 = el('button', { class:'btn btn-ghost', text:'حفظ الاسم والحد الأدنى', on:{ click: async () => {
        if(!nameIn.value.trim()){ setStatus(st, 'err', 'الاسم مطلوب.'); return; }
        await runOp(st, kh2, () => sb().rpc('update_ingredient_basic', { p_ingredient:i.id, p_name:nameIn.value.trim(), p_min_stock:num(minIn.value), p_expected_version:i.row_version }), refreshAll);
      } } });
      btn2.disabled = ro();
      box.appendChild(el('details', { class:'p1-d' }, [el('summary', { text:'تعديل الاسم والحد الأدنى' }), el('div', { class:'p1-grid' }, [nameIn, minIn]), btn2]));
    }
    // history
    const hist = el('div'); let loaded = false;
    const d = el('details', { class:'p1-d' }, [el('summary', { text:'تاريخ السعر' }), hist]);
    d.addEventListener('toggle', async () => {
      if(!d.open || loaded) return; loaded = true;
      const r = await sb().from('ingredient_price_history').select('old_price,new_price,created_at,reason').eq('ingredient_id', i.id).order('created_at', { ascending:false }).limit(20);
      clear(hist);
      if(r.error){ hist.appendChild(el('div', { class:'sub', text:'معرفناش نجيب التاريخ.' })); return; }
      if(!r.data.length){ hist.appendChild(el('div', { class:'sub', text:'مفيش تغييرات لسه.' })); return; }
      const t = el('table', { class:'p1-hist' }, [el('tr', null, [el('th', { text:'التاريخ' }), el('th', { text:'من (ج/' + pu.name + ')' }), el('th', { text:'إلى (ج/' + pu.name + ')' }), el('th', { text:'السبب' })])]);
      r.data.forEach(h => t.appendChild(el('tr', null, [el('td', { text:new Date(h.created_at).toLocaleString('ar-EG') }), el('td', { text:h.old_price == null ? '-' : fmtP(toPurchase(h.old_price, pu.f)) }), el('td', { text:fmtP(toPurchase(h.new_price, pu.f)) }), el('td', { text:h.reason || '' })])));
      hist.appendChild(t);
    });
    box.appendChild(d);
    // archive
    const acts = el('div', { class:'p1-actions' });
    const ab = el('button', { class:'btn btn-ghost', text: i.archived_at ? 'إلغاء الأرشفة' : 'أرشفة', on:{ click: async () => {
      await runOp(st, { key:null }, () => sb().rpc('archive_ingredient', { p_ingredient:i.id, p_archive: !i.archived_at }), refreshAll);
    } } });
    ab.disabled = ro();
    acts.appendChild(ab);
    const used = S.items.some(x => x.ingredient_id === i.id);
    if(!i.archived_at && !used){
      const db = el('button', { class:'btn btn-ghost', text:'حذف (لو اتعمل بالغلط)', on:{ click: async () => {
        if(!confirm('تحذف المكون ده نهائياً؟ ده بيشتغل بس لو عمره ما اتستخدم ومالوش تاريخ.')) return;
        await runOp(st, { key:null }, () => sb().rpc('delete_unused', { p_table:'ingredients', p_id:i.id }), refreshAll);
      } } });
      db.disabled = ro(); acts.appendChild(db);
    }
    box.appendChild(acts); box.appendChild(st);
    return box;
  }

  async function addIngredient(){
    const st = $('ing-add-status');
    const name = $('ing-new-name').value.trim();
    if(!name){ setStatus(st, 'err', 'اكتب اسم المكون.'); return; }
    const pu0 = puOf($('ing-new-unit').value);
    const price = toBase($('ing-new-price').value, pu0.f), min = num($('ing-new-min').value);
    if(price < 0 || min < 0){ setStatus(st, 'err', 'الأرقام لازم تبقى صفر أو أكتر.'); return; }
    const ok = await runOp(st, addKey, key => sb().rpc('create_ingredient', { p_business:S.biz, p_name:name, p_base_unit:$('ing-new-unit').value, p_price:price, p_min_stock:min, p_key:key }), refreshAll);
    if(ok){ $('ing-new-name').value = ''; $('ing-new-price').value = ''; $('ing-new-min').value = ''; }
  }

  /* ================= recipes ================= */
  const createKey = { key:null };
  let draftItems = [];
  function renderDraft(){
    const box = $('rec-new-items'); clear(box);
    if(!S.ings.filter(i => !i.archived_at).length){
      box.appendChild(el('p', { class:'hint', id:'rec-no-ings', text:'لسه مفيش مكونات. ضيف مكون الأول من صفحة «المكونات» وبعدين ابني الوصفة من مكوناته.' }));
      box.appendChild(el('div', { class:'btn-row' }, [el('button', { class:'btn btn-primary', id:'rec-go-ing', text:'روح ضيف مكون من «المكونات»', on:{ click: () => { if(window.showPage) window.showPage('ing'); } } })]));
      return;
    }
    draftItems.forEach((d, idx) => {
      const ingSel = el('select'); ingSel.appendChild(el('option', { value:'', text:'اختار مكون' }));
      S.ings.filter(i => !i.archived_at).forEach(i => { const o = el('option', { value:i.id, text:i.name }); if(i.id === d.ing) o.selected = true; ingSel.appendChild(o); });
      const unitSel = el('select');
      const fillU = () => { clear(unitSel); const ing = ingById(ingSel.value); const bu = ing && unitById(ing.base_unit_id); S.units.filter(u => !bu || u.kind === bu.kind).forEach(u => { const o = el('option', { value:u.id, text:u.name_ar }); if(u.id === d.unit || (!d.unit && bu && u.id === bu.id)) o.selected = true; unitSel.appendChild(o); }); d.unit = unitSel.value; };
      ingSel.addEventListener('change', () => { d.ing = ingSel.value; d.unit = null; fillU(); });
      unitSel.addEventListener('change', () => { d.unit = unitSel.value; });
      fillU();
      const q = el('input', { type:'number', min:'0', step:'any', placeholder:'الكمية', value:d.qty }); q.addEventListener('input', () => { d.qty = q.value; });
      const w = el('input', { type:'number', min:'0', max:'100', step:'any', placeholder:'هالك %', value:d.waste }); w.addEventListener('input', () => { d.waste = w.value; });
      const rm = el('button', { class:'btn btn-ghost', text:'شيل', on:{ click: () => { draftItems.splice(idx, 1); renderDraft(); } } });
      box.appendChild(el('div', { class:'p1-it' }, [ingSel, el('div', { class:'p1-grid' }, [q, unitSel, w]), rm]));
    });
  }

  async function createRecipe(){
    const st = $('rec-create-status');
    const name = $('rec-new-name').value.trim(), y = num($('rec-new-yield').value);
    if(!name){ setStatus(st, 'err', 'اكتب اسم الوصفة.'); return; }
    if(!(y > 0)){ setStatus(st, 'err', 'كمية الإنتاج لازم تبقى أكبر من صفر.'); return; }
    const items = [];
    for(const d of draftItems){
      if(!d.ing){ setStatus(st, 'err', 'اختار المكون في كل سطر.'); return; }
      if(!(num(d.qty) > 0)){ setStatus(st, 'err', 'الكمية لازم تبقى أكبر من صفر.'); return; }
      const wst = num(d.waste);
      if(wst < 0 || wst > 100){ setStatus(st, 'err', 'الهالك من 0 لـ 100.'); return; }
      items.push({ ingredient_id:d.ing, qty:num(d.qty), unit_id:d.unit, waste_pct:wst });
    }
    if(!items.length){ setStatus(st, 'err', 'ضيف مكون واحد على الأقل.'); return; }
    const ok = await runOp(st, createKey, key => sb().rpc('create_recipe', { p_business:S.biz, p_name:name, p_yield:y, p_items:items, p_key:key }), refreshAll);
    if(ok){ draftItems = []; $('rec-new-name').value = ''; $('rec-new-yield').value = ''; renderDraft(); }
  }

  function renderRecipes(){
    renderMode($('rec-mode'));
    $('rec-create-btn').disabled = ro(); $('rec-new-additem').disabled = ro();
    renderDraft();
    const list = $('rec-list'); clear(list);
    const showArch = $('rec-show-arch').checked;
    const rows = S.recs.filter(r => showArch || !r.archived_at);
    if(!rows.length){ list.appendChild(el('div', { class:'sub', text:'لسه مفيش وصفات.' })); return; }
    rows.forEach(r => list.appendChild(recRow(r)));
  }

  function recRow(r){
    const st = el('div', { class:'p1-status' });
    const box = el('div', { class:'p1-row' });
    const costNode = el('span', { class:'sub', text:'بنحسب التكلفة...' });
    box.appendChild(el('div', { class:'top' }, [el('span', { class:'nm', text:r.name + (r.archived_at ? ' (مؤرشفة)' : '') }), costNode]));
    box.appendChild(el('div', { class:'sub', text:'كمية الإنتاج: ' + fmtP(r.yield_qty) }));
    // latest snapshot
    sb().from('recipe_cost_history').select('unit_cost,total_cost,product_name,created_at').eq('recipe_id', r.id).order('created_at', { ascending:false }).limit(1).then(x => {
      if(x.error || !x.data || !x.data[0]){ costNode.textContent = 'التكلفة: -'; return; }
      costNode.textContent = 'تكلفة المكونات للدفعة: ' + fmtM(x.data[0].total_cost) + ' ج · للقطعة قبل التغليف: ' + fmtM(num(x.data[0].total_cost) / num(r.yield_qty)) + ' ج';
    });
    // items
    const its = S.items.filter(x => x.recipe_id === r.id);
    its.forEach(x => {
      const ing = ingById(x.ingredient_id), u = unitById(x.unit_id);
      const qIn = el('input', { type:'number', min:'0', step:'any', value:String(num(x.qty)) });
      const wIn = el('input', { type:'number', min:'0', max:'100', step:'any', value:String(num(x.waste_pct)) });
      const kh = { key:null }; const khr = { key:null };
      const save = el('button', { class:'btn btn-ghost', text:'حفظ', on:{ click: async () => {
        if(!(num(qIn.value) > 0)){ setStatus(st, 'err', 'الكمية لازم تبقى أكبر من صفر.'); return; }
        if(num(wIn.value) < 0 || num(wIn.value) > 100){ setStatus(st, 'err', 'الهالك من 0 لـ 100.'); return; }
        await runOp(st, kh, key => sb().rpc('set_recipe_item', { p_recipe:r.id, p_ingredient:x.ingredient_id, p_qty:num(qIn.value), p_unit:x.unit_id, p_waste:num(wIn.value), p_key:key }), refreshAll);
      } } });
      const rm = el('button', { class:'btn btn-ghost', text:'شيل', on:{ click: async () => {
        if(!confirm('تشيل المكون ده من الوصفة؟')) return;
        await runOp(st, khr, key => sb().rpc('remove_recipe_item', { p_recipe:r.id, p_ingredient:x.ingredient_id, p_key:key }), refreshAll);
      } } });
      save.disabled = ro() || !!r.archived_at; rm.disabled = save.disabled; qIn.disabled = save.disabled; wIn.disabled = save.disabled;
      box.appendChild(el('div', { class:'p1-it' }, [el('div', { class:'nm', text:(ing ? ing.name : '?') + ' (' + (u ? u.name_ar : '') + ')' }), el('div', { class:'p1-grid' }, [qIn, wIn]), el('div', { class:'p1-actions' }, [save, rm])]));
    });
    if(!r.archived_at){
      // add item
      const ingSel = el('select'); ingSel.appendChild(el('option', { value:'', text:'ضيف مكون' }));
      S.ings.filter(i => !i.archived_at && !its.some(x => x.ingredient_id === i.id)).forEach(i => ingSel.appendChild(el('option', { value:i.id, text:i.name })));
      const q = el('input', { type:'number', min:'0', step:'any', placeholder:'الكمية' }); const w = el('input', { type:'number', min:'0', max:'100', step:'any', placeholder:'هالك %' });
      const kh = { key:null };
      const add = el('button', { class:'btn btn-ghost', text:'إضافة', on:{ click: async () => {
        const ing = ingById(ingSel.value); if(!ing){ setStatus(st, 'err', 'اختار مكون.'); return; }
        if(!(num(q.value) > 0)){ setStatus(st, 'err', 'الكمية لازم تبقى أكبر من صفر.'); return; }
        if(num(w.value) < 0 || num(w.value) > 100){ setStatus(st, 'err', 'الهالك من 0 لـ 100.'); return; }
        await runOp(st, kh, key => sb().rpc('set_recipe_item', { p_recipe:r.id, p_ingredient:ing.id, p_qty:num(q.value), p_unit:ing.base_unit_id, p_waste:num(w.value), p_key:key }), refreshAll);
      } } });
      add.disabled = ro();
      box.appendChild(el('details', { class:'p1-d' }, [el('summary', { text:'إضافة مكون (بالوحدة الأساسية)' }), el('div', { class:'p1-grid' }, [ingSel, q, w]), add]));
      // yield
      const yIn = el('input', { type:'number', min:'0', step:'any', value:String(num(r.yield_qty)) }); const khy = { key:null };
      const yb = el('button', { class:'btn btn-ghost', text:'حفظ كمية الإنتاج', on:{ click: async () => {
        if(!(num(yIn.value) > 0)){ setStatus(st, 'err', 'كمية الإنتاج لازم تبقى أكبر من صفر.'); return; }
        await runOp(st, khy, key => sb().rpc('set_recipe_yield', { p_recipe:r.id, p_yield:num(yIn.value), p_key:key }), refreshAll);
      } } });
      yb.disabled = ro();
      box.appendChild(el('details', { class:'p1-d' }, [el('summary', { text:'كمية الإنتاج' }), yIn, yb]));
      // link product
      const pSel = el('select'); pSel.appendChild(el('option', { value:'', text:'اختار منتج' }));
      S.prods.filter(p => !p.archived_at).forEach(p => pSel.appendChild(el('option', { value:p.id, text:p.name + (p.recipe_id === r.id ? ' (مربوط)' : '') })));
      const khl = { key:null };
      const lb = el('button', { class:'btn btn-ghost', text:'ربط المنتج بالوصفة دي', on:{ click: async () => {
        if(!pSel.value){ setStatus(st, 'err', 'اختار منتج.'); return; }
        await runOp(st, khl, key => sb().rpc('link_product_recipe', { p_product:pSel.value, p_recipe:r.id, p_key:key }), refreshAll);
      } } });
      lb.disabled = ro();
      box.appendChild(el('details', { class:'p1-d' }, [el('summary', { text:'ربط منتج' }), pSel, lb]));
    }
    // cost history
    const hist = el('div'); let loaded = false;
    const d = el('details', { class:'p1-d' }, [el('summary', { text:'تاريخ التكلفة' }), hist]);
    d.addEventListener('toggle', async () => {
      if(!d.open || loaded) return; loaded = true;
      const h = await sb().from('recipe_cost_history').select('unit_cost,total_cost,product_name,created_at,change_id').eq('recipe_id', r.id).order('created_at', { ascending:false }).limit(20);
      clear(hist);
      if(h.error || !h.data.length){ hist.appendChild(el('div', { class:'sub', text:'مفيش لقطات.' })); return; }
      const ids = h.data.map(x => x.change_id).filter(Boolean);
      let logs = {};
      if(ids.length){ const l = await sb().from('cost_change_log').select('id,change_type,old_value,new_value,row_id').in('id', ids); (l.data || []).forEach(x => { logs[x.id] = x; }); }
      const fmtChange = lg => {
        if(lg.change_type === 'ingredient_price'){
          const ing = ingById(lg.row_id); const pu = ing ? puOf(ing.base_unit_id) : null;
          if(pu){ const cv = v => v == null || v === '' ? '-' : fmtP(toPurchase(v, pu.f)); return cv(lg.old_value) + ' ← ' + cv(lg.new_value) + ' ج/' + pu.name; }
        }
        return (lg.old_value || '-') + ' ← ' + (lg.new_value || '-');
      };
      const labels = { ingredient_price:'سعر مكون', recipe_item_qty:'كمية مكون', recipe_item_waste:'هالك', recipe_yield:'كمية الإنتاج', recipe_item_set:'بند وصفة', product_packaging:'تغليف', product_other_costs:'تكاليف أخرى', product_recipe_link:'ربط منتج' };
      const t = el('table', { class:'p1-hist' }, [el('tr', null, [el('th', { text:'التاريخ' }), el('th', { text:'السبب' }), el('th', { text:'قبل ← بعد' }), el('th', { text:'تكلفة القطعة' })])]);
      h.data.forEach(x => { const lg = logs[x.change_id]; t.appendChild(el('tr', null, [el('td', { text:new Date(x.created_at).toLocaleString('ar-EG') }), el('td', { text: lg ? (labels[lg.change_type] || lg.change_type) : 'أول حساب' }), el('td', { text: lg ? fmtChange(lg) : '' }), el('td', { text:fmtM(x.unit_cost) + ' ج' + (x.product_name ? ' (' + x.product_name + ')' : '') })])); });
      hist.appendChild(t);
    });
    box.appendChild(d);
    const ab = el('button', { class:'btn btn-ghost', text: r.archived_at ? 'إلغاء الأرشفة' : 'أرشفة', on:{ click: async () => {
      await runOp(st, { key:null }, () => sb().rpc('archive_recipe', { p_recipe:r.id, p_archive: !r.archived_at }), refreshAll);
    } } });
    ab.disabled = ro();
    box.appendChild(el('div', { class:'p1-actions' }, [ab]));
    box.appendChild(st);
    return box;
  }

  /* ================= export backup ================= */
  async function exportBackup(){
    const msg = $('export-msg'), btn = $('export-btn');
    const say = (k, t) => { msg.className = 'hint p1-status ' + k; msg.textContent = t; };
    const c = sb();
    if(!c){ say('err', 'مفيش اتصال بالإنترنت دلوقتي.'); return; }
    if(!navigator.onLine){ say('err', 'مفيش إنترنت. جرب تاني لما النت يرجع.'); return; }
    btn.disabled = true; say('wait', 'بنجهز النسخة الاحتياطية...');
    try {
      if(!S.biz){ const w = await c.rpc('ensure_workspace'); if(w.error) throw w.error; S.biz = w.data; }
      const r = await c.rpc('export_project', { p_business:S.biz });
      if(r.error) throw r.error;
      const file = r.data;
      if(!file || !file.data || !file.manifest) throw new Error('الملف رجع ناقص');
      const rows = Object.keys(file.manifest).reduce((a, k) => a + (file.manifest[k].rows || 0), 0);
      const blob = new Blob([JSON.stringify(file, null, 2)], { type:'application/json' });
      const url = URL.createObjectURL(blob);
      const d = new Date(); const pad = n => String(n).padStart(2, '0');
      const name = 'e7seb-maksabak-backup-' + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + '-' + pad(d.getHours()) + pad(d.getMinutes()) + '.json';
      const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      say('ok', 'تم تنزيل النسخة الاحتياطية ✓ (' + name + ' · ' + rows + ' صف). احتفظ بالملف في مكان آمن.');
    } catch(e) {
      say('err', 'معرفناش نصدّر النسخة: ' + friendlyError(e) + ' (جرب تاني)');
    } finally { btn.disabled = false; }
  }

  /* ================= wiring ================= */
  async function refreshAll(){
    try { await loadAll(); } catch(e) { /* keep the old view; the status line already says what happened */ }
    renderIngredients(); renderRecipes();
  }
  async function onShow(p){
    if(p !== 'ing' && p !== 'rec') return;
    try {
      const ok = await ensureReady();
      if(ok){ renderIngredients(); renderRecipes(); }
    } catch(e) {
      const b = $('ing-login'); b.style.display = ''; b.textContent = 'حصلت مشكلة في التحميل: ' + friendlyError(e);
    }
  }
  $('ing-add-btn').addEventListener('click', addIngredient);
  $('ing-new-unit').addEventListener('change', syncAddLabels);
  $('ing-show-arch').addEventListener('change', renderIngredients);
  $('rec-show-arch').addEventListener('change', renderRecipes);
  $('export-btn').addEventListener('click', exportBackup);
  $('rec-new-additem').addEventListener('click', () => { draftItems.push({ ing:'', qty:'', unit:null, waste:'0' }); renderDraft(); });
  $('rec-create-btn').addEventListener('click', createRecipe);
  window.addEventListener('offline', () => { document.querySelectorAll('.p1-status').forEach(n => { if(n.className.indexOf('wait') >= 0) setStatus(n, 'err', 'النت اتقطع.'); }); });
  window.P1 = { onShow, _state:S, el, clear, num, fmtM, fmtP, setStatus, runOp, friendlyError, loadAll, ensureReady, refreshAll, puOf };
  const h = location.hash.replace('#', '');
  if(h === 'ing' || h === 'rec') setTimeout(() => onShow(h), 600);
})();
