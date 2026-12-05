(function(){
  const LS_KEY = 'e7seb_products_v1';
  let products = loadProducts();
  let editingId = null;
  let marginTouched = false; // which field the user typed in last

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
  const unitOf = k => UNITS.find(u=>u.k===k) || UNITS[0];
  const bigOf = qu => BIG[unitOf(qu).fam];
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
      + 'table.items .unit-cell input{width:100%;min-width:0}'
      + 'table.items .unit-cell select{width:100%;margin-top:3px;font-size:11.5px;padding:2px 2px;border:1px solid #d5dde3;border-radius:6px;background:#fff;color:#33414b}'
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

  /* ---------- page nav ---------- */
  window.showPage = function(p){
    document.querySelectorAll('.page').forEach(s=>s.classList.remove('active'));
    document.getElementById('page-'+p).classList.add('active');
    document.querySelectorAll('.nav-links button').forEach(b=>b.classList.remove('active'));
    document.getElementById('nav-'+p).classList.add('active');
    if(p==='dash') renderDash();
    if(window.P1 && window.P1.onShow) window.P1.onShow(p);
    if(window.P2 && window.P2.onShow) window.P2.onShow(p);
    window.scrollTo({top:0});
  };

  /* ---------- rows ---------- */
  function rowHtml(kind){
    if(kind==='ing'){
      return `<tr>
        <td><input type="text" placeholder="اسم المكون" class="r-name"></td>
        <td class="num unit-cell"><input type="number" min="0" step="0.01" placeholder="0" class="r-price" oninput="recalc()"><span class="pu-hint">لكل كيلو</span></td>
        <td class="num unit-cell"><input type="number" min="0" step="0.001" placeholder="0" class="r-qty" oninput="recalc()"><select class="r-qu" onchange="unitChanged(this)">${unitOptions('g')}</select></td>
        <td class="rowtotal">0 ج</td>
        <td><button class="del-btn" title="امسح السطر" onclick="delRow(this)">✕</button></td>
      </tr>`;
    }
    return `<tr>
      <td><input type="text" placeholder="اسم البند" class="r-name"></td>
      <td class="num"><input type="number" min="0" step="0.01" placeholder="0" class="r-price" oninput="recalc()"></td>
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
      const price = Math.max(0, parseFloat(tr.querySelector('.r-price').value)||0);
      const qEl = tr.querySelector('.r-qty');
      const qty = qEl ? Math.max(0, parseFloat(qEl.value)||0) : 1;
      const quEl = tr.querySelector('.r-qu');
      const qu = quEl ? quEl.value : 'g';
      const pu = tr.dataset.pu || bigOf(qu);
      // price is per purchase unit (kilo / liter / piece), quantity is in the unit picked next to it
      const total = qEl ? price * qty * unitOf(qu).f / unitOf(pu).f : price;
      const tEl = tr.querySelector('.rowtotal');
      if(qEl) tEl.textContent = fmt(total)+' ج';
      if(name || price>0) rows.push({name:name||(kind==='ing'?'مكون':'بند'), price, qty, pu, qu, total});
    });
    return rows;
  }

  /* ---------- calc ---------- */
  let calcState = {cost:0, price:0, profit:0, margin:0};
  window.recalc = function(){
    document.querySelectorAll('input[type=number]').forEach(el=>{
      const v = parseFloat(el.value);
      if(!isNaN(v) && v<0) el.value = '0';
    });
    const ings = readRows('ing');
    const packs = readRows('pack');
    const exps  = readRows('exp');
    const cost = [...ings,...packs,...exps].reduce((s,r)=>s+r.total,0);

    const mInput = document.getElementById('margin-input');
    const pInput = document.getElementById('price-input');
    let price = Math.max(0, parseFloat(pInput.value)||0);

    if(marginTouched && mInput.value!=='' && cost>0){
      const m = Math.min(95, Math.max(0, parseFloat(mInput.value)||0));
      price = cost/(1-m/100);
      pInput.value = Math.round(price*100)/100;
    } else if(!marginTouched && pInput.value!=='' && cost>0){
      // derive margin from price
      const m = (price-cost)/price*100;
      mInput.value = isFinite(m)? Math.round(m*10)/10 : '';
    }

    const profit = price - cost;
    const margin = price>0 ? profit/price*100 : 0;
    calcState = {cost, price, profit, margin};

    document.getElementById('r-cost').textContent = fmt(cost)+' ج';
    document.getElementById('r-price').textContent = fmt(price)+' ج';
    document.getElementById('r-profit').textContent = fmt(profit)+' ج';
    document.getElementById('r-margin').textContent = (Math.round(margin*10)/10)+'%';

    const box = document.getElementById('r-profit-box');
    box.classList.remove('profit-good','profit-bad');
    if(cost>0 && price>0) box.classList.add(profit>=0?'profit-good':'profit-bad');

    const note = document.getElementById('r-note');
    if(cost<=0){ note.textContent='ضيف المكونات والأسعار وهتظهر النتيجة هنا فوراً.'; }
    else if(price<=0){ note.textContent='إجمالي تكلفة المنتج '+fmt(cost)+' جنيه. اكتب هامش الربح أو سعر البيع عشان تشوف مكسبك.'; }
    else if(profit<0){ note.textContent='تحذير: انت بتبيع بأقل من التكلفة! بتحقق خسارة '+fmt(-profit)+' جنيه في كل قطعة.'; }
    else { note.textContent='كل قطعة بتبيعها بتكسبك '+fmt(profit)+' جنيه بعد التكاليف اللي دخلتها ('+(Math.round(margin*10)/10)+'% من سعر البيع).'; }
  };
  window.onMarginInput = function(){ marginTouched = true; recalc(); };
  window.onPriceInput  = function(){ marginTouched = false; recalc(); };

  function fmt(n){
    const v = Number(n);
    if(!isFinite(v)) return '—';
    if(Math.abs(v)>=100) return Math.round(v).toLocaleString('en-EG');
    return (Math.round(v*100)/100).toLocaleString('en-EG');
  }

  /* ---------- save / load ---------- */
  function loadProducts(){
    try{ return JSON.parse(localStorage.getItem(LS_KEY))||[]; }catch(e){ return []; }
  }
  function persist(){ localStorage.setItem(LS_KEY, JSON.stringify(products)); }

  window.saveProduct = function(){
    const name = document.getElementById('prod-name').value.trim();
    if(!name){ alert('اكتب اسم المنتج الأول 👆'); document.getElementById('prod-name').focus(); return; }
    if(calcState.cost<=0){ alert('ضيف مكونات أو تكاليف الأول عشان نقدر نحسب.'); return; }
    const rec = {
      id: editingId || ('p'+Date.now()),
      name,
      ings: readRows('ing'), packs: readRows('pack'), exps: readRows('exp'),
      cost: calcState.cost, price: calcState.price,
      profit: calcState.profit, margin: calcState.margin,
      savedAt: new Date().toISOString()
    };
    const i = products.findIndex(p=>p.id===rec.id);
    if(i>=0) products[i]=rec; else products.push(rec);
    persist();
    cloudUpsert(rec);
    editingId = null;
    alert('اتحفظ "'+name+'" وبقى في صفحة منتجاتي.');
    showPage('dash');
  };

  window.resetForm = function(){
    editingId = null;
    document.getElementById('prod-name').value='';
    document.getElementById('margin-input').value='';
    document.getElementById('price-input').value='';
    document.querySelectorAll('#ing-table tbody, #pack-table tbody, #exp-table tbody').forEach(t=>t.innerHTML='');
    addRow('ing'); addRow('ing'); addRow('pack'); addRow('exp');
    marginTouched = false;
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

  window.deleteProduct = function(id){
    const p = products.find(x=>x.id===id); if(!p) return;
    if(!confirm('تمسح "'+p.name+'" نهائي؟')) return;
    products = products.filter(x=>x.id!==id);
    persist();
    cloudDelete(id);
    renderDash();
  };

  function renderDash(){
    const el = document.getElementById('dash-list');
    if(products.length===0){
      el.innerHTML = '<div class="dash-empty"><svg class="ic" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.5"/></svg>لسه مفيش منتجات محفوظة.<br>روح لـ«حاسبة التكلفة» واحسب أول منتج واحفظه.</div>';
      return;
    }
    let html = '<div class="dash-total">عدد المنتجات: '+products.length+'</div>';
    products.slice().reverse().forEach(p=>{
      const _f=Number(p.profit), _m=Number(p.margin), _ok=isFinite(_f); const cls = !_ok ? '' : (p.profit>=0 ? 'pos' : 'neg');
      html += `<div class="prod-row">
        <div>
          <div class="name">${esc(p.name)}</div>
          <div class="meta">التكلفة: ${fmt(p.cost)} ج · سعر البيع: ${isFinite(Number(p.price))&&Number(p.price)>0 ? fmt(p.price)+' ج' : 'لسه محددتش'}</div>
        </div>
        <div class="nums">
          <div class="p ${cls}">${_ok ? ('الربح: '+fmt(p.profit)+' ج ('+(isFinite(_m)?Math.round(_m*10)/10:0)+'%)') : 'الربح: لسه محددتش'}</div>
          <div style="margin-top:6px;">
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
  const SB_URL = 'https://mewsgqpvjfjkjhhqcsqp.supabase.co';
  const SB_KEY = 'sb_publishable_zss2YA5cLEBv6hGKKjs39A_CpMAeH0n';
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
      inEl.style.display=''; outEl.style.display='none';
      document.getElementById('account-email').textContent = 'مسجل دخولك بالإيميل: ' + currentUser.email;
      navBtn.textContent = 'حسابي';
      foot.textContent = 'احسب مكسبك © 2026 · بياناتك محفوظة على الإنترنت وبتفتح من أي جهاز';
      dh.textContent = 'كل منتجاتك محفوظة على الإنترنت وبتفتح من أي جهاز بتسجل منه دخولك. اضغط «تعديل» عشان تفتح المنتج في الحاسبة وتغير فيه.';
    } else {
      inEl.style.display='none'; outEl.style.display='';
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
    if(data.session){ authMsg(''); await afterLogin(); }
    else authMsg('تمام! بعنالك إيميل تأكيد. افتحه واضغط لينك التأكيد، وبعدين ارجع هنا سجل دخول.');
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

  async function cloudUpsert(p){
    if(!sb || !currentUser) return;
    const { error } = await sb.from('products').upsert({ id:p.id, user_id:currentUser.id, name:p.name, payload:p });
    if(error) syncMsg('المنتج اتحفظ على جهازك، بس معرفناش نحفظه على الإنترنت: '+error.message);
  }
  async function cloudDelete(id){
    if(!sb || !currentUser) return;
    const { error } = await sb.from('products').delete().eq('id', id);
    if(error) syncMsg('اتمسح من جهازك، بس معرفناش نمسحه من الإنترنت: '+error.message);
  }

  /* ---------- init ---------- */
  addRow('ing'); addRow('ing'); addRow('pack'); addRow('exp');
  const h = location.hash.replace('#','');
  if(['home','calc','dash','ing','rec','account'].includes(h)) showPage(h);
  recalc();
  renderAuth();
  if(sb){
    sb.auth.getSession().then(({data:{session}})=>{
      if(session){ currentUser = session.user; renderAuth(); syncFromCloud(); }
    });
    sb.auth.onAuthStateChange((event, session)=>{
      if(event==='SIGNED_IN' && session && !currentUser){ currentUser = session.user; renderAuth(); syncFromCloud(); }
    });
  }
})();
