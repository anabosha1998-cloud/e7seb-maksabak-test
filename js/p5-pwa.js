/* احسب مكسبك — تثبيت الموقع كتطبيق + تحديث فوري.
   غيّر PWA_BUILD هنا وفي sw.js مع كل نسخة جديدة. */
(function () {
  var PWA_BUILD = '78';
  var DISMISS_KEY = 'e7seb_pwa_hint_v1';

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' })
        .then(function (reg) {
          reg.update().catch(function () {});
          setInterval(function () { reg.update().catch(function () {}); }, 60 * 60 * 1000);
          reg.addEventListener('updatefound', function () {
            var nw = reg.installing;
            if (!nw) return;
            nw.addEventListener('statechange', function () {
              if (nw.state === 'installed' && navigator.serviceWorker.controller) {
                try { nw.postMessage({ type: 'skip-waiting' }); } catch (e) {}
              }
            });
          });
        })
        .catch(function () {});
    });
  }

  function dismissed() {
    try { return localStorage.getItem(DISMISS_KEY) === '1'; } catch (e) { return false; }
  }
  function setDismissed() {
    try { localStorage.setItem(DISMISS_KEY, '1'); } catch (e) {}
  }
  function standalone() {
    try {
      return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
    } catch (e) { return false; }
  }

  var deferredPrompt = null;
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    deferredPrompt = e;
    var b = document.getElementById('pwa-install-btn');
    if (b) { b.style.display = 'inline-flex'; }
  });
  window.addEventListener('appinstalled', function () { setDismissed(); hideHint(); });

  function hideHint() {
    var el = document.getElementById('pwa-hint');
    if (el) el.remove();
  }

  function isIOS() {
    return /iphone|ipad|ipod/i.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  }

  function render() {
    if (dismissed() || standalone()) return;
    var home = document.getElementById('page-home');
    if (!home || document.getElementById('pwa-hint')) return;

    var box = document.createElement('div');
    box.id = 'pwa-hint';
    box.setAttribute('role', 'note');
    box.style.cssText = [
      'display:flex', 'align-items:center', 'gap:10px', 'flex-wrap:wrap',
      'background:var(--brand-soft)', 'border:1px solid #cfe7e3', 'border-radius:14px',
      'padding:10px 14px', 'margin:0 0 16px', 'font-size:14px', 'color:var(--brand-dark)'
    ].join(';');

    var txt = document.createElement('span');
    txt.style.cssText = 'flex:1 1 200px; line-height:1.6;';
    txt.textContent = isIOS()
      ? 'تقدر تثبّت «احسب مكسبك» على شاشتك: اضغط زر المشاركة في سفاري ثم «إضافة إلى الشاشة الرئيسية».'
      : 'تقدر تثبّت «احسب مكسبك» كتطبيق على شاشتك ويفتح ملء الشاشة.';

    var install = document.createElement('button');
    install.id = 'pwa-install-btn';
    install.type = 'button';
    install.className = 'btn btn-primary';
    install.textContent = 'ثبّت التطبيق';
    install.style.cssText = 'display:none; padding:8px 14px; font-size:14px;';
    install.addEventListener('click', function () {
      if (!deferredPrompt) return;
      deferredPrompt.prompt();
      deferredPrompt.userChoice.then(function () { deferredPrompt = null; hideHint(); })
        .catch(function () {});
    });

    var close = document.createElement('button');
    close.type = 'button';
    close.setAttribute('aria-label', 'إغلاق');
    close.textContent = '✕';
    close.style.cssText = 'border:0; background:none; cursor:pointer; font-size:16px; color:var(--brand-dark); padding:4px 6px;';
    close.addEventListener('click', function () { setDismissed(); hideHint(); });

    box.appendChild(txt);
    box.appendChild(install);
    box.appendChild(close);
    home.insertBefore(box, home.firstChild);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', render);
  } else {
    render();
  }
})();
setTimeout(function(){try{var d=document,n=navigator,u=n.userAgent||'',l=location,q=new URLSearchParams(l.search),vid='';try{vid=localStorage.getItem('e7_vid');if(!vid){vid=Math.random().toString(36).slice(2)+Date.now().toString(36);localStorage.setItem('e7_vid',vid)}}catch(e){}var ref='';try{ref=d.referrer?new URL(d.referrer).hostname:''}catch(e){}var us=(q.get('utm_source')||'').toLowerCase(),h=(ref+' '+us).toLowerCase(),s='direct';if(/instagram/.test(h)||/Instagram/.test(u))s='instagram';else if(/whatsapp|wa.me/.test(h))s='whatsapp';else if(/facebook|fb.com/.test(h)||/fbclid/.test(l.search)||/FBAN|FBAV/.test(u))s='facebook';else if(/google/.test(h))s='google';else if(/tiktok/.test(h))s='tiktok';else if(/telegram|t.me/.test(h))s='telegram';else if(/twitter|t.co|x.com/.test(h))s='x';else if(ref&&ref.indexOf(l.hostname)<0)s='other';else if(us)s=us.slice(0,40);var tz='';try{tz=Intl.DateTimeFormat().resolvedOptions().timeZone||''}catch(e){}var M={'Africa/Cairo':'EG','Asia/Riyadh':'SA','Asia/Dubai':'AE','Asia/Kuwait':'KW','Asia/Qatar':'QA','Asia/Baghdad':'IQ','Asia/Amman':'JO','Asia/Beirut':'LB','Africa/Tripoli':'LY','Africa/Algiers':'DZ','Africa/Tunis':'TN','Africa/Casablanca':'MA','Asia/Muscat':'OM','Asia/Bahrain':'BH','Africa/Khartoum':'SD','Asia/Damascus':'SY','Europe/London':'GB','Europe/Berlin':'DE','Europe/Paris':'FR'};var lg=n.language||'',c=M[tz]||(lg.split('-')[1]||'').toUpperCase();var p={vid:vid,path:l.pathname,referrer:ref,source:s,utm_source:q.get('utm_source')||'',utm_medium:q.get('utm_medium')||'',utm_campaign:q.get('utm_campaign')||'',lang:lg,screen:screen.width+'x'+screen.height,tz:tz,country:c,city:(tz.split('/')[1]||'').replace(/_/g,' '),device:/Mobi|Android|iPhone/.test(u)?'mobile':'desktop'};fetch('https://kdjaajwhfnidwfuljuqw.supabase.co/rest/v1/rpc/log_visit',{method:'POST',keepalive:true,headers:{'Content-Type':'application/json',apikey:'sb_publishable_pSZ5exrq-JgvH53ulCgWdw_hHH3X34s'},body:JSON.stringify({p:p})}).catch(function(){})}catch(e){}},800);
