const CONFIG = { API_URL: "https://script.google.com/macros/s/AKfycbweI6BPbUeSwY_dvaSS04-ztKW7-hMuMa9ZOQ2MRAkPI2HXBJZiNkBs2O95C9eqSYZ95A/exec" };

function app(){
  return {
    page:'dashboard', lang:localStorage.getItem('lang') || (navigator.language||'fr').substring(0,2),
    online:navigator.onLine, deferredPrompt:null, todayStr:new Date().toLocaleDateString(),
    # Dashboard data
    pertesMois:0, poidsPertes:0, valeurStock:0, nbProduits:0, nbRecettes:0, derniereProduction:"-", alertsCount:0, alertsHint:"",
    pertesProduits:[],
    # Losses
    loss:{produit:"", qte:null, unite:"", prix_u:null, motif:"", zone:""}, lossMsg:"",
    # Daily inv
    inv:{zone:"", produit:"", unite:"", qte_reelle:null, type_action:"CONTROLE", commentaire:""}, invMsg:"",
    # Monthly inv
    zoneMensuelle:"", invMonMsg:"",
    # Recipes
    recettes:[], recettesFiltrees:[], recetteActive:null, recipeQuery:"", prodPortions:1,

    t(k){ return (LANG[this.lang] && LANG[this.lang][k]) || k; },
    saveLang(){ localStorage.setItem('lang',this.lang); },

    formatCurrency(v){ try{ return new Intl.NumberFormat(this.lang+"-"+this.lang.toUpperCase(),{style:'currency',currency:'EUR'}).format(v||0);}catch(e){return (v||0).toFixed(2)+' €';} },

    async init(){
      if(!["fr","en","it","es"].includes(this.lang)) this.lang="fr";
      window.addEventListener('online',()=>{this.online=true; this.syncPending();});
      window.addEventListener('offline',()=>this.online=false);
      window.addEventListener('beforeinstallprompt',(e)=>{e.preventDefault(); this.deferredPrompt=e;});
      await this.loadDashboard();
      await this.loadPertesProduits();
      await this.loadRecettes();
      await this.syncPending();
    },

    async loadDashboard(){
      try{ const r=await fetch(`${CONFIG.API_URL}?action=getDashboardData`); const d=await r.json(); Object.assign(this, d); }
      catch(e){}
    },
    async loadPertesProduits(){
      try{ const r=await fetch(`${CONFIG.API_URL}?action=getPertesProduits`); const d=await r.json(); this.pertesProduits=d.pertesData||[]; }
      catch(e){}
    },

    // Losses
    async submitLoss(){
      const payload={action:"addLoss", record:this.loss};
      try{
        const r=await fetch(CONFIG.API_URL,{method:"POST",body:JSON.stringify(payload)});
        const d=await r.json(); this.lossMsg=d.message||"OK";
        this.loss={produit:"", qte:null, unite:"", prix_u:null, motif:"", zone:""};
        this.loadDashboard(); this.loadPertesProduits();
      }catch(e){ this.lossMsg=this.t('offline'); await saveOffline("loss", payload); }
    },

    // Daily Inventory
    async submitInvJ(){
      const payload={action:"inventaireJournalier", ligne:this.inv};
      try{
        const r=await fetch(CONFIG.API_URL,{method:"POST",body:JSON.stringify(payload)});
        const d=await r.json(); this.invMsg=d.message||"OK";
        this.inv={zone:"", produit:"", unite:"", qte_reelle:null, type_action:"CONTROLE", commentaire:""};
        this.loadDashboard();
      }catch(e){ this.invMsg=this.t('offline'); await saveOffline("invj", payload); }
    },

    // Monthly Inventory
    async ensureMonthlyInventory(){
      const payload={action:"ensureInventaireMois", zone:this.zoneMensuelle};
      try{ const r=await fetch(CONFIG.API_URL,{method:"POST",body:JSON.stringify(payload)}); const d=await r.json(); this.invMonMsg=d.message||"OK"; }
      catch(e){ this.invMonMsg=this.t('offline'); await saveOffline("invm", payload); }
    },

    // Recipes
    async loadRecettes(){ try{ const r=await fetch(`${CONFIG.API_URL}?action=getRecettesIndex`); const d=await r.json(); this.recettes=d.items||[]; this.recettesFiltrees=this.recettes; }catch(e){} },
    filterRecettes(){ const q=(this.recipeQuery||"").toLowerCase(); this.recettesFiltrees=this.recettes.filter(r=> (this.localizedName(r)||"").toLowerCase().includes(q)); },
    localizedName(r){ return r[`recette_nom_${this.lang}`] || r.recette_nom_fr || r.recette_nom_en || r.recette_nom_it || r.recette_nom_es || r.code; },
    async openRecette(code){ const r=await fetch(`${CONFIG.API_URL}?action=getRecetteDetails&code=${encodeURIComponent(code)}`); this.recetteActive=await r.json(); this.prodPortions=this.recetteActive.portions_base||1; },
    async produireRecette(code, portions){
      const payload={action:"produireRecette", code, portions};
      try{ const r=await fetch(CONFIG.API_URL,{method:"POST",body:JSON.stringify(payload)}); const d=await r.json(); alert(d.message||"OK"); this.loadDashboard(); }
      catch(e){ alert(this.t('offline')); await saveOffline("produce", payload); }
    },

    // PWA
    async installPWA(){ if(this.deferredPrompt){ this.deferredPrompt.prompt(); const c=await this.deferredPrompt.userChoice; if(c.outcome==='accepted') this.deferredPrompt=null; } },

    // Offline queue (IndexedDB)
    async syncPending(){ try{ await syncOffline(CONFIG.API_URL); }catch(e){} },
  }
}

/* Offline queue */
const DB_NAME="fsuite_v12_queue", STORE="q";
function idb(){ return new Promise((res,rej)=>{ const r=indexedDB.open(DB_NAME,1); r.onupgradeneeded=()=>r.result.createObjectStore(STORE,{autoIncrement:true}); r.onsuccess=()=>res(r.result); r.onerror=()=>rej(r.error); }); }
async function saveOffline(kind,payload){ const db=await idb(); const tx=db.transaction(STORE,"readwrite"); tx.objectStore(STORE).add({kind,payload,ts:Date.now()}); await new Promise(r=>tx.oncomplete=r); }
async function syncOffline(api){ const db=await idb(); const tx=db.transaction(STORE,"readwrite"); const st=tx.objectStore(STORE); const items=[]; const req=st.openCursor(); await new Promise(res=>{ req.onsuccess=e=>{ const c=e.target.result; if(c){ items.push({k:c.key,v:c.value}); c.continue(); } else res(); }; }); for(const it of items){ try{ await fetch(api,{method:"POST",body:JSON.stringify(it.v.payload)}); st.delete(it.k);}catch(e){} } await new Promise(r=>tx.oncomplete=r); }
