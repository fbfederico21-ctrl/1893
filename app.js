"use strict";
// CSV come archivio centrale, dati personali separati in localStorage.
// La versione HTML autonoma contiene una copia dei CSV per il solo test offline.
const $=id=>document.getElementById(id);
const storageKey="trasferte-genoa-v1";
const answers={si:"C'ero",no:"Non c'ero",non_ricordo:"Non ricordo"};
const esc=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const norm=x=>String(x||"").trim().toLocaleLowerCase("it");
let matches=[],stadia=[],history=[],seasons=[],season="1970/71",tab="trasferte",state={answers:{},manual:[]},storageOK=true;
let toastTimer;
function notify(s){$("toast").textContent=s;$("toast").classList.add("show");clearTimeout(toastTimer);toastTimer=setTimeout(()=>$("toast").classList.remove("show"),3000)}
function parseCSV(input){
  // Gestisce valori racchiusi da virgolette, virgole e doppie virgolette.
  const text=input.replace(/^\uFEFF/,"");let rows=[],row=[],cell="",quoted=false;
  for(let i=0;i<text.length;i++){let c=text[i];if(c==='"'){if(quoted&&text[i+1]==='"'){cell+='"';i++}else quoted=!quoted}else if(c===","&&!quoted){row.push(cell);cell=""}else if((c==="\n"||c==="\r")&&!quoted){if(c==="\r"&&text[i+1]==="\n")i++;row.push(cell);if(row.some(v=>v!==""))rows.push(row);row=[];cell=""}else cell+=c}
  if(cell||row.length){row.push(cell);rows.push(row)}
  const headers=rows.shift()||[];return rows.map(r=>Object.fromEntries(headers.map((h,i)=>[h,r[i]??""])));
}
async function loadCSV(name){if(window.PILOT_CSV)return parseCSV(window.PILOT_CSV[name]||"");const r=await fetch("dati/"+name,{cache:"no-cache"});if(!r.ok)throw Error("CSV non disponibile: "+name);return parseCSV(await r.text())}
function loadState(){try{const raw=localStorage.getItem(storageKey);if(raw){const parsed=JSON.parse(raw);state={answers:parsed.answers||{},manual:Array.isArray(parsed.manual)?parsed.manual:[]}}}catch(e){storageOK=false}}
function saveState(){if(uid){pushChanges();return}try{localStorage.setItem(storageKey,JSON.stringify(state));storageOK=true}catch(e){storageOK=false;notify("Salvataggio locale non disponibile. Esporta il backup.")}$("storageStatus").textContent=storageOK?"Salvataggio locale attivo.":"Attenzione: salvataggio locale non disponibile. Esporta prima di chiudere."}
// Il filtro personale non modifica né le risposte né i CSV.
const birthKey=storageKey+"-nascita";
let dob="";
const now=new Date();
const today=[now.getFullYear(),String(now.getMonth()+1).padStart(2,"0"),String(now.getDate()).padStart(2,"0")].join("-");
function visibleSeason(s){return !dob||dob<=(Number(s.slice(0,4))+1)+"-06-30"}
function visibleMatch(m){return visibleSeason(m.stagione)&&(!dob||(m.data?m.data>=dob:m.stagione.slice(0,4)+"-07-01">=dob))}
function chooseStart(){
  const ss=allSeasons();
  setSeason(allMatches()[0]?.stagione||ss[0]);
}
function openBirth(){
  $("dob").max=today;$("dob").value=dob;
  $("birthError").hidden=true; $("startBirth").textContent=dob?"Aggiorna filtro":"Inizia";
  $("birth").showModal();
}
function applyBirth(date){
  if(date&&(!validDate(date)||date>today))return birthError("Controlla la data. Non può essere futura.");
  dob=date;
  if(uid){pushChanges()}else try{localStorage.setItem(birthKey,dob)}catch{notify("Filtro valido solo per questa sessione.")}
  $("birth").close();chooseStart();showTab("trasferte");
  window.scrollTo(0,0);
}
// Il pulsante funziona anche nelle anteprime che bloccano l'invio dei moduli.
function birthError(message){
  $("birthError").textContent=message;
  $("birthError").hidden=false;
}
function startBirth(){
  const value=$("dob").value;
  if(!value||!validDate(value))return birthError("Inserisci una data completa e valida.");
  applyBirth(value);
}
$("startBirth").addEventListener("click",startBirth);
$("dob").addEventListener("keydown",event=>{
  if(event.key==="Enter"){event.preventDefault();startBirth()}
});
$("dob").addEventListener("input",()=>{$("birthError").hidden=true});
$("skip").onclick=()=>applyBirth("");
$("editBirth").onclick=openBirth;
function allMatches(){return [...matches,...state.manual].filter(visibleMatch).sort((a,b)=>(a.data||"9999").localeCompare(b.data||"9999")||a.id_partita.localeCompare(b.id_partita))}
function answer(m){return state.answers[m.id_partita]?.risposta||""}
function note(m){return state.answers[m.id_partita]?.nota||""}
function matchStadium(m){
  if(m.id_stadio){const st=stadia.find(s=>s.id_stadio===m.id_stadio);if(st)return st}
  if(m.stadio_personale){const st=stadia.find(s=>(norm(s.nome)===norm(m.stadio_personale)||norm(s.nomi_precedenti)===norm(m.stadio_personale))&&(!m.citta||norm(s.citta)===norm(m.citta)));return st||{id_stadio:"personale:"+norm(m.stadio_personale)+"|"+norm(m.citta),nome:m.stadio_personale,citta:m.citta,regione:""}}
  // Solo un intervallo storico documentato e verificato può assegnare lo stadio.
  const valid=history.filter(h=>h.verificata==="si"&&norm(h.squadra)===norm(m.avversario)&&h.dal&&m.data>=h.dal&&(!h.al||m.data<=h.al));
  return valid.length===1?stadia.find(s=>s.id_stadio===valid[0].id_stadio):null;
}
function dateLabel(date){if(!date)return "Data da verificare";const d=new Date(date+"T12:00:00");return isNaN(d)?"Data da verificare":d.toLocaleDateString("it-IT",{day:"2-digit",month:"short",year:"numeric"})}
function seasonState(s){return seasons.find(x=>x.stagione===s)||{stato:"da_censire",note:"Archivio non ancora raccolto"}}
function setOptions(el,opts,selected){el.innerHTML=opts.map(([v,l])=>`<option value="${esc(v)}">${esc(l)}</option>`).join("");el.value=selected;if(el.value!==selected)el.selectedIndex=0}
function allSeasons(){return [...new Set([...seasons.map(x=>x.stagione),...allMatches().map(x=>x.stagione)])].filter(visibleSeason).sort((a,b)=>a.localeCompare(b))}
function sections(){document.querySelectorAll(".view").forEach(el=>el.hidden=el.id!==tab);document.querySelectorAll(".tab").forEach(el=>{el.classList.toggle("active",el.dataset.tab===tab);el.setAttribute("aria-selected",el.dataset.tab===tab?"true":"false")})}
function showTab(next){tab=next;sections();if(tab==="statistiche")renderStats();if(tab==="archivio")renderArchive();$("trasferte").hidden=tab!=="trasferte"}
function setSeason(s){season=s;$("competitionFilter").value="";$("answerFilter").value="";render()}
function ratio(x,y){return y?Math.round(x/y*100):0}
function counts(list){return {yes:list.filter(m=>answer(m)==="si").length,no:list.filter(m=>answer(m)==="no").length,maybe:list.filter(m=>answer(m)==="non_ricordo").length,answered:list.filter(m=>Object.hasOwn(answers,answer(m))).length}}
function render(){
  $("since").textContent=dob?"DAL "+dateLabel(dob).toUpperCase():"DAL 1970/71";
  $("editBirth").textContent=dob?"Modifica data di nascita":"Filtra per data di nascita";
  $("dataNotice").textContent="Archivio in costruzione · "+matches.filter(visibleMatch).length+" partite disponibili con il filtro attuale.";
  const all=allMatches(),cs=counts(all),attended=all.filter(m=>answer(m)==="si"),stCount=new Set(attended.map(m=>matchStadium(m)?.id_stadio).filter(Boolean)).size;
  $("heroTotal").textContent=cs.yes;$("heroStadiums").textContent=stCount;$("sideYes").textContent=cs.yes;$("sideNo").textContent=cs.no;$("sideMaybe").textContent=cs.maybe;
  $("sideAnswered").textContent=cs.answered+" / "+all.length;$("globalProgress").style.width=ratio(cs.answered,all.length)+"%";
  const ss=allSeasons();if(!ss.includes(season))season=ss[0];setOptions($("seasonSelect"),ss.map(s=>[s,s+(all.some(m=>m.stagione===s)?" · dati disponibili":" · da censire")]),season);
  $("prevSeason").disabled=ss.indexOf(season)===0;$("nextSeason").disabled=ss.indexOf(season)===ss.length-1;
  $("seasonTitle").textContent=season;
  const list=all.filter(m=>m.stagione===season),lc=counts(list);
  $("seasonProgressText").textContent=lc.answered+" su "+list.length+" partite disponibili";$("seasonProgressPct").textContent=ratio(lc.answered,list.length)+"%";$("seasonProgressBar").style.width=ratio(lc.answered,list.length)+"%";
  $("seasonStatus").textContent=dob?"Archivio parziale · Sono escluse le partite precedenti alla nascita.":seasonState(season).note;
  let cf=$("competitionFilter").value||"";setOptions($("competitionFilter"),[["","Tutte"],...[...new Set(list.map(m=>m.competizione))].sort().map(v=>[v,v])],cf);
  $("availableSeasons").innerHTML=ss.filter(s=>all.some(m=>m.stagione===s)).map(s=>{const sub=all.filter(m=>m.stagione===s);return `<button class="season-link" data-season="${esc(s)}"><b>${esc(s)}</b><span>${counts(sub).answered}/${sub.length} segnate · →</span></button>`}).join("");
  renderList();
  if(tab==="statistiche")renderStats();if(tab==="archivio")renderArchive();
}
function sources(m){const links=String(m.fonte||"").split(/\s*\|\s*/).filter(x=>/^https?:\/\//i.test(x));return links.length?links.map((x,i)=>`<a href="${esc(x)}" target="_blank" rel="noopener noreferrer">Fonte ${i+1} ↗</a>`).join(""):esc(m.fonte||"Fonte non inserita")}
function card(m){
  const st=matchStadium(m),current=answer(m),kind=m.ruolo==="casa_altrove"?"Gara in casa fuori Genova":m.ruolo==="neutro"?"Campo neutro":null,fixture=m.ruolo==="casa_altrove"?"Genoa – "+esc(m.avversario):esc(m.avversario)+" – <span>Genoa</span>";
  const venue=st?esc(st.nome)+(st.citta?" · "+esc(st.citta):""):(m.citta?esc(m.citta)+" · ":"")+'<span class="unknown">Stadio da verificare</span>';
  const buttons=Object.entries(answers).map(([v,label])=>`<button class="choice ${current===v?"selected":""}" data-answer="${v}" data-id="${esc(m.id_partita)}" data-value="${v}" aria-pressed="${current===v}">${label}</button>`).join("");
  return `<article class="match"><div class="match-top"><div class="match-meta"><span>${dateLabel(m.data)}</span><span class="competition">${esc(m.competizione)}</span>${m.turno?`<span>· ${esc(m.turno)}${/^\d+$/.test(m.turno)?"ª":""}</span>`:""}${kind?`<span>${esc(kind)}</span>`:""}</div>${m.risultato?`<span class="match-score">${esc(m.risultato)}</span>`:""}</div><h3 class="match-name">${fixture}</h3><div class="venue">${venue}</div><div class="choice-row">${buttons}</div><details class="match-detail"><summary>Ricordo e fonti ${m.verificata!=="si"?"· da verificare":""}</summary><label>Nota personale<input value="${esc(note(m))}" maxlength="1000" data-note="${esc(m.id_partita)}" placeholder="Un ricordo di quel giorno…"></label><p>${m.manual?"Partita inserita da te. ":m.verificata==="si"?"Scheda incrociata con le fonti indicate. ":"Scheda ancora da verificare. "}${esc(m.note||"")}</p><div class="source-links">${sources(m)}</div>${m.manual?`<button class="secondary" style="margin-top:10px" data-delete="${esc(m.id_partita)}">Rimuovi partita personale</button>`:""}</details></article>`
}
function renderList(){
  const base=allMatches().filter(m=>m.stagione===season),cf=$("competitionFilter").value,af=$("answerFilter").value;
  const list=base.filter(m=>(!cf||m.competizione===cf)&&(!af||(af==="empty"?!answer(m):answer(m)===af)));
  $("listCount").textContent=list.length+" partite"+(list.length!==base.length?" filtrate":"");
  $("matchList").innerHTML=list.length?list.map(card).join(""):`<div class="empty"><h3>${base.length?"Nessun risultato":"Stagione da censire"}</h3><p>${base.length?"Modifica i filtri.":"Le partite verranno aggiunte dopo la verifica delle fonti. Puoi già inserire un ricordo manualmente."}</p></div>`;
}
function frequencies(arr,key){const map=new Map();arr.forEach(m=>{const k=key(m);if(k)map.set(k,(map.get(k)||0)+1)});return [...map].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0],"it"))}
function barRows(rows){if(!rows.length)return '<p class="muted small">Nessun dato ancora disponibile.</p>';let max=Math.max(...rows.map(r=>r[1]),1);return rows.map(([k,v])=>`<div class="bar-row"><span>${esc(k)}</span><span class="bar"><i style="width:${v/max*100}%"></i></span><strong>${v}</strong></div>`).join("")}
function kpi(n,l){return `<div class="stat-kpi"><b>${esc(n)}</b><span>${esc(l)}</span></div>`}
function statpanel(t,body){return `<section class="panel stat-panel"><h2>${esc(t)}</h2>${body}</section>`}
function record(t,v){return `<div class="record-row"><span class="muted">${esc(t)}</span><b>${esc(v)}</b></div>`}
function renderStats(){
  const all=allMatches(),yes=all.filter(m=>answer(m)==="si"),cs=counts(all);
  const city=m=>matchStadium(m)?.citta||m.citta,region=m=>matchStadium(m)?.regione,stadiumRows=frequencies(yes,m=>matchStadium(m)?.id_stadio),stadiumNames=stadiumRows.map(([id,n])=>[matchStadium(yes.find(m=>matchStadium(m)?.id_stadio===id))?.nome||id,n]);
  const cities=frequencies(yes,city),regions=frequencies(yes,region),byYear=frequencies(yes,m=>m.stagione);
  const dist= yes.map(m=>{const st=matchStadium(m);if(norm(st?.citta||m.citta)==="genova")return 0;const km=st?.km_strada_solo_andata;return km!==undefined&&km!==""&&Number.isFinite(Number(km))&&Number(km)>=0 ?2*Number(km):null});
  const known=dist.filter(d=>d!==null),km=known.length?Math.round(known.reduce((a,b)=>a+b,0)).toLocaleString("it-IT"):"—";
  const dateKnown=yes.filter(m=>m.data),recordLabel=m=>m?m.avversario+" · "+dateLabel(m.data):"—";
  const longest=known.length?yes[dist.indexOf(Math.max(...known))]:null;
  const best=byYear.length?byYear[0][0]+" · "+byYear[0][1]:"—";
  $("stats").innerHTML=`<div class="stats-intro"><h2>Le mie trasferte</h2><p class="muted">Statistiche delle partite segnate “C'ero”. Per ora l'archivio è parziale.</p></div><div class="stats-kpis">${kpi(yes.length,"Trasferte fatte")}${kpi(stadiumRows.length,"Stadi identificati")}${kpi(cities.length,"Città documentate")}${kpi(km,"Km A/R documentati o stimati")}</div><div class="stats-grid">${statpanel("Trasferte per stagione",barRows(byYear.slice().sort((a,b)=>a[0].localeCompare(b[0]))))}${statpanel("Stadi più visitati",barRows(stadiumNames)+'<p class="small muted">'+(yes.length-yes.filter(m=>matchStadium(m)).length)+' presenze con stadio non identificato.</p>')}${statpanel("Città più visitate",barRows(cities))}${statpanel("Regioni più visitate",barRows(regions))}${statpanel("Competizioni",barRows(frequencies(yes,m=>m.competizione)))}${statpanel("I tuoi record",record("Prima trasferta",recordLabel(dateKnown[0]))+record("Ultima trasferta",recordLabel(dateKnown.at(-1)))+record("Stagione più seguita",best)+record("Trasferta più lontana",longest?recordLabel(longest):"Distanze da censire")+'<p class="small muted">Le serie consecutive saranno calcolabili quando l’archivio sarà completo.</p>')}${statpanel("Mappa e distanze",'<p class="muted">La mappa arriverà con le coordinate verificate degli stadi. Le distanze stradali non vengono inventate: saranno conteggiate solo per gli itinerari documentati, inclusi i traghetti quando pertinenti.</p><p class="small muted" style="margin-top:10px">Distanza disponibile: '+known.length+' su '+yes.length+' presenze.</p>')}${statpanel("Partecipazione",'<p class="muted">Tra le partite con risposta certa, hai seguito il <strong>'+ (cs.yes+cs.no?ratio(cs.yes,cs.yes+cs.no)+"%":"—")+'</strong>. Il denominatore esclude le risposte “Non ricordo” e le partite non ancora segnate.</p>')}</div>`;
}
function renderArchive(){
  const all=allMatches();$("archiveStats").innerHTML=record("Stagioni con dati",new Set(all.map(m=>m.stagione)).size+" / "+allSeasons().length)+record("Partite catalogate",matches.filter(visibleMatch).length)+record("Schede da verificare",matches.filter(visibleMatch).filter(m=>m.verificata!=="si").length)+record("Partite personali",state.manual.filter(visibleMatch).length)+record("Stadi identificati",new Set(all.map(m=>matchStadium(m)?.id_stadio).filter(Boolean)).size);
  $("storageStatus").textContent=uid?$("sync").textContent:storageOK?"Salvataggio locale attivo.":"Attenzione: esporta il backup prima di chiudere; salvataggio locale non disponibile.";
}
function openAdd(){
  $("addForm").reset();$("addForm").elements.data.min=dob||"1970-07-01";setOptions($("formSeason"),allSeasons().map(s=>[s,s]),season);$("formError").textContent="";
  $("stadiumOptions").innerHTML=stadia.map(s=>`<option value="${esc(s.nome)}">${esc(s.citta)}</option>`).join("");
  $("addDialog").showModal();
}
function closeAdd(){$("addDialog").close()}
function validDate(s){if(!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;const d=new Date(s+"T12:00:00Z");return !isNaN(d)&&d.toISOString().slice(0,10)===s}
function checkManual(m){const y=Number(m.stagione?.slice(0,4));return /^\d{4}\/\d{2}$/.test(m.stagione||"")&&y>=1970&&m.stagione===y+"/"+String((y+1)%100).padStart(2,"0")&&["ufficiale","amichevole"].includes(m.tipo)&&["trasferta","neutro","casa_altrove"].includes(m.ruolo)&&validDate(m.data)&&m.data>=y+"-07-01"&&m.data<=(y+1)+"-06-30"&&!(y<2010&&m.tipo==="amichevole")&&!!String(m.avversario||"").trim()&&!!String(m.competizione||"").trim()}
$("addForm").addEventListener("submit",e=>{
  e.preventDefault();const m=Object.fromEntries(new FormData(e.target));Object.keys(m).forEach(k=>m[k]=m[k].trim());
  if(!visibleMatch(m)){$("formError").textContent="La partita precede la tua nascita.";return}
  if(!checkManual(m)){$("formError").textContent="La data deve ricadere nella stagione scelta (luglio–giugno). Le amichevoli sono ammesse dal 2010/11.";return}
  if(allMatches().some(x=>x.data===m.data&&norm(x.avversario)===norm(m.avversario))){$("formError").textContent="Una partita con lo stesso avversario e la stessa data è già presente.";return}
  if(m.ruolo==="casa_altrove"&&norm(m.citta)==="genova"){$("formError").textContent="Per una gara in casa fuori Genova, la città non può essere Genova.";return}
  m.id_partita="utente-"+(globalThis.crypto?.randomUUID?.()||Date.now()+"-"+Math.random().toString(36).slice(2));m.id_stadio="";m.turno="";m.verificata="no";m.manual=true;
  const st=matchStadium(m);if(st&&stadia.some(s=>s.id_stadio===st.id_stadio))m.id_stadio=st.id_stadio;
  state.manual.push(m);saveState();closeAdd();setSeason(m.stagione);showTab("trasferte");notify("Partita aggiunta.");
});
function exportBackup(){
  const blob=new Blob([JSON.stringify({formato:"trasferte-genoa",versione:1,esportato_il:new Date().toISOString(),risposte:state.answers,partite_personali:state.manual},null,2)],{type:"application/json"});
  const link=document.createElement("a");const url=URL.createObjectURL(blob);link.href=url;link.download="trasferte-genoa-backup-"+new Date().toISOString().slice(0,10)+".json";link.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
  notify("Backup esportato.");
}
function validateBackup(b){
  if(!b||b.formato!=="trasferte-genoa"||b.versione!==1||!b.risposte||typeof b.risposte!=="object"||Array.isArray(b.risposte)||!Array.isArray(b.partite_personali))throw Error("Formato non riconosciuto.");
  const cleanAnswers=Object.create(null),manual=[];
  for(const [id,r] of Object.entries(b.risposte)){if(!/^[a-zA-Z0-9-]{1,120}$/.test(id)||!r||typeof r!=="object"||!["",...Object.keys(answers)].includes(r.risposta??"")||typeof(r.nota??"")!=="string")throw Error("Risposte non valide.");cleanAnswers[id]={risposta:r.risposta||"",nota:(r.nota||"").slice(0,1000)}}
  const keys=["id_partita","stagione","data","avversario","competizione","tipo","ruolo","citta","stadio_personale","risultato","fonte","id_stadio","turno","note"];
  for(const item of b.partite_personali){if(!item||typeof item!=="object"||!/^utente-[a-zA-Z0-9-]{1,100}$/.test(item.id_partita||"")||!checkManual(item)||manual.some(x=>x.id_partita===item.id_partita))throw Error("Partite personali non valide.");let m={};keys.forEach(k=>m[k]=String(item[k]??"").slice(0,1000));m.manual=true;m.verificata="no";manual.push(m)}
  return {answers:cleanAnswers,manual}
}
$("importInput").addEventListener("change",async e=>{
  const file=e.target.files[0];if(!file)return;
  try{if(file.size>5_000_000)throw Error("File troppo grande.");const incoming=validateBackup(JSON.parse(await file.text()));if(!confirm("Importare il backup? I dati esistenti saranno uniti; in caso di conflitto prevalgono le risposte importate."))return;
    const merged=new Map([...state.manual,...incoming.manual].map(m=>[m.id_partita,m]));state={answers:{...state.answers,...incoming.answers},manual:[...merged.values()]};saveState();render();notify("Backup caricato.");
  }catch(err){notify("Importazione non riuscita: "+err.message)}finally{e.target.value=""}
});
$("seasonSelect").addEventListener("change",e=>setSeason(e.target.value));
$("prevSeason").onclick=()=>{const a=allSeasons(),i=a.indexOf(season);if(i>0)setSeason(a[i-1])};
$("nextSeason").onclick=()=>{const a=allSeasons(),i=a.indexOf(season);if(i<a.length-1)setSeason(a[i+1])};
$("competitionFilter").onchange=renderList;$("answerFilter").onchange=renderList;
$("addBtn").onclick=openAdd;$("closeDialog").onclick=closeAdd;$("cancelDialog").onclick=closeAdd;$("backupTop").onclick=()=>showTab("archivio");$("exportBtn").onclick=exportBackup;
document.addEventListener("click",e=>{
  const b=e.target.closest("button");if(!b)return;
  if(b.dataset.tab){showTab(b.dataset.tab);window.scrollTo({top:0,behavior:"smooth"});return}
  if(b.dataset.season){setSeason(b.dataset.season);window.scrollTo({top:0,behavior:"smooth"});return}
  if(b.dataset.answer){
    const id=b.dataset.id,old=state.answers[id]||{risposta:"",nota:""};state.answers[id]={...old,risposta:old.risposta===b.dataset.answer?"":b.dataset.answer};saveState();render();return
  }
  if(b.dataset.delete&&confirm("Rimuovere questa partita personale e la relativa risposta?")){state.manual=state.manual.filter(m=>m.id_partita!==b.dataset.delete);delete state.answers[b.dataset.delete];saveState();render();notify("Partita rimossa.")}
});
document.addEventListener("change",e=>{if(e.target.dataset.note){const id=e.target.dataset.note;state.answers[id]={...(state.answers[id]||{risposta:""}),nota:e.target.value.trim()};saveState();if(!uid)notify("Ricordo salvato.")}});
const projectUrl="https://qzfwbkoyczhnxcfaqvhv.supabase.co", publicKey="sb_publishable_hpsitx-2_31WQvlnDXhZHg_-BXn4F6h";
// La sessione vive solo nella pagina. Il profilo di un ospite non viene caricato in un account.
let uid="",signup=false,dirty=false,busy=false,last,profile={},ready=false;
function statusLine(message,bad=false){
  $("sync").textContent=message;$("sync").classList.toggle("bad",bad);
  $("retry").hidden=!bad;$("storageStatus").textContent=message;
}
function message(text,bad=false){$("authMsg").textContent=text;$("authMsg").classList.toggle("bad",bad);if(bad)$("authMsg").scrollIntoView({block:"nearest"})}
function mode(create){
  $("first").required=create;
  signup=create;$("personal").hidden=!create;
  $("enter").textContent=create?"Crea account":"Accedi";
  $("loginMode").classList.toggle("active",!create);$("signupMode").classList.toggle("active",create);
  $("pwd").autocomplete=create?"new-password":"current-password";
  message(create?"Usa almeno 8 caratteri. Profilo, data e ricordi saranno salvati su Supabase.":"Usa le credenziali del sito. Al termine della sessione dovrai accedere di nuovo.");
}
$("loginMode").onclick=()=>mode(false);$("signupMode").onclick=()=>mode(true);
$("born").max=today;
// Accesso diretto alle API del progetto. I token restano in memoria.
let session=null,refreshing=null;
async function request(path,method="GET",body,token,prefer){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),18000);
 try{
  const headers={apikey:publicKey,"Content-Type":"application/json"};
  if(token)headers.Authorization="Bearer "+token;
  if(prefer)headers.Prefer=prefer;
  const response=await fetch(projectUrl+path,{method,headers,body:JSON.stringify(body),signal:controller.signal});
  const raw=await response.text(),data=raw?JSON.parse(raw):null;
  if(!response.ok)throw Object.assign(new Error(data?.msg||data?.message||data?.error_description||"Errore "+response.status),{code:data?.error_code||data?.code||response.status});
  return data;
 }finally{clearTimeout(timer)}
}
function remember(data){
 session={token:data.access_token,refresh:data.refresh_token,until:Date.now()+1000*(data.expires_in||3600)};
}
async function rest(path,method,body,prefer){
 if(session.until<Date.now()+60000){
  refreshing??=request("/auth/v1/token?grant_type=refresh_token","POST",{refresh_token:session.refresh}).then(remember).finally(()=>refreshing=null);
  await refreshing;
 }
 return request("/rest/v1/"+path,method,body,session.token,prefer);
}
async function rows(table,user){
 const out=[];
 for(let offset=0;;offset+=500){
  const part=await rest(table+"?utente_id=eq."+encodeURIComponent(user)+"&order=id_partita&limit=500&offset="+offset);
  out.push(...part);if(part.length<500)return out;
 }
}
function snapshot(){return JSON.parse(JSON.stringify({dob,...state}))}
function showApp(name){
  $("gate").hidden=true;document.querySelector("main").hidden=false;$("backupTop").hidden=false;
  $("identity").textContent=name;$("where").textContent=uid?"Il filtro viene salvato nel tuo profilo.":"La data resta in questo browser.";
  $("backupHint").textContent=uid?"Il file contiene risposte, note e gare personali. Conservalo in un luogo privato.":"Salvataggio solo in questo browser.";
  chooseStart();sections();window.scrollTo(0,0);
}
async function enter(){
  if(!ready||$("enter").disabled)return;
  const email=$("mail").value.trim(),password=$("pwd").value,create=signup;
  const info={nome:$("first").value.trim(),username:$("nickname").value.trim(),data_nascita:$("born").value};
  if(!email||!$("mail").checkValidity()||!password)return message("Inserisci email e password valide.",true);
  if(create&&(!info.nome||!info.username||!validDate(info.data_nascita)||info.data_nascita>today||password.length<8))return message("Controlla nome, nome utente, data di nascita e password di almeno 8 caratteri.",true);
  session=null;
  const controls=document.querySelectorAll("#gate button,#gate input");controls.forEach(b=>b.disabled=true);
  message("Connessione in corso…");
  try{
    const data=await request(create?"/auth/v1/signup":"/auth/v1/token?grant_type=password","POST",create?{email,password,data:info}:{email,password});
    const auth={session:data.access_token,user:data.user||data};
    if(auth.session)remember(data);
    $("pwd").value="";
    if(!auth.session){mode(false);message("Controlla la posta per confermare l’indirizzo, poi torna qui e accedi. Se sei già registrato, prova ad accedere.");return}
    const user=auth.user.id;
    let [pr,answersOnline,games]=await Promise.all([rest("profili?utente_id=eq."+user).then(list=>list[0]),rows("risposte",user),rows("partite_personali",user)]);
    if(!pr){
      const meta=auth.user.user_metadata||{};
      pr=await rest("profili","POST",{utente_id:user,nome:meta.nome||null,username:meta.username||null,data_nascita:validDate(meta.data_nascita)?meta.data_nascita:null}, "return=representation").then(list=>list[0]);
    }
    const restored=validateBackup({formato:"trasferte-genoa",versione:1,risposte:Object.fromEntries(answersOnline.map(r=>[r.id_partita,{risposta:r.risposta||"",nota:r.nota||""}])),partite_personali:games.map(g=>g.dati)});
    profile=pr;state=restored;dob=pr.data_nascita||"";uid=user;last=snapshot();
    statusLine("Sincronizzato");showApp(pr.nome||pr.username||email);
  }catch(err){
    if(err.name==="AbortError"||err.name==="TypeError")return message("Connessione a Supabase non riuscita. Ricarica la pagina e controlla lo stato del servizio di accesso.",true);
    const codes={invalid_credentials:"Email o password errata.",email_not_confirmed:"Conferma l’indirizzo email prima di accedere.",over_email_send_rate_limit:"Limite di invio raggiunto. Riprova più tardi.",email_address_not_authorized:"Invio email non autorizzato per questo indirizzo. Serve configurare il servizio email.",user_already_exists:"Account già registrato. Accedi con la tua password."};
    message(codes[err.code]||((session?"Profilo non caricato":create?"Registrazione non completata":"Accesso non completato")+" ("+(err.code||"API")+") — "+String(err.message||"").slice(0,140)),true);
  }finally{controls.forEach(b=>b.disabled=false)}
}
$("enter").onclick=enter;$("pwd").onkeydown=e=>{if(e.key==="Enter")enter()};
$("guest").onclick=()=>{
  if(!ready)return;
  loadState();let saved=null;try{saved=localStorage.getItem(birthKey)}catch{}
  dob=saved&&validDate(saved)&&saved<=today?saved:"";
  statusLine(storageOK?"Solo su questo dispositivo":"Esporta prima di chiudere");showApp("Ospite");if(saved===null)openBirth();
};
// Invia solo le righe modificate, in ordine. Un errore mantiene le modifiche in memoria.
function different(a,b){return JSON.stringify(a)!==JSON.stringify(b)}
async function delta(a,b){
  if(a.dob!==b.dob)await rest("profili?utente_id=eq."+uid,"PATCH",{data_nascita:b.dob||null},"return=representation").then(r=>{if(!r.length)throw Error("Profilo non aggiornato")});
  const before=Object.fromEntries(a.manual.map(m=>[m.id_partita,m])),after=Object.fromEntries(b.manual.map(m=>[m.id_partita,m]));
  for(const [table,old,current] of [["partite_personali",before,after],["risposte",a.answers,b.answers]]){
    const changes=Object.keys(current).filter(id=>different(old[id],current[id])).map(id=>({utente_id:uid,id_partita:id,...(table==="risposte"?{risposta:current[id].risposta||"",nota:current[id].nota||""}:{dati:current[id]})}));
    for(let i=0;i<changes.length;i+=100)await rest(table+"?on_conflict=utente_id,id_partita","POST",changes.slice(i,i+100),"resolution=merge-duplicates");
    for(const id of Object.keys(old))if(!Object.hasOwn(current,id))await rest(table+"?utente_id=eq."+uid+"&id_partita=eq."+encodeURIComponent(id),"DELETE");
  }
}
async function pushChanges(){
  if(!uid)return;dirty=true;if(busy)return;busy=true;statusLine("Salvataggio…");
  try{
    while(dirty){dirty=false;const next=snapshot();await delta(last,next);last=next}
    statusLine("Salvato online");
  }catch{dirty=true;statusLine("Modifiche in memoria. Riprova o esporta prima di uscire.",true)}
  finally{busy=false}
}
$("retry").onclick=pushChanges;
window.addEventListener("online",()=>{if(dirty)pushChanges()});
window.addEventListener("beforeunload",e=>{if(dirty||busy){e.preventDefault();e.returnValue=""}});
$("leave").onclick=async()=>{
  if(dirty||busy)return notify("Attendi il salvataggio o riprova prima di uscire.");
  if(uid){try{await request("/auth/v1/logout?scope=local","POST",undefined,session.token)}catch{}}
  location.reload();
};
(async()=>{
  try{
    [matches,stadia,history,seasons]=await Promise.all(["partite.csv","stadi.csv","stadi_squadre.csv","stagioni.csv"].map(loadCSV));
    ready=true;$("guest").disabled=false;$("enter").disabled=false;
  }catch{message("Archivio non disponibile. Apri l’HTML autonomo oppure usa un server locale.",true)}
})();

// Verifica la stessa connessione usata per la registrazione senza trasmettere credenziali.
request("/auth/v1/settings").then(config=>{
 $("health").textContent=config.disable_signup||config.external?.email===false?"Registrazione email disattivata.":"Servizio di accesso disponibile";
}).catch(error=>{
 $("health").textContent="Accesso online non disponibile ("+(error.code||error.name)+"). Puoi continuare come ospite.";
});
