import { useEffect, useState, type FormEvent } from "react";

type Entry={sku:string;name:string;brand:string;base:number;remaining:number;photoUrl:string;youtubeId:string;details:string;usage:string;active:boolean};
type Order={status:"received"|"confirmed"|"cancelled";reference:string;name:string;phone:string;commune:string;products_fcfa:number;delivery_fcfa:number|null;lines:{name:string;quantity:number}[]};
const starter: Entry[] = [
  {
    "sku": "anua-niacinamide-txa-30",
    "name": "Niacinamide 10 + TXA 4 · 30 ml",
    "brand": "Anua",
    "base": 7000,
    "remaining": 0,
    "photoUrl": "https://anua.com/cdn/shop/files/anua-global-ampoule-serum-niacinamide-10-txa-4-serum-for-brightening-and-dark-spots-1239193722.jpg?v=1779177130&width=800",
    "details": "Sérum visage ciblant l’apparence des taches et le manque d’uniformité du teint.",
    "usage": "Commencer par une petite quantité sur la zone ciblée ; porter un écran solaire en journée.",
    "youtubeId": "",
    "active": false
  },
  {
    "sku": "celimax-pore-dark-spot-serum-30",
    "name": "Pore + Dark Spot Brightening Serum · 30 ml",
    "brand": "Celimax",
    "base": 7000,
    "remaining": 0,
    "photoUrl": "https://celimax.us/cdn/shop/files/celimax-30ml-pore-dark-spot-brightening-serum-36839376978070.jpg?v=1726495736&width=828",
    "details": "Sérum pour l’apparence des taches et le teint irrégulier.",
    "usage": "Appliquer selon les indications du flacon.",
    "youtubeId": "",
    "active": false
  },
  {
    "sku": "medicube-glutathione-glow-30",
    "name": "AGE-R Glutathione Glow Serum · 30 g",
    "brand": "Medicube",
    "base": 7000,
    "remaining": 0,
    "photoUrl": "https://medicube.us/cdn/shop/files/20241029_ME_megawari_96222_copy.jpg?v=1766995900&width=500",
    "details": "Sérum visage pour l’éclat et l’apparence d’un teint plus uniforme.",
    "usage": "Appliquer selon les indications du flacon.",
    "youtubeId": "",
    "active": false
  },
  {
    "sku": "medicube-collagen-jelly-110",
    "name": "Collagen Jelly Cream · 110 ml",
    "brand": "Medicube",
    "base": 8000,
    "remaining": 0,
    "photoUrl": "https://cdn.shopify.com/s/files/1/0156/3905/2336/files/2_a4b15043-9879-4c97-9d2f-d116fa8f59ad.jpg?v=1766563591&width=600",
    "details": "Crème-gel hydratante pour un fini lumineux.",
    "usage": "Appliquer selon les indications du pot.",
    "youtubeId": "",
    "active": false
  },
  {
    "sku": "celimax-retinal-shot-15",
    "name": "The Vita A Retinal Shot Tightening Booster · 15 ml",
    "brand": "Celimax",
    "base": 8000,
    "remaining": 0,
    "photoUrl": "https://celimax.com/cdn/shop/files/celimax_retinal_shot_booster.jpg?v=1795588251&width=500",
    "details": "Soin au rétinal pour l’apparence de la texture irrégulière et des ridules.",
    "usage": "Suivre la notice ; introduire progressivement et porter un écran solaire en journée.",
    "youtubeId": "",
    "active": false
  },
  {
    "sku": "arencia-vitamin-c-booster-shot-30",
    "name": "Vitamin C Booster Shot · 30 ml",
    "brand": "Arencia",
    "base": 8000,
    "remaining": 0,
    "photoUrl": "https://cdn.shopify.com/s/files/1/0592/7400/2585/files/ENG_VitaminC_Booster_Shot_1.png?v=1762214221&width=650",
    "youtubeId": "",
    "details": "Soin visage et contour des yeux pour l’éclat et l’apparence du teint irrégulier.",
    "usage": "Appliquer une petite quantité sur peau propre et suivre la notice. Éviter le contact avec les yeux.",
    "active": false
  },
  {
    "sku": "celimax-pore-dark-spot-cream-35",
    "name": "Pore + Dark Spot Brightening Cream · 35 ml",
    "brand": "Celimax",
    "base": 8000,
    "remaining": 0,
    "photoUrl": "https://cdn.shopify.com/s/files/1/1021/2612/5365/files/celimax_pore_dark_spot_cream.jpg?v=1795588224&width=700",
    "youtubeId": "",
    "details": "Crème hydratante qui cible l’apparence des taches et du teint irrégulier. Ce n’est pas le sérum Celimax 30 ml.",
    "usage": "Appliquer en fin de routine. Le matin, terminer avec un écran solaire.",
    "active": false
  }
];
const empty:Entry={sku:"",name:"",brand:"",base:7000,remaining:0,photoUrl:"",youtubeId:"",details:"",usage:"",active:false};
export default function BoutiqueAdmin({token}:{token:string}) {
 const [rows,setRows]=useState<Entry[]>([]),[orders,setOrders]=useState<Order[]>([]),[entry,setEntry]=useState(empty),[status,setStatus]=useState("");
 const [expected,setExpected]=useState<number|null>(null),[busy,setBusy]=useState(false);
 const headers={"Content-Type":"application/json",Authorization:"Bearer "+token};
 async function load() {
   try {const [p,o]=await Promise.all([fetch("/api/admin/boutique/stock",{headers}),fetch("/api/admin/boutique/orders",{headers})]);
     if(!p.ok||!o.ok) throw new Error();
     setRows((await p.json()).products); setOrders((await o.json()).orders);
   } catch {setStatus("Les données de la boutique n’ont pas chargé.");}
 }
 useEffect(()=>{void load();},[token]);
 function change<K extends keyof Entry>(k:K,v:Entry[K]){setEntry(e=>({...e,[k]:v}));}
 async function save(e:FormEvent<HTMLFormElement>) {
   e.preventDefault();if(busy)return;setBusy(true);setStatus("");
   try{const response=await fetch("/api/admin/boutique/stock/"+encodeURIComponent(entry.sku),{method:"PUT",headers,body:JSON.stringify({...entry,expectedRemaining:expected})});
     const data=await response.json();if(!response.ok)throw new Error(data.message||"Enregistrement impossible.");
     setExpected(entry.remaining);setStatus("Produit enregistré.");await load();
   }catch(err){setStatus(err instanceof Error?err.message:"Enregistrement impossible.");}
   finally{setBusy(false);}
 }
 const [orderBusy,setOrderBusy]=useState(false),[orderStatus,setOrderStatus]=useState("");
 async function resolveOrder(order:Order,next:"confirmed"|"cancelled") {
   if(orderBusy) return;
   if(!window.confirm(next==="cancelled" ? "Annuler cette réservation et remettre les articles en stock ?" : "As-tu reçu la commande sur WhatsApp avec cette référence ?")) return;
   setOrderBusy(true);setOrderStatus("");
   try{
     const response=await fetch("/api/admin/boutique/orders/"+encodeURIComponent(order.reference)+"/status",{method:"PATCH",headers,body:JSON.stringify({status:next})});
     const data=await response.json();
     if(!response.ok) throw new Error(data.message||"Action impossible.");
     setOrderStatus(next==="cancelled"?"Réservation annulée, stock rétabli.":"Réception WhatsApp confirmée.");
     await load();
   }catch(err){setOrderStatus(err instanceof Error?err.message:"Action impossible.");}
   finally{setOrderBusy(false);}
 }
 const fields=[["sku","Identifiant de stock"],["name","Nom exact et format"],["brand","Marque"],["photoUrl","URL de la photo"],["youtubeId","Identifiant YouTube (11 caractères)"],["details","Ce que fait le soin"],["usage","Mode d’utilisation"]] as const;
 return <section className="space-y-4 rounded-2xl border border-pink-100 bg-white p-4">
   <h3 className="text-xl font-bold">SkinDiag Boutique · Stock et commandes</h3>
   <label className="block">Modifier un produit <select value={expected===null?"":entry.sku} onChange={e=>{
      const row=rows.find(r=>r.sku===e.target.value);setEntry(row??empty);setExpected(row?.remaining??null);setStatus("");
   }}><option value="">Nouveau produit</option>{rows.map(r=><option key={r.sku} value={r.sku}>{r.name} ({r.remaining})</option>)}</select></label>
   <label className="block">Préremplir depuis le catalogue de départ <select aria-label="Préremplir une fiche de départ" value="" disabled={busy} onChange={e=>{
      const row=starter.find(p=>p.sku===e.target.value); if(!row)return;
      const existing=rows.find(p=>p.sku===row.sku);
      setEntry(existing??row);setExpected(existing?.remaining??null);setStatus("Renseignez la quantité comptée avant publication.");
   }}><option value="">Choisir une fiche à compléter</option>{starter.map(row=><option key={row.sku} value={row.sku}>{row.name}</option>)}</select></label>
   <form onSubmit={save} className="grid gap-2 sm:grid-cols-2">
    {fields.map(([k,title])=><label key={k} className="grid gap-1">{title}
      <input className="rounded-lg border px-2 py-1" value={entry[k]} onChange={e=>change(k,e.target.value)} required={["sku","name","brand"].includes(k)} readOnly={k==="sku"&&expected!==null}/>
    </label>)}
    <label className="grid gap-1">Prix de base <select value={entry.base} onChange={e=>change("base",Number(e.target.value))}>{[4000,7000,8000].map(n=><option key={n} value={n}>{n} F → {n+4000} F</option>)}</select></label>
    <label className="grid gap-1">Quantité disponible <input type="number" min="0" max="10000" value={entry.remaining} onChange={e=>change("remaining",Number(e.target.value))}/></label>
    <label><input type="checkbox" checked={entry.active} onChange={e=>change("active",e.target.checked)}/> Afficher dans la boutique</label>
    <button disabled={busy} className="rounded-lg bg-[#85154d] px-3 py-2 text-white">Enregistrer le produit</button>
   </form>
   <p role="status">{status}</p>
   <h4 className="font-semibold">Commandes et réservations ({orders.length})</h4>
   <p role="status">{orderStatus}</p>
   <button type="button" onClick={()=>void load()} className="underline">Actualiser</button>
   <ul className="space-y-2">{orders.map(o=><li key={o.reference} className="rounded-lg border p-2">
     <strong>{o.reference} · {o.products_fcfa.toLocaleString("fr-CI")} F CFA</strong>
     {o.delivery_fcfa!==null && <p>Livraison Abidjan : {o.delivery_fcfa.toLocaleString("fr-CI")} F CFA · <strong>Total : {(o.products_fcfa+o.delivery_fcfa).toLocaleString("fr-CI")} F CFA</strong></p>}
     <p>{o.name} · {o.phone} · {o.commune}</p><p>{o.lines.map(i=>i.quantity+" × "+i.name).join(", ")}</p>
     <p>{o.status==="confirmed"?"Reçue sur WhatsApp":o.status==="cancelled"?"Annulée, stock rétabli":"Réservation en attente de confirmation WhatsApp"}</p>
     {o.status==="received" && <div className="flex flex-wrap gap-4 py-2">
       <button type="button" disabled={orderBusy} className="underline" onClick={()=>void resolveOrder(o,"confirmed")}>Confirmer la réception WhatsApp</button>
       <button type="button" disabled={orderBusy} className="underline" onClick={()=>void resolveOrder(o,"cancelled")}>Annuler et rétablir le stock</button>
     </div>}
   </li>)}</ul>
 </section>;
}
