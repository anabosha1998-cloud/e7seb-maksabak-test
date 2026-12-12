(function(){
  const LS_KEY = 'e7seb_products_v1';
  let products = loadProducts();
  let editingId = null;
  let marginTouched = false; // which field the user typed in last
  let authCard = 'auth-logged-out';

  /* ---------- units ---------- */
  // f = how many base units (gram / ml / piece) one of this unit holds
  const UNITS = [
    {k:'g',  label:'جرام',  fam:'m', f:1},
    {k:'kg', label:'كيلو',  fam:'m', f:1000},
    {k:'ml', label:'مل',    fam:'v', f:1},
    {k:'l',  label:'لتر',   fam:'v', f:1000},
    {k:'pc', label:'قطعة',  fam:'c', f:1}
  ];
  // the price is typed as what one purchase unit costs: kilo for dry, liter for liquids, piece for count
  const BIG = {m:'kg', v:'l', c:'pc'};
  // أقل من ٥ قروش في السطر = رقم صغير جداً يستاهل تنبيه (تنبيه بس، مش منع)
  const NEAR_ZERO = 0.05;
  const unitOf = k => UNITS.find(u=>u.k===k) || UNITS[0];
  const bigOf = qu => BIG[unitOf(qu).fam];

  /* ---------- numbers: Arabic-Indic digits, and a comma read as a decimal separator only when it is clear ---------- */
  const NUM_AMBIG = 'فواصل الآلاف مش مدعومة. اكتب الرقم كامل بفاصلة عشرية واحدة.';
  function cleanDigits(str){
    return String(str==null?'':str)
      .replace(/[\u0660-\u0669]/g, d=>String(d.charCodeAt(0)-0x0660))
      .replace(/[\u06F0-\u06F9]/g, d=>String(d.charCodeAt(0)-0x06F0))
      .replace(/\u066B/g,'.')      // ٫ الفاصل العشري العربي
      .replace(/\u066C/g,',')      // ٬ فاصل الألاف: بيفضل فاصلة، مش بيتشال
      .replace(/\u060C/g,',')      // ، الفاصلة العربية: تتحول لفاصلة عادية وتتفحص، مش تتشال
      .replace(/[\s\u00A0]/g,'');
  }
  // 12,5 -> 12.5 | ١٢٫٥ -> 12.5 | 12.5 -> 12.5
  // 1,000 و 1,234.5 و 1.234.567 و 12.3.4 -> ملتبس (فواصل آلاف أو فاصلتين، مفيش تخمين)
  function parseNum(raw){
    let s = cleanDigits(raw).replace(/[^0-9.,-]/g,'');
    const neg = s.charAt(0)==='-';
    s = s.replace(/-/g,'');
    const dots = (s.match(/\./g)||[]).length;
    const commas = (s.match(/,/g)||[]).length;
    if(!dots && !commas) return {ok:true, text:(neg?'-':'')+s};
    if(dots && commas) return {ok:false};          // فاصلتين مختلفين في نفس الرقم
    if(dots>1 || commas>1) return {ok:false};      // 12.3.4 / 1.234.567: الفواصل بتتفحص قبل أي تطبيع، فمفيش فاصلة بتتشال وتسيب رقم تاني
    const parts = s.split(dots ? '.' : ',');
    const before = parts[0] || '0';
    const after  = parts[1] || '';
    // فاصلة واحدة بعدها ٣ أرقام بالظبط وقبلها ١-٣ أرقام = فاصل ألاف، مش فاصل عشري
    if(commas && /^\d{1,3}$/.test(parts[0]) && /^\d{3}$/.test(after)) return {ok:false};
    return {ok:true, text:(neg?'-':'')+before+'.'+after};
  }
  function numMsgSlot(el){
    const host = el.parentElement;
    if(!host) return null;
    for(const c of host.children){ if(c.classList && c.classList.contains('num-msg')) return c; }
    return null;
  }
  function showNumMsg(el, text){
    let m = numMsgSlot(el);
    if(!text){ if(m) m.remove(); return; }
    if(!m){ m = document.createElement('span'); m.className = 'num-msg'; el.insertAdjacentElement('afterend', m); }
    m.textContent = text;
  }
  window.numNormalize = function(el){
    if(!el) return;
    const before = el.value;
    let v = cleanDigits(before);
    const neg = v.charAt(0)==='-';
    v = v.replace(/[^0-9.,]/g,'');
    // الفواصل بتفضل زي ما اتكتبت: parseNum هو اللي يقول صح ولا ملتبس،
    // عشان 12.3.4 مايتحولش لـ12.34 من غير ما حد ياخد باله
    if(neg && v) v = '-'+v;
    if(v!==before){
      let caret = null;
      try{ caret = el.selectionStart; }catch(e){ caret = null; }
      el.value = v;
      if(caret!=null){
        const pos = Math.max(0, caret + (v.length - before.length));
        try{ el.setSelectionRange(pos,pos); }catch(e){}
      }
    }
    const p = parseNum(el.value);
    el.classList.toggle('num-bad', !p.ok);
    if(p.ok) delete el.dataset.numBad; else el.dataset.numBad = '1';
    showNumMsg(el, p.ok ? '' : NUM_AMBIG);
  };
  function numVal(v){ const p = parseNum(v); const n = p.ok ? parseFloat(p.text) : 0; return isFinite(n) ? n : 0; }
  function round2(n){ const v = Number(n); return isFinite(v) ? Math.round(v*100)/100 : 0; }
  function unitOptions(sel){
    return UNITS.map(u=>'<option value="'+u.k+'"'+(u.k===sel?' selected':'')+'>'+u.label+'</option>').join('');
  }
  window.unitChanged = function(sel){
    const tr = sel.closest('tr');
    if(tr && !tr.dataset.puLocked){
      const pu = bigOf(sel.value);
      tr.dataset.pu = pu;
      const h = tr.querySelector('.pu-hint'); if(h) h.textContent = 'لكل ' + unitOf(pu).label;
    }
    recalc();
  };

  /* ---------- injected styles + hint (kept in JS so the page HTML stays untouched) ---------- */
  (function(){
    const st = document.createElement('style');
    st.textContent = 'table.items .unit-cell{white-space:nowrap}'
      + ' input.num-bad{border-color:#c0392b !important;background:#fdf1f1}'
      + ' .num-msg{display:block;white-space:normal;word-break:break-word;font-size:10.5px;line-height:1.45;color:#c0392b;margin-top:3px;text-align:right;font-weight:600}'
      + ' table.items .rowtotal.unit-warn{color:#c0392b;font-size:13px}'
      + 'table.items .unit-cell input{display:block;box-sizing:border-box;width:100%;min-width:0}'
      + 'table.items .unit-cell select{display:block;box-sizing:border-box;width:100%;margin-top:3px;font-size:11.5px;padding:2px 2px;border:1px solid #d5dde3;border-radius:6px;background:#fff;color:#33414b}'
      + 'table.items .pu-hint{display:block;font-size:11px;color:#6b7c86;margin-top:3px;white-space:nowrap}'
      + '@media (max-width:560px){'
      + ' #ing-table thead{display:none}'
      + ' #ing-table tbody tr{display:grid;grid-template-columns:1fr 1fr auto;gap:8px;align-items:end;border:1px solid #e3eaee;border-radius:12px;padding:10px;margin-bottom:10px}'
      + ' #ing-table tbody td{padding:0;display:block;border:0}'
      + ' #ing-table tbody td:first-child{grid-column:1 / 3;grid-row:1}'
      + ' #ing-table tbody td:nth-child(2){grid-column:1;grid-row:2}'
      + ' #ing-table tbody td:nth-child(3){grid-column:2;grid-row:2}'
      + ' #ing-table tbody td.rowtotal{grid-column:1 / 3;grid-row:3;text-align:right;font-size:15px}'
      + ' #ing-table tbody td:last-child{grid-column:3;grid-row:1;text-align:left}'
      + ' #ing-table tbody td:nth-child(2)::before{content:"السعر";display:block;font-size:11px;color:#6b7c86;margin-bottom:2px}'
      + ' #ing-table tbody td:nth-child(3)::before{content:"الكمية";display:block;font-size:11px;color:#6b7c86;margin-bottom:2px}'
      + ' #ing-table tbody input{width:100%;box-sizing:border-box}'
      + '}';
    document.head.appendChild(st);
    const tbl = document.getElementById('ing-table');
    const hint = tbl && tbl.parentElement ? tbl.parentElement.querySelector('.hint') : null;
    if(hint) hint.textContent = 'لكل مكون: اكتب السعر اللي بتشتريه بيه (الدقيق 12 جنيه الكيلو، البيض 3.5 جنيه للقطعة)، والكمية اللي بتستخدمها واختار وحدتها. مثال: سعر الكيلو 12 والكمية 50 جرام = 0.60 جنيه.';
  })();

  (function(){
    const st = document.createElement('style');
    st.textContent = '#ex-banner{display:flex;gap:10px;align-items:flex-start;background:#eaf6f0;border:1px solid #b9e0cd;border-radius:14px;padding:12px 14px;margin-bottom:14px}'
      + '#ex-banner .ex-tag{flex:0 0 auto;background:#0f6b4f;color:#fff;font-size:12px;font-weight:700;border-radius:999px;padding:3px 10px;margin-top:2px}'
      + '#ex-banner .ex-body{font-size:13.5px;color:#25483a;line-height:1.75}'
      + '@media (max-width:560px){#ex-banner{flex-direction:column;gap:6px}#ex-banner .ex-tag{align-self:flex-start}}'
      + '#dash-summary{margin-bottom:14px}'
      + '.sum-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}'
      + '.sum-box{border:1px solid #e3eaee;border-radius:14px;padding:12px 14px;background:#fff}'
      + '.sum-box .lbl{font-size:12px;color:#6b7c86;margin-bottom:6px}'
      + '.sum-box .val{font-size:15px;font-weight:700;color:#1f2d24;line-height:1.45}'
      + '.sum-box .sub{font-size:13px;color:#41525c;margin-top:5px;line-height:1.6}'
      + '.sum-box.good{border-color:#b9e0cd;background:#f2faf6}.sum-box.good .val{color:#0f6b4f}'
      + '.sum-box.warn{border-color:#f3dca5;background:#fdf8ec}.sum-box.warn .val{color:#8a5a00}'
      + '.sum-box.bad{border-color:#f3c0c0;background:#fdf1f1}.sum-box.bad .val{color:#c0392b}'
      + '@media (max-width:560px){.sum-grid{grid-template-columns:1fr}}';
    document.head.appendChild(st);
  })();

  /* ---------- page nav ---------- */
  window.showPage = function(p){
    document.querySelectorAll('.page').forEach(s=>s.classList.remove('active'));
    document.getElementById('page-'+p).classList.add('active');
    document.querySelectorAll('.nav-links button').forEach(b=>b.classList.remove('active'));
    document.getElementById('nav-'+p).classList.add('active');
    if(p==='dash') renderDash();
    if(p==='subscribe') renderSubscribe();
    if(window.P1 && window.P1.onShow) window.P1.onShow(p);
    if(window.P2 && window.P2.onShow) window.P2.onShow(p);
    window.scrollTo({top:0});
  };

  /* ---------- rows ---------- */
  function rowHtml(kind){
    if(kind==='ing'){
      return `<tr>
        <td><input type="text" placeholder="اسم المكون" class="r-name"></td>
        <td class="num unit-cell"><input type="text" inputmode="decimal" autocomplete="off" placeholder="0" class="r-price num-in" oninput="numNormalize(this);recalc()"><span class="pu-hint">لكل كيلو</span></td>
        <td class="num unit-cell"><input type="text" inputmode="decimal" autocomplete="off" placeholder="0" class="r-qty num-in" oninput="numNormalize(this);recalc()"><select class="r-qu" onchange="unitChanged(this)">${unitOptions('g')}</select></td>
        <td class="rowtotal">0 ج</td>
        <td><button class="del-btn" title="امسح السطر" onclick="delRow(this)">✕</button></td>
      </tr>`;
    }
    return `<tr>
      <td><input type="text" placeholder="اسم البند" class="r-name"></td>
      <td class="num"><input type="text" inputmode="decimal" autocomplete="off" placeholder="0" class="r-price num-in" oninput="numNormalize(this);recalc()"></td>
      <td class="rowtotal"></td>
      <td><button class="del-btn" title="امسح السطر" onclick="delRow(this)">✕</button></td>
    </tr>`;
  }
  window.addRow = function(kind, data){
    const tbody = document.querySelector('#'+kind+'-table tbody');
    tbody.insertAdjacentHTML('beforeend', rowHtml(kind));
    if(data){
      const tr = tbody.lastElementChild;
      tr.querySelector('.r-name').value = data.name||'';
      tr.querySelector('.r-price').value = data.price||'';
      const q = tr.querySelector('.r-qty'); if(q) q.value = data.qty||'';
      // old saved rows were typed as price x quantity in one unit (price per gram, quantity in grams)
      const legacy = data.pu===undefined && data.qu===undefined;
      const quEl = tr.querySelector('.r-qu'); if(quEl) quEl.value = legacy ? 'g' : (data.qu || 'g');
      tr.dataset.pu = legacy ? 'g' : (data.pu || bigOf(quEl ? quEl.value : 'g'));
      if(legacy) tr.dataset.puLocked = '1';
      const h = tr.querySelector('.pu-hint'); if(h) h.textContent = 'لكل ' + unitOf(tr.dataset.pu).label;
    }
    recalc();
  };
  window.delRow = function(btn){
    btn.closest('tr').remove();
    recalc();
  };

  function readRows(kind){
    const rows=[];
    document.querySelectorAll('#'+kind+'-table tbody tr').forEach(tr=>{
      const name = tr.querySelector('.r-name').value.trim();
      const price = Math.max(0, numVal(tr.querySelector('.r-price').value));
      const qEl = tr.querySelector('.r-qty');
      const qty = qEl ? Math.max(0, numVal(qEl.value)) : 1;
      const quEl = tr.querySelector('.r-qu');
      const qu = quEl ? quEl.value : 'g';
      const pu = tr.dataset.pu || bigOf(qu);
      // price is per purchase unit (kilo / liter / piece), quantity is in the unit picked next to it.
      // money stays at piastre precision, so the lines on screen always add up to the total on screen
      const total = round2(qEl ? price * qty * unitOf(qu).f / unitOf(pu).f : price);
      const tEl = tr.querySelector('.rowtotal');
      const badCell = tr.querySelector('.num-bad');
      if(qEl){
        tEl.classList.remove('unit-bad','unit-warn');
        if(badCell){
          tEl.classList.add('unit-bad');
          tEl.textContent = '—';
        } else if(price>0 && qty>0 && total < NEAR_ZERO){
          // مبلغ صغير جداً: تنبيه واقتراح تبديل الوحدة بضغطة، من غير منع ولا تغيير لمعادلة التحويل
          tEl.classList.add('unit-warn');
          tEl.innerHTML = fmt(total)+' ج<br><span style="font-size:10.5px">المبلغ صغير جداً. متأكد من الوحدة؟ <a href="#" onclick="usePiece(this);return false" style="color:#c0392b;font-weight:700;text-decoration:underline">خليها قطعة</a></span>';
        } else {
          tEl.textContent = fmt(total)+' ج';
        }
      }
      if(name || price>0) rows.push({name:name||(kind==='ing'?'مكون':'بند'), price, qty, pu, qu, total});
    });
    return rows;
  }

  /* ---------- calc ---------- */
  let calcState = {cost:0, price:0, profit:0, margin:0};
  window.recalc = function(){
    document.querySelectorAll('input.num-in, input[type=number]').forEach(el=>{
      const v = numVal(el.value);
      if(!isNaN(v) && v<0) el.value = '0';
    });
    const ings = readRows('ing');
    const packs = readRows('pack');
    const exps  = readRows('exp');

    // رقم ملتبس بيترفض بشكل ظاهر: مفيش إجمالي بيطلع من تخمين
    if(document.querySelector('.num-bad')){
      calcState = {cost:0, price:0, profit:null, margin:null};
      const rcEl = document.getElementById('r-cost'), rpEl = document.getElementById('r-price'),
            rfEl = document.getElementById('r-profit'), rmEl = document.getElementById('r-margin');
      rcEl.textContent = '—'; rpEl.textContent = '—'; rfEl.textContent = '—'; rmEl.textContent = '—';
      rpEl.classList.add('val-sm'); rfEl.classList.add('val-sm');
      document.getElementById('r-profit-box').classList.remove('profit-good','profit-bad');
      document.getElementById('r-note').textContent = 'فيه خانة فيها رقم مش واضح (معلّمة بالأحمر). فواصل الآلاف مش مدعومة، واكتب فاصلة عشرية واحدة بس. صلّحها عشان نحسب.';
      return;
    }
    const cost = round2([...ings,...packs,...exps].reduce((s,r)=>s+r.total,0));

    const mInput = document.getElementById('margin-input');
    const pInput = document.getElementById('price-input');
    let price = Math.max(0, numVal(pInput.value));

    if(marginTouched && mInput.value!=='' && cost>0){
      const m = Math.min(95, Math.max(0, numVal(mInput.value)));
      price = cost/(1-m/100);
      pInput.value = Math.round(price*100)/100;
    } else if(!marginTouched && pInput.value!=='' && cost>0){
      // derive margin from price
      const m = (price-cost)/price*100;
      mInput.value = isFinite(m)? Math.round(m*10)/10 : '';
    }

    const profit = round2(price - cost);
    const margin = price>0 ? profit/price*100 : 0;
    // a product with no selling price is unfinished, not a loss
    calcState = {cost, price, profit: price>0 ? profit : null, margin: price>0 ? margin : null};

    document.getElementById('r-cost').textContent = fmt(cost)+' ج';
    const priceEl = document.getElementById('r-price');
    const profitEl = document.getElementById('r-profit');
    priceEl.textContent = price>0 ? fmt(price)+' ج' : 'لسه محددتش السعر';
    profitEl.textContent = price>0 ? fmt(profit)+' ج' : '—';
    priceEl.classList.toggle('val-sm', !(price>0));
    profitEl.classList.toggle('val-sm', !(price>0));
    document.getElementById('r-margin').textContent = price>0 ? (Math.round(margin*10)/10)+'%' : '—';

    const box = document.getElementById('r-profit-box');
    box.classList.remove('profit-good','profit-bad');
    if(cost>0 && price>0) box.classList.add(profit>=0?'profit-good':'profit-bad');

    const note = document.getElementById('r-note');
    if(cost<=0){ note.textContent='ضيف المكونات والأسعار وهتظهر النتيجة هنا فوراً.'; }
    else if(price<=0){ note.textContent='إجمالي تكلفة المنتج '+fmt(cost)+' جنيه. اكتب هامش الربح أو سعر البيع عشان تشوف مكسبك.'; }
    else if(profit<0){ note.textContent='تحذير: انت بتبيع بأقل من التكلفة! بتحقق خسارة '+fmt(-profit)+' جنيه في كل قطعة.'; }
    else { note.textContent='كل قطعة بتبيعها بتكسبك '+fmt(profit)+' جنيه بعد التكاليف اللي دخلتها ('+(Math.round(margin*10)/10)+'% من سعر البيع).'; }
  };
  window.onMarginInput = function(){
    marginTouched = true;
    const el = document.getElementById('margin-input');
    if(el){
      numNormalize(el);
      const v = el.value==='' ? null : numVal(el.value);
      if(v!==null && !isNaN(v)){
        if(v>95){ el.value = '95'; setMarginHint('أقصى هامش مسموح 95%، فخليناه 95%.'); }
        else if(v<0){ el.value = '0'; setMarginHint(''); }
        else setMarginHint('');
      }
    }
    recalc();
  };
  window.onPriceInput  = function(){
    marginTouched = false;
    numNormalize(document.getElementById('price-input'));
    recalc();
  };
  function setMarginHint(t){
    const h = document.getElementById('margin-hint');
    if(h) h.textContent = t || 'الحد الأقصى للهامش 95% — سعر البيع = التكلفة ÷ (1 − الهامش).';
  }

  // money is shown at piastre precision, the same everywhere, so lines and totals always agree
  function fmt(n){
    const v = Number(n);
    if(!isFinite(v)) return '—';
    const r = round2(v);
    const opts = Number.isInteger(r) ? {maximumFractionDigits:0} : {minimumFractionDigits:2, maximumFractionDigits:2};
    return r.toLocaleString('en-EG', opts);
  }

  /* ---------- save / load ---------- */
  function loadProducts(){
    try{ return JSON.parse(localStorage.getItem(LS_KEY))||[]; }catch(e){ return []; }
  }
  function persist(){ localStorage.setItem(LS_KEY, JSON.stringify(products)); }

  window.saveProduct = async function(){
    const name = document.getElementById('prod-name').value.trim();
    if(!name){ alert('اكتب اسم المنتج الأول 👆'); document.getElementById('prod-name').focus(); return; }
    if(document.querySelector('.num-bad')){ alert(NUM_AMBIG); return; }
    if(calcState.cost<=0){ alert('ضيف مكونات أو تكاليف الأول عشان نقدر نحسب.'); return; }
    const rec = {
      id: editingId || ('p'+Date.now()),
      name,
      ings: readRows('ing'), packs: readRows('pack'), exps: readRows('exp'),
      cost: calcState.cost, price: calcState.price,
      profit: calcState.price>0 ? calcState.profit : null,
      margin: calcState.price>0 ? calcState.margin : null,
      priced: calcState.price>0,
      savedAt: new Date().toISOString()
    };
    const i = products.findIndex(p=>p.id===rec.id);
    // free plan = one saved product. Signed-in accounts are enforced on the server; guests on this device.
    if(!currentUser && i<0 && products.length>=1){ showPlanBlocked(true); return; }
    const up = await cloudUpsert(rec);
    if(up && up.blocked){ showPlanBlocked(false); return; }
    if(i>=0) products[i]=rec; else products.push(rec);
    persist();
    editingId = null;
    removeExampleBanner();
    alert('اتحفظ "'+name+'" وبقى في صفحة منتجاتي.'+(calcState.price>0 ? '' : '\n\nلسه محتاج تحدد سعر البيع عشان تعرف مكسبك.'));
    showPage('dash');
  };

  window.resetForm = function(){
    editingId = null;
    removeExampleBanner();
    document.getElementById('prod-name').value='';
    document.getElementById('margin-input').value='';
    document.getElementById('price-input').value='';
    document.querySelectorAll('#ing-table tbody, #pack-table tbody, #exp-table tbody').forEach(t=>t.innerHTML='');
    addRow('ing'); addRow('ing'); addRow('pack'); addRow('exp');
    marginTouched = false;
    setMarginHint('');
    recalc();
  };

  window.editProduct = function(id){
    const p = products.find(x=>x.id===id); if(!p) return;
    resetForm();
    editingId = id;
    document.getElementById('prod-name').value = p.name;
    document.querySelectorAll('#ing-table tbody, #pack-table tbody, #exp-table tbody').forEach(t=>t.innerHTML='');
    p.ings.forEach(r=>addRow('ing',r));
    p.packs.forEach(r=>addRow('pack',r));
    p.exps.forEach(r=>addRow('exp',r));
    if(p.price>0){ document.getElementById('price-input').value = p.price; marginTouched=false; }
    recalc();
    showPage('calc');
  };

  window.needPrice = function(id){
    editProduct(id);
    setTimeout(function(){
      const el = document.getElementById('price-input');
      if(el){ el.scrollIntoView({block:'center'}); el.focus(); }
    }, 120);
  };

  window.usePiece = function(a){
    const tr = a.closest('tr'); if(!tr) return;
    const sel = tr.querySelector('.r-qu');
    if(sel){ sel.value = 'pc'; sel.dispatchEvent(new Event('change',{bubbles:true})); }
    recalc();
  };

  window.deleteProduct = function(id){
    const p = products.find(x=>x.id===id); if(!p) return;
    if(!confirm('تمسح "'+p.name+'" نهائي؟')) return;
    products = products.filter(x=>x.id!==id);
    persist();
    cloudDelete(id);
    renderDash();
  };

  function renderSummary(){
    const box = document.getElementById('dash-summary');
    if(!box) return;
    const isPriced = p => Number(p.price)>0 && isFinite(Number(p.profit));
    const priced = products.filter(isPriced);
    const unpriced = products.filter(p=>!(Number(p.price)>0));
    if(priced.length===0 && unpriced.length===0){ box.innerHTML = ''; return; }
    const pct = x => Math.round(Number(x)*10)/10;
    let h = '<div class="sum-grid">';
    if(priced.length){
      const best = priced.reduce((a,b)=> Number(b.profit)>Number(a.profit) ? b : a);
      const winners = priced.filter(p=>Number(p.profit)>=0);
      const lowPool = winners.length ? winners : priced;
      const low  = lowPool.reduce((a,b)=> Number(b.margin)<Number(a.margin) ? b : a);
      const losing = priced.filter(p=>Number(p.profit)<0);
      h += '<div class="sum-box good"><div class="lbl">أعلى ربح للقطعة</div><div class="val">'+esc(best.name)+'</div><div class="sub">'+fmt(best.profit)+' ج في القطعة · هامش '+pct(best.margin)+'%</div></div>';
      h += '<div class="sum-box warn"><div class="lbl">أقل هامش ربح</div><div class="val">'+esc(low.name)+'</div><div class="sub">هامش '+pct(low.margin)+'% · ربح '+fmt(low.profit)+' ج في القطعة</div></div>';
      if(losing.length){
        h += '<div class="sum-box bad"><div class="lbl">منتجات خسرانة</div><div class="val">'+losing.length+' منتج</div><div class="sub">'+losing.map(p=>esc(p.name)).join(' · ')+'</div></div>';
      } else {
        h += '<div class="sum-box"><div class="lbl">منتجات خسرانة</div><div class="val">مفيش</div><div class="sub">كل منتجاتك اللي لها سعر بتبيع أعلى من التكلفة.</div></div>';
      }
    }
    if(unpriced.length){
      h += '<div class="sum-box warn"><div class="lbl">مستنية سعر البيع</div><div class="val">'+unpriced.length+' منتج</div><div class="sub">'+unpriced.map(p=>esc(p.name)).join(' · ')+' — حدد السعر عشان يتحسب مكسبها.</div></div>';
    }
    h += '</div>';
    box.innerHTML = h;
  }

  function renderDash(){
    renderSummary();
    const el = document.getElementById('dash-list');
    if(products.length===0){
      el.innerHTML = '<div class="dash-empty"><svg class="ic" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.5"/></svg>لسه مفيش منتجات محفوظة.<br>روح لـ«حاسبة التكلفة» واحسب أول منتج واحفظه.</div>';
      return;
    }
    let html = '<div class="dash-total">عدد المنتجات: '+products.length+'</div>';
    products.slice().reverse().forEach(p=>{
      const _m=Number(p.margin), _ok=Number(p.price)>0 && isFinite(Number(p.profit)); const cls = !_ok ? '' : (Number(p.profit)>=0 ? 'pos' : 'neg');
      html += `<div class="prod-row">
        <div>
          <div class="name">${esc(p.name)}</div>
          <div class="meta">التكلفة: ${fmt(p.cost)} ج · سعر البيع: ${isFinite(Number(p.price))&&Number(p.price)>0 ? fmt(p.price)+' ج' : 'لسه محددتش'}</div>
        </div>
        <div class="nums">
          <div class="p ${cls}">${_ok ? ('الربح: '+fmt(p.profit)+' ج ('+(isFinite(_m)?Math.round(_m*10)/10:0)+'%)') : 'الربح: —'}</div>
          <div style="margin-top:6px;">
            ${_ok ? '' : '<button class="mini-btn mini-edit" onclick="needPrice(\''+safeId(p.id)+'\')">حدد السعر</button>'}
            <button class="mini-btn mini-edit" onclick="editProduct('${safeId(p.id)}')"><svg class="ic" viewBox="0 0 24 24"><path d="M4 20l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19z"/></svg> تعديل</button>
            <button class="mini-btn mini-del" onclick="deleteProduct('${safeId(p.id)}')"><svg class="ic" viewBox="0 0 24 24"><path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="M6 7l1 13h10l1-13"/></svg> مسح</button>
          </div>
        </div>
      </div>`;
    });
    el.innerHTML = html;
  }

  function esc(s){ return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }

  function safeId(x){ return String(x==null?'':x).replace(/[^A-Za-z0-9_-]/g,''); }

  /* ---------- cloud (Supabase) ---------- */
  const SB_URL = 'https://kdjaajwhfnidwfuljuqw.supabase.co';
  const SB_KEY = 'sb_publishable_pSZ5exrq-JgvH53ulCgWdw_hHH3X34s';
  let sb = null, currentUser = null;
  try{ if(window.supabase) sb = window.supabase.createClient(SB_URL, SB_KEY); }catch(e){ sb = null; }
  window.__e7sb = sb;  // publishable-key client only, used by the ingredients/recipes screens

  function authMsg(m){ const el=document.getElementById('auth-msg'); if(el) el.textContent = m||''; }
  function syncMsg(m){ const el=document.getElementById('sync-msg'); if(el) el.textContent = m||''; }

  function renderAuth(){
    const inEl = document.getElementById('auth-logged-in');
    const outEl = document.getElementById('auth-logged-out');
    const navBtn = document.getElementById('nav-account');
    const foot = document.getElementById('foot-note');
    const dh = document.getElementById('dash-hint');
    if(currentUser){
      inEl.style.display=(authCard==='auth-newpass' ? 'none' : ''); outEl.style.display='none';
      document.getElementById('account-email').textContent = 'مسجل دخولك بالإيميل: ' + currentUser.email;
      navBtn.textContent = 'حسابي';
      foot.textContent = 'احسب مكسبك © 2026 · بياناتك محفوظة على الإنترنت وبتفتح من أي جهاز';
      dh.textContent = 'كل منتجاتك محفوظة على الإنترنت وبتفتح من أي جهاز بتسجل منه دخولك. اضغط «تعديل» عشان تفتح المنتج في الحاسبة وتغير فيه.';
    } else {
      inEl.style.display='none'; outEl.style.display=(authCard==='auth-logged-out' ? '' : 'none');
      navBtn.textContent = 'دخول';
      foot.textContent = 'احسب مكسبك © 2026 · وضع الضيف: بياناتك متسجلة على جهازك فقط';
      dh.textContent = 'كل منتجاتك المحفوظة على الجهاز ده. اضغط «تعديل» عشان تفتح المنتج في الحاسبة وتغير فيه. ولو سجلت دخولك من صفحة «حسابك» منتجاتك هتتحفظ على الإنترنت وتفتح من أي جهاز.';
    }
  }

  window.doSignup = async function(){
    if(!sb){ authMsg('مفيش اتصال بالإنترنت دلوقتي. جرب تاني لما النت يرجع.'); return; }
    const email = document.getElementById('auth-email').value.trim();
    const pass = document.getElementById('auth-pass').value;
    if(!email || !pass){ authMsg('اكتب الإيميل وكلمة السر الأول.'); return; }
    if(pass.length < 6){ authMsg('كلمة السر لازم تكون ٦ حروف أو أكتر.'); return; }
    authMsg('ثانية واحدة...');
    const { data, error } = await sb.auth.signUp({ email, password: pass, options:{ emailRedirectTo: location.origin + location.pathname } });
    if(error){ authMsg('حصل خطأ: ' + error.message); return; }
    if(data.session){
      authMsg('');
      await afterLogin();
      showPage('calc');
      authMsg('أهلاً بيك! حسابك جاهز، وانتقلت للحاسبة على طول.');
    }
    else authMsg('تمام! بعنالك إيميل تأكيد. افتحه واضغط لينك التأكيد، وبعدين ارجع هنا سجل دخول. ولو مالقيتش الرسالة بص في مجلد السبام (Spam).');
  };

  window.doLogin = async function(){
    if(!sb){ authMsg('مفيش اتصال بالإنترنت دلوقتي. جرب تاني لما النت يرجع.'); return; }
    const email = document.getElementById('auth-email').value.trim();
    const pass = document.getElementById('auth-pass').value;
    if(!email || !pass){ authMsg('اكتب الإيميل وكلمة السر الأول.'); return; }
    authMsg('ثانية واحدة...');
    const { error } = await sb.auth.signInWithPassword({ email, password: pass });
    if(error){ authMsg('الإيميل أو كلمة السر غلط، أو الحساب لسه محتاج تأكيد الإيميل.'); return; }
    authMsg(''); await afterLogin();
  };

  window.doLogout = async function(){
    if(sb) await sb.auth.signOut();
    currentUser = null;
    products = loadProducts();
    renderAuth(); renderDash();
  };

  async function afterLogin(){
    const { data:{ user } } = await sb.auth.getUser();
    currentUser = user;
    renderAuth();
    await syncFromCloud();
  }

  async function syncFromCloud(){
    if(!sb || !currentUser) return;
    syncMsg('بنجيب منتجاتك من الإنترنت...');
    const { data, error } = await sb.from('products').select('payload,archived_at');
    if(error){ syncMsg('معرفناش نجيب بياناتك من الإنترنت: ' + error.message); return; }
    const rows = data||[]; const archIds = rows.filter(r=>r.archived_at).map(r=>r.payload&&r.payload.id); const cloud = rows.filter(r=>!r.archived_at).map(r=>r.payload);
    const local = loadProducts();
    const missing = local.filter(lp=>!cloud.find(cp=>cp.id===lp.id) && archIds.indexOf(lp.id)<0);
    if(missing.length>0){
      if(confirm('لقينا '+missing.length+' منتج محفوظ على جهازك. ننقلهم لحسابك عشان تلاقيهم على أي جهاز؟')){
        const rows = missing.map(p=>({ id:p.id, user_id:currentUser.id, name:p.name, payload:p }));
        const { error:upErr } = await sb.from('products').upsert(rows);
        if(upErr){ syncMsg('معرفناش ننقل المنتجات: '+upErr.message); return; }
      }
      missing.forEach(p=>cloud.push(p));
    }
    products = cloud;
    persist();
    renderDash();
    syncMsg('منتجاتك متزامنة مع الإنترنت ✓');
  }

  function isPlanBlocked(err){
    if(!err) return false;
    var m = (err.message||'') + ' ' + (err.details||'') + ' ' + (err.hint||'');
    return /subscription_required|row-level security|policy/i.test(m) || err.code==='42501';
  }
  function showPlanBlocked(guest){
    var box = document.getElementById('plan-block');
    if(!box){
      box = document.createElement('div');
      box.id = 'plan-block';
      box.style.cssText = 'position:fixed;inset:auto 16px 16px 16px;z-index:9999;background:#fff;border:1px solid #e2e8f0;border-radius:14px;box-shadow:0 10px 30px rgba(0,0,0,.18);padding:16px;max-width:460px;margin:0 auto;font-family:inherit;direction:rtl;text-align:right';
      document.body.appendChild(box);
    }
    var body = guest
      ? 'منتجك الأول اتحفظ تمام على الجهاز ده. عشان تحسب منتجات أكتر وتستخدم المكونات والمخزن والمبيعات والتقارير، اختار خطة اشتراك. ولو سجلت حسابك، منتجاتك هتفتح من أي جهاز.'
      : 'المنتج الأول اتحفظ تمام. عشان تضيف منتج تاني وتستخدم المكونات والمخزن والمبيعات والتقارير، اختار خطة اشتراك.';
    box.innerHTML = '<div style="font-weight:800;margin-bottom:6px">الخطة المجانية بتسمح بمنتج واحد</div>'
      + '<div style="font-size:14px;line-height:1.6;color:#334155">'+body+'</div>'
      + '<div style="display:flex;gap:8px;margin-top:12px"><a href="#subscribe" onclick="showPage(\'subscribe\');var b=document.getElementById(\'plan-block\');if(b)b.remove();" style="background:#0f766e;color:#fff;padding:9px 14px;border-radius:10px;text-decoration:none;font-weight:700">شوف الخطط</a>'
      + (guest ? '<button onclick="var b=document.getElementById(\'plan-block\');if(b)b.remove();showPage(\'account\')" style="background:#e6f4f2;border:0;padding:9px 14px;border-radius:10px;font-weight:700;cursor:pointer;color:#115e59">سجل حسابك</button>' : '')
      + '<button onclick="var b=document.getElementById(\'plan-block\');if(b)b.remove()" style="background:#f1f5f9;border:0;padding:9px 14px;border-radius:10px;font-weight:700;cursor:pointer">بعدين</button></div>';
    box.style.display='block';
  }
  async function cloudUpsert(p){
    if(!sb || !currentUser) return { ok:false, guest:true };
    const { error } = await sb.from('products').upsert({ id:p.id, user_id:currentUser.id, name:p.name, payload:p });
    if(error){
      if(isPlanBlocked(error)) return { ok:false, blocked:true };
      syncMsg('المنتج اتحفظ على جهازك، بس معرفناش نحفظه على الإنترنت: '+error.message);
      return { ok:false, error:error };
    }
    return { ok:true };
  }
  async function cloudDelete(id){
    if(!sb || !currentUser) return;
    const { error } = await sb.from('products').delete().eq('id', id);
    if(error) syncMsg('اتمسح من جهازك، بس معرفناش نمسحه من الإنترنت: '+error.message);
  }

  /* ---------- password reset ---------- */
  function showCard(id){
    authCard = id;
    ['auth-logged-out','auth-forgot','auth-newpass'].forEach(function(k){
      var el=document.getElementById(k); if(el) el.style.display = (k===id ? '' : 'none');
    });
  }
  function forgotMsg(m){ var el=document.getElementById('forgot-msg'); if(el) el.textContent=m||''; }
  function newpassMsg(m){ var el=document.getElementById('newpass-msg'); if(el) el.textContent=m||''; }

  window.showForgot = function(){
    var e=document.getElementById('auth-email'), f=document.getElementById('forgot-email');
    if(e && f && e.value.trim()) f.value = e.value.trim();
    forgotMsg(''); newpassMsg('');
    showCard('auth-forgot');
  };
  window.hideForgot = function(){ forgotMsg(''); showCard('auth-logged-out'); };

  function arAuthError(err){
    var m = ((err && (err.message||err.error_description||err.msg)) || '') + '';
    var st = err && err.status;
    if(st===429 || /rate limit|too many|security purposes/i.test(m)) return 'بعتنالك طلبات كتير في وقت قصير. استنى دقيقة وجرب تاني.';
    if(/expired|invalid.*(token|jwt)|otp/i.test(m)) return 'اللينك انتهت صلاحيته أو استخدم قبل كده. اطلب لينك جديد.';
    if(/user not found|not found|invalid.*email/i.test(m)) return 'الإيميل ده مش مسجل عندنا. اتأكد منه أو اعمل حساب جديد.';
    if(/same password|same_password/i.test(m)) return 'كلمة السر الجديدة لازم تكون مختلفة عن القديمة. اكتب واحدة جديدة.';
    if(/weak password|weak_password|pwned/i.test(m)) return 'كلمة السر ضعيفة. اكتب واحدة أقوى فيها حروف وأرقام.';
    if(/password/i.test(m)) return 'كلمة السر مش مقبولة. لازم تكون ٦ حروف أو أكتر.';
    if(/network|fetch/i.test(m)) return 'مفيش اتصال بالإنترنت دلوقتي. جرب تاني لما النت يرجع.';
    return 'حصل خطأ، جرب تاني. (' + m + ')';
  }

  window.doForgot = async function(){
    if(!sb){ forgotMsg('مفيش اتصال بالإنترنت دلوقتي. جرب تاني لما النت يرجع.'); return; }
    var email = (document.getElementById('forgot-email').value||'').trim();
    if(!email || email.indexOf('@')<0){ forgotMsg('اكتب إيميل صحيح الأول.'); return; }
    forgotMsg('ثانية واحدة...');
    var res = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
    if(res && res.error){ forgotMsg(arAuthError(res.error)); return; }
    forgotMsg('تمام! لو الإيميل ده مسجل عندنا هيوصلك لينك دلوقتي. افتح الرسالة واضغط اللينك، وهترجع هنا تحط كلمة سر جديدة. لو مش لاقيها في الإنبوكس، بص في مجلد السبام (Spam).');
  };

  window.doSetPassword = async function(){
    if(!sb){ newpassMsg('مفيش اتصال بالإنترنت دلوقتي. جرب تاني لما النت يرجع.'); return; }
    var p1=(document.getElementById('newpass-1').value||''), p2=(document.getElementById('newpass-2').value||'');
    if(p1.length<6){ newpassMsg('كلمة السر لازم تكون ٦ حروف أو أكتر.'); return; }
    if(p1!==p2){ newpassMsg('كلمتين السر مش زي بعض. اكتبهم تاني.'); return; }
    newpassMsg('ثانية واحدة...');
    var res = await sb.auth.updateUser({ password: p1 });
    if(res && res.error){ newpassMsg(arAuthError(res.error)); return; }
    try{ history.replaceState(null,'',location.origin+location.pathname+'#account'); }catch(e){}
    await afterLogin();
    authCard='auth-logged-out';
    ['auth-newpass','auth-forgot'].forEach(function(k){ var e=document.getElementById(k); if(e) e.style.display='none'; });
    renderAuth();
    showPage('account');
    newpassMsg('');
  };

  /* ---------- ready worked example (shown once, on a first visit) ---------- */
  const EX_KEY = 'e7seb_example_v1';
  const EXAMPLE = {
    name: 'كوباية قهوة تركي',
    ings: [
      {name:'بن تركي محوج', price:600, qty:7, pu:'kg', qu:'g'},
      {name:'سكر', price:36, qty:5, pu:'kg', qu:'g'}
    ],
    packs: [{name:'كوباية ورق 4 أونصة + غطا', price:0.65}],
    exps:  [{name:'غاز وكهربا وعمالة (نصيب الكوباية)', price:1.50}],
    price: 15
  };
  function removeExampleBanner(){
    const b = document.getElementById('ex-banner');
    if(b) b.remove();
  }
  function showExampleBanner(){
    const page = document.getElementById('page-calc');
    if(!page || document.getElementById('ex-banner')) return;
    const card = page.querySelector('.card');
    if(!card) return;
    const div = document.createElement('div');
    div.id = 'ex-banner';
    div.className = 'ex-banner';
    div.innerHTML = '<div class="ex-tag">مثال جاهز</div>'
      + '<div class="ex-body"><b>الكوباية اللي قدامك دي مثال محسوب بأسعار السوق المصري</b> '
      + '(بن 600 ج/كيلو، سكر 36 ج/كيلو، كوباية وغطا، ومصاريف غاز وعمالة). '
      + 'شوف التكلفة والربح في «النتيجة» تحت، غيّر أي رقم وشوف الحساب بيتغير لوحده، '
      + 'أو اضغط «امسح وابدأ من جديد» وتكتب منتجك انت.</div>';
    card.parentNode.insertBefore(div, card);
  }
  function loadExample(){
    editingId = null;
    document.getElementById('prod-name').value = EXAMPLE.name;
    document.querySelectorAll('#ing-table tbody, #pack-table tbody, #exp-table tbody').forEach(t=>t.innerHTML='');
    EXAMPLE.ings.forEach(r=>addRow('ing', r));
    EXAMPLE.packs.forEach(r=>addRow('pack', r));
    EXAMPLE.exps.forEach(r=>addRow('exp', r));
    document.getElementById('price-input').value = EXAMPLE.price;
    document.getElementById('margin-input').value = '';
    marginTouched = false;
    recalc();
    showExampleBanner();
    try{ localStorage.setItem(EX_KEY,'1'); }catch(e){}
  }

  /* ---------- subscribe page (prices + payment in one place) ---------- */
  const PAY_NUMBER = '01015506124';          // فودافون كاش / إنستاباي
  const PAY_WHATSAPP = '201015506124';
  const PLANS = [
    {key:'m1', name:'شهري',      price:200,  note:'٣٠ يوم',  badge:''},
    {key:'m3', name:'٣ شهور',    price:500,  note:'٩٠ يوم',  badge:'الأكثر اختيارًا'},
    {key:'y1', name:'سنة كاملة', price:1600, note:'٣٦٥ يوم', badge:'أوفر'}
  ];
  function renderSubscribe(){
    const el = document.getElementById('sub-body');
    if(!el || el.dataset.done==='1') return;
    let h = '<div class="free-box"><div class="free-tag">مجاني</div><div class="free-text">'
      + 'تقدر تحسب <b>منتج واحد</b> كامل — المكونات والتغليف والمصاريف وسعر البيع — وتشوف التكلفة والربح والهامش، '
      + 'من غير تسجيل ومن غير فلوس. لما تحتاج تحسب منتجات أكتر وتستخدم باقي الأقسام، اختار خطة من اللي تحت.'
      + '</div></div>';
    h += '<div class="plans">';
    PLANS.forEach(p=>{
      h += '<div class="plan'+(p.badge==='الأكثر اختيارًا'?' best':'')+'">'
        + (p.badge ? '<div class="badge">'+p.badge+'</div>' : '')
        + '<div class="pname">'+p.name+'</div>'
        + '<div class="pprice">'+p.price+'<span> ج</span></div>'
        + '<div class="pnote">'+p.note+'</div>'
        + '<ul><li>منتجات غير محدودة</li><li>المكونات والوصفات والمخزن</li><li>المبيعات والمصروفات والتقارير</li><li>تصدير بياناتك</li></ul>'
        + '<button onclick="goPay()">اشترك</button></div>';
    });
    h += '</div>';
    h += '<div class="pay-box" id="pay-box"><h3>طريقة الدفع</h3>'
      + '<div>حوّل مبلغ الخطة على رقم <b class="pay-num">'+PAY_NUMBER+'</b><br>فودافون كاش أو إنستاباي.</div>'
      + '<ol class="pay-steps">'
      + '<li>حوّل مبلغ الخطة على الرقم اللي فوق.</li>'
      + '<li>ابعت صورة التحويل على واتساب على <a href="https://wa.me/'+PAY_WHATSAPP+'" target="_blank" rel="noopener">نفس الرقم</a>.</li>'
      + '<li>نراجع التحويل ونفعّل حسابك — عادةً في نفس اليوم — وبعدها كل حاجة تتفتح على طول.</li>'
      + '</ol>'
      + '<div class="pay-note">الأسعار بالجنيه المصري. الاشتراك بيبدأ من يوم التفعيل، ومش بيتجدد لوحده من غير ما تطلب.</div>'
      + '</div>';
    el.innerHTML = h;
    el.dataset.done = '1';
  }
  window.goPay = function(){
    const b = document.getElementById('pay-box');
    if(b) b.scrollIntoView({behavior:'smooth', block:'center'});
  };

  /* ---------- init ---------- */
  addRow('ing'); addRow('ing'); addRow('pack'); addRow('exp');
  const h = location.hash.replace('#','');
  if(['home','calc','dash','ing','rec','subscribe','about','account'].includes(h)) showPage(h);
  var hp = new URLSearchParams(h);
  if(hp.get('type')==='recovery' || hp.get('error_code')==='otp_expired'){
    showPage('account');
    if(hp.get('error_code')==='otp_expired' || hp.get('error')){
      showCard('auth-forgot');
      forgotMsg('اللينك ده انتهت صلاحيته أو استخدم قبل كده. اكتب إيميلك تاني وهنبعتلك لينك جديد.');
    } else {
      showCard('auth-newpass');
    }
  }
  if(!hp.get('type') && !hp.get('error') && !hp.get('error_code') && products.length===0 && !localStorage.getItem(EX_KEY)) loadExample();
  recalc();
  renderAuth();
  if(sb){
    sb.auth.getSession().then(({data:{session}})=>{
      if(session){ currentUser = session.user; renderAuth(); syncFromCloud(); }
    });
    sb.auth.onAuthStateChange((event, session)=>{
      if(event==='PASSWORD_RECOVERY'){ showPage('account'); showCard('auth-newpass'); return; }
      if(event==='SIGNED_IN' && session && !currentUser){ currentUser = session.user; renderAuth(); syncFromCloud(); }
    });
  }
})();
