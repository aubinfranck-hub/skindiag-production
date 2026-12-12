import { useEffect, useState, type FormEvent } from "react";

type Entry={sku:string;name:string;brand:string;base:number;remaining:number;photoUrl:string;youtubeId:string;details:string;usage:string;active:boolean};
type Order={reference:string;name:string;phone:string;commune:string;products_fcfa:number;lines:{name:string;quantity:number}[]};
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
 const fields=[["sku","Identifiant de stock"],["name","Nom exact et format"],["brand","Marque"],["photoUrl","URL de la photo"],["youtubeId","Identifiant YouTube (11 caractères)"],["details","Ce que fait le soin"],["usage","Mode d’utilisation"]] as const;
 return <section className="space-y-4 rounded-2xl border border-pink-100 bg-white p-4">
   <h3 className="text-xl font-bold">SkinDiag Boutique · Stock et commandes</h3>
   <label className="block">Modifier un produit <select value={expected===null?"":entry.sku} onChange={e=>{
      const row=rows.find(r=>r.sku===e.target.value);setEntry(row??empty);setExpected(row?.remaining??null);setStatus("");
   }}><option value="">Nouveau produit</option>{rows.map(r=><option key={r.sku} value={r.sku}>{r.name} ({r.remaining})</option>)}</select></label>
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
   <h4 className="font-semibold">Commandes reçues ({orders.length})</h4>
   <button type="button" onClick={()=>void load()} className="underline">Actualiser</button>
   <ul className="space-y-2">{orders.map(o=><li key={o.reference} className="rounded-lg border p-2">
     <strong>{o.reference} · {o.products_fcfa.toLocaleString("fr-CI")} F CFA</strong>
     <p>{o.name} · {o.phone} · {o.commune}</p><p>{o.lines.map(i=>i.quantity+" × "+i.name).join(", ")}</p>
   </li>)}</ul>
 </section>;
}
