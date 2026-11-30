(function(){'use strict';const URL='https://ksvjraqitxouwiabecai.supabase.co';
// Keep the real public anon key in one existing source of truth when deployed.
const FALLBACK='eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImtzdmpyYXFpdHhvdXdpYWJlY2FpIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzI3ODcwMjMsImV4cCI6MjA4ODM2MzAyM30.Eh3qk4tATM40hoYxdErAllLEo1y8KNt4BSCET_fAgT8';
// Audit du 30/11/2026 : 16 visiteurs sur 30 jours (surtout /en/) ont vu la page casser ici
// ("Cannot read properties of undefined (reading 'createClient')") quand la librairie de connexion
// n'a pas pu se charger (bloqueur, reseau filtre). Le build la sert maintenant depuis iashark.com
// (scripts/build-public.js) ; si elle manque quand meme, on le dit au lieu de casser en silence.
if(!window.supabase||typeof window.supabase.createClient!=='function'){
  try{console.warn('[app-client] librairie de connexion absente');}catch(_e){}
  const TXT={fr:['La connexion au site n’a pas pu se charger. Recharge la page ; si cela continue, désactive ton bloqueur de publicité pour iashark.com.','Recharger'],en:['The sign-in service could not load. Reload the page; if it keeps happening, turn off your ad blocker for iashark.com.','Reload'],es:['No se pudo cargar la conexión al sitio. Recarga la página; si sigue igual, desactiva tu bloqueador de anuncios para iashark.com.','Recargar'],pt:['A ligação ao site não carregou. Recarrega a página; se continuar, desativa o bloqueador de anúncios para iashark.com.','Recarregar'],de:['Die Verbindung zum Dienst konnte nicht geladen werden. Lade die Seite neu; wenn es bleibt, deaktiviere den Werbeblocker für iashark.com.','Neu laden'],it:['Il collegamento al sito non si è caricato. Ricarica la pagina; se continua, disattiva il blocco pubblicità per iashark.com.','Ricarica']};
  const lg=String(document.documentElement.lang||'fr').slice(0,2).toLowerCase(),tx=TXT[lg]||TXT.en;
  const montrer=function(){
    if(document.getElementById('iasharkPanneConnexion'))return;
    const d=document.createElement('div');d.id='iasharkPanneConnexion';d.setAttribute('role','alert');
    d.style.cssText='position:fixed;left:12px;right:12px;bottom:12px;z-index:2147483000;background:#0b1e2c;color:#f4f7fa;border:1px solid #16d6f4;border-radius:12px;padding:12px 14px;font:600 14px/1.4 system-ui,sans-serif;display:flex;gap:12px;align-items:center;justify-content:space-between';
    const sp=document.createElement('span');sp.textContent=tx[0];
    const b=document.createElement('button');b.type='button';b.textContent=tx[1];b.style.cssText='flex:none;white-space:nowrap;min-height:44px;min-width:44px;padding:0 14px;border-radius:9px;border:0;background:#16d6f4;color:#04121a;font:700 14px system-ui,sans-serif;cursor:pointer';
    b.onclick=function(){location.reload();};
    d.appendChild(sp);d.appendChild(b);(document.body||document.documentElement).appendChild(d);
  };
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',montrer);else montrer();
  return;
}
const client=window.supabase.createClient(URL,FALLBACK);window.IasharkApp={supabase:client,url:URL,key:FALLBACK,async context(){const s=await client.auth.getSession(),session=s.data&&s.data.session;if(!session)return{session:null,user:null,profile:null,isPro:false,isAdmin:false};const q=await client.from('users').select('email,plan,role,capital,created_at').eq('id',session.user.id).maybeSingle();const p=q.data||{};return{session,user:session.user,profile:p,isAdmin:p.role==='admin',isPro:p.plan==='pro'||p.plan==='famille'||p.role==='admin'}}};})();
