import { useEffect, useState, useRef, type FormEvent } from "react";

type Product = {sku:string;name:string;brand:string;price:number;remaining:number;photoUrl:string;youtubeId:string;details:string;usage:string};
const money = (n:number) => new Intl.NumberFormat("fr-CI").format(n)+" F CFA";
export default function StockBoutique() {
 const [products,setProducts]=useState<Product[]>([]);
 const [whatsapp,setWhatsApp]=useState("");
 const [enabled,setEnabled]=useState(false);
 const [deliveryFee,setDeliveryFee]=useState(1000);
 const [offer,setOffer]=useState<{startsAt:number;expiresAt:number;active:boolean;expired:boolean;serverNow:number}|null>(null);
 const [seconds,setSeconds]=useState(0);
 const [welcome,setWelcome]=useState(false);
 const welcomed=useRef(false);
 const [query,setQuery]=useState("");
 const [selection,setSelection]=useState<Record<string,number>>({});
 const [status,setStatus]=useState("Chargement du catalogue…");
 const [result,setResult]=useState<{reference:string;subtotal:number;deliveryFee:number|null;total:number|null;summary:string}>();
 const [pending,setPending]=useState(false);
 const [key,setKey]=useState("");
 const [video,setVideo]=useState("");
 const [photo,setPhoto]=useState<Product|null>(null);
 const photoDialog=useRef<HTMLDialogElement>(null);
 useEffect(()=>{
   const dialog=photoDialog.current;
   if (photo && dialog && !dialog.open) dialog.showModal();
 },[photo]);
 const [locked,setLocked]=useState(false);
 async function load() {
   try { const res=await fetch("/api/boutique/catalogue"); if(!res.ok) throw new Error();
     const data=await res.json(); setProducts(data.products); setWhatsApp(data.whatsapp||""); setEnabled(data.checkoutEnabled===true); setOffer(data.offer??null); setDeliveryFee(data.delivery.fee); setStatus("");
   } catch { setStatus("Le catalogue ne répond pas. Réessayez dans un instant."); }
 }
 useEffect(()=>{void load();},[]);
 useEffect(()=>{
   if(!offer||offer.expired)return;
   const nextAt=offer.active?offer.expiresAt:offer.startsAt;
   const refresh=window.setTimeout(()=>{void load();},Math.max(0,nextAt-offer.serverNow)+100);
   return ()=>window.clearTimeout(refresh);
 },[offer]);
 useEffect(()=>{
   if(!offer?.active||offer.expired){setWelcome(false);return;}
   const id=String(offer.expiresAt), key="skindiag-boutique-welcome-v1";
   if(welcomed.current)return;
   try{if(localStorage.getItem(key)===id)return;localStorage.setItem(key,id);}catch{}
   welcomed.current=true;
   const now=Date.now();
   const update=()=>setSeconds(Math.max(0,Math.ceil((offer.expiresAt-offer.serverNow-(Date.now()-now))/1000)));
   update();
   setWelcome(true);
   const tick=window.setInterval(update,1000);
   const hide=window.setTimeout(()=>{setWelcome(false);window.clearInterval(tick);},6000);
   return ()=>{window.clearInterval(tick);window.clearTimeout(hide);};
 },[offer?.expiresAt,offer?.active,offer?.expired]);
 const countdown=[Math.floor(seconds/3600),Math.floor(seconds%3600/60),seconds%60].map(i=>String(i).padStart(2,"0")).join(":");
 const items=products.flatMap(p=>selection[p.sku]>0?[{sku:p.sku,quantity:selection[p.sku],p}]:[]);
 const subtotal=items.reduce((s,item)=>s+item.quantity*item.p.price,0);
 function change(p:Product,delta:number) {
   setSelection({...selection,[p.sku]:Math.min(10,p.remaining,Math.max(0,(selection[p.sku]||0)+delta))}); setKey("");
 }
 async function submit(e:FormEvent<HTMLFormElement>) {
   e.preventDefault(); if(pending || !items.length || !enabled || result) return;
   const requestKey=key||crypto.randomUUID(); setKey(requestKey); setPending(true); setLocked(true); setStatus("");
   const form = new FormData(e.currentTarget);
   try {
     const res=await fetch("/api/boutique/order",{method:"POST",headers:{"Content-Type":"application/json"},
       body:JSON.stringify({requestKey, expectedSubtotal:subtotal, expectedTotal:subtotal+deliveryFee, deliveryAbidjan:form.get("deliveryAbidjan")==="on", name:form.get("name"), phone:form.get("phone"), commune:form.get("commune"),items:items.map(({sku,quantity})=>({sku,quantity}))})});
     const data=await res.json();
     if(!res.ok){ if(res.status<500) {setLocked(false);setKey("");} if(data.code==="PRICE_REVIEW_REQUIRED") await load(); throw new Error(data.message||"Commande non confirmée. Réessayez sans modifier le panier."); }
     if(!data.reference) throw new Error("Commande non confirmée. Réessayez sans modifier le panier.");
     setResult({reference:data.reference,subtotal:data.subtotal,deliveryFee:data.deliveryFee,total:data.total,summary:items.map(i=>i.quantity+" × "+i.p.name).join("\n")}); setSelection({});
   } catch (err) {setStatus(err instanceof Error ? err.message : "Commande non confirmée. Réessayez.");}
   finally{setPending(false);}
 }
 const shown=products.filter(p=> (p.name+" "+p.brand).toLowerCase().includes(query.trim().toLowerCase()));
 return <main className="min-h-screen bg-[#faf5f3] text-[#291822]">
   <header className="bg-[#2b1025] text-white"><div className="mx-auto max-w-6xl px-5 py-9">
     <p className="text-sm font-semibold tracking-widest text-pink-200">SKINDIAG BOUTIQUE · ABIDJAN</p>
     <h1 className="mt-3 text-4xl font-bold">Les soins, bien choisis.</h1>
     <p className="mt-3 max-w-lg text-pink-100">Découvrez chaque soin, comparez les formats, et préparez votre commande en quelques clics.</p>
     <a href="#panier" className="mt-5 inline-block rounded-full bg-white px-5 py-2 font-semibold text-[#2b1025]">Voir mon panier</a>
   </div></header>
   <div className="mx-auto max-w-6xl space-y-7 px-5 py-6">
     <label className="block font-medium">Rechercher un produit ou une marque
       <input className="mt-2 w-full rounded-xl border bg-white px-4 py-3" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Ex. Anua, Celimax, Medicube" />
     </label>
     <p role="status">{status}</p>
     {!status && !shown.length && <p>Aucun produit affiché pour le moment.</p>}
     <section aria-label="Produits" className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
     {shown.map(p=><article key={p.sku} className="overflow-hidden rounded-2xl border border-pink-100 bg-white shadow-sm">
       {p.photoUrl && /^https:\/\/|^\/boutique\//.test(p.photoUrl) && <button type="button" className="block w-full cursor-zoom-in" aria-label={"Agrandir la photo : "+p.name} onClick={()=>setPhoto(p)}><img loading="lazy" className="aspect-square w-full object-contain p-4" src={p.photoUrl} alt={p.name}/></button>}
       <div className="space-y-3 p-5"><p className="text-xs font-semibold uppercase tracking-wider text-[#85154d]">{p.brand}</p>
         <h2 className="text-xl font-bold">{p.name}</h2><p className="text-lg font-semibold">{money(p.price)}</p>
         <details><summary className="cursor-pointer font-semibold">À quoi sert ce soin ?</summary>
           <p className="mt-2">{p.details || "Fiche détaillée à venir."}</p>
           {p.usage && <p className="mt-2"><strong>Utilisation :</strong> {p.usage}</p>}
         </details>
         {/^[\w-]{11}$/.test(p.youtubeId) && <div>
           {video===p.sku ? <><iframe className="aspect-video w-full rounded-lg" title={"Vidéo : "+p.name} src={"https://www.youtube-nocookie.com/embed/"+p.youtubeId} allowFullScreen/>
             <a className="underline" href={"https://www.youtube.com/watch?v="+p.youtubeId} target="_blank" rel="noopener noreferrer">Voir sur YouTube</a></> :
             <button type="button" className="underline" onClick={()=>setVideo(p.sku)}>Voir la vidéo</button>}
         </div>}
         <button type="button" disabled={!enabled || !p.remaining || !!result || locked || (selection[p.sku]||0)>=Math.min(p.remaining,10)}
           onClick={()=>change(p,1)} className="w-full rounded-xl bg-[#85154d] px-4 py-3 font-semibold text-white disabled:opacity-50">
           {!p.remaining ? "Épuisé" : "Ajouter au panier"+(selection[p.sku]?" ("+selection[p.sku]+")":"")}
         </button>
       </div></article>)}
     </section>
     <dialog ref={photoDialog} aria-label={photo ? "Photo : "+photo.name : "Photo du produit"} onClose={()=>setPhoto(null)}
       className="m-auto w-[92vw] max-w-3xl rounded-2xl bg-white p-4 text-[#291822] backdrop:bg-black/70">
       <form method="dialog" className="flex justify-end"><button autoFocus className="rounded-lg px-3 py-2 font-semibold">Fermer</button></form>
       {photo && <figure><img className="mx-auto max-h-[70vh] w-full object-contain" src={photo.photoUrl} alt={photo.name}/><figcaption className="mt-2 text-center">{photo.name}</figcaption></figure>}
     </dialog>
     <section id="panier" className="space-y-4 rounded-2xl border border-pink-100 bg-white p-5">
       <h2 className="text-2xl font-bold">Mon panier</h2>
       {!enabled && !result && <p>Les commandes ne sont pas ouvertes pour le moment.</p>}
       {result ? <div role="status" className="space-y-3">
         <p><strong>Réservation enregistrée : {result.reference}</strong></p><p>Le vendeur n’a pas encore reçu ton message. Ouvre WhatsApp puis appuie sur <strong>Envoyer</strong> pour lui transmettre la commande.</p><p>Produits : {money(result.subtotal)}.</p>{result.total!==null && result.deliveryFee!==null && <p>Livraison Abidjan : {money(result.deliveryFee)} · <strong>Total : {money(result.total)}</strong></p>}<p>Horaire de livraison et règlement à convenir avec le vendeur.</p>
         {whatsapp && <a className="inline-block rounded-xl bg-green-800 px-4 py-3 font-semibold text-white" target="_blank" rel="noopener noreferrer"
           href={"https://wa.me/"+whatsapp+"?text="+encodeURIComponent("Bonjour SkinDiag Boutique, j’ai passé la commande "+result.reference+" :\n"+result.summary+"\nProduits : "+money(result.subtotal)+(result.total!==null && result.deliveryFee!==null?"\nLivraison Abidjan : "+money(result.deliveryFee)+"\nTotal : "+money(result.total):"")+"\nPouvez-vous confirmer le créneau de livraison ?")}>Ouvrir WhatsApp avec ma commande</a>}
       </div> : items.length ? <>
         <ul className="space-y-2">{items.map(({sku,p,quantity})=><li key={sku} className="flex flex-wrap justify-between gap-2"><span>{p.name} × {quantity}</span><button disabled={locked} onClick={()=>change(p,-1)} className="underline">Retirer une unité</button></li>)}</ul>
         <div className="space-y-1"><p>Produits : {money(subtotal)}</p><p>Livraison à Abidjan : {money(deliveryFee)}</p><p><strong>Total : {money(subtotal+deliveryFee)}</strong></p><p className="text-sm">Hors Abidjan : pas de commande en ligne pour le moment.</p></div>
         <form onSubmit={submit} className="grid gap-3 sm:grid-cols-3">{[["name","Nom"],["phone","Téléphone"],["commune","Commune"]].map(([n,label])=><label key={n} className="grid gap-1">{label}
           <input name={n} required maxLength={n==="phone"?24:80} inputMode={n==="phone"?"tel":"text"} readOnly={locked} className="rounded-xl border px-3 py-2"/>
         </label>)}<label className="sm:col-span-3"><input type="checkbox" name="deliveryAbidjan" required className="mr-2"/>Je confirme que mon adresse de livraison est à Abidjan.</label><button disabled={pending || !enabled} className="rounded-xl bg-[#85154d] px-4 py-3 font-semibold text-white disabled:opacity-60 sm:col-span-3">{pending?"Enregistrement…":"Enregistrer ma commande"}</button></form>
       </> : <p>Ajoutez un produit pour commander.</p>}
     </section>
   </div>
   {welcome && <aside aria-label="Remise de bienvenue" className="fixed bottom-4 right-3 z-30 w-[calc(100%-1.5rem)] max-w-sm rounded-2xl border-2 border-pink-300 bg-[#2b1025] p-5 text-white shadow-xl">
     <button aria-label="Fermer la notification" type="button" className="absolute right-3 top-2 rounded-full px-3 py-1" onClick={()=>setWelcome(false)}>✕</button>
     <div role="status"><strong className="text-xl">Félicitations !</strong><p className="pr-3">Vous avez droit à <strong>2 500 F CFA de remise par produit</strong>.</p><p>Temps restant pour valider : <strong>{countdown}</strong></p></div>
     <a href="#panier" onClick={()=>setWelcome(false)} className="mt-3 inline-block rounded-full bg-white px-4 py-2 font-semibold text-[#2b1025]">Voir mon panier</a>
   </aside>}
 </main>;
}
