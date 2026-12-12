import {spawn} from "node:child_process";
import {randomUUID} from "node:crypto";
import assert from "node:assert/strict";
import pg from "pg";
const database=process.env.SKINDIAG_CI_DB;
const u=new URL(database);
assert.equal(u.hostname,"127.0.0.1");
assert.equal(u.pathname,"/boutique_ci");
const env={...process.env,DATABASE_URL:database,DATABASE_SSL:"disable",PORT:"3811",BOUTIQUE_CHECKOUT_ENABLED:"true",BOUTIQUE_WHATSAPP:"2250700000000",ADMIN_SECRET:"test-ci-admin"};
const server=spawn(process.execPath,["dist-server/server.cjs"],{env,stdio:"inherit"});
const db=new pg.Pool({connectionString:database});
const base="http://127.0.0.1:3811";
const get=async p=>await fetch(base+p);
const post=body=>fetch(base+"/api/boutique/order",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
try{
 let ready=false;
 for(let i=0;i<50;i++){
   try{const r=await get("/api/boutique/catalogue");if(r.ok){ready=true;break;}}catch{}
   await new Promise(r=>setTimeout(r,200));
 }
 assert.equal(ready,true,"table/catalogue prêts");
 await db.query("INSERT INTO boutique_stock (sku,name,brand,base_fcfa,remaining,active) VALUES ('test-ci','Produit test','Test',7000,1,true),('brouillon-ci','Brouillon','Test',4000,1,false)");
 const catalog=await (await get("/api/boutique/catalogue")).json();
 assert.deepEqual(catalog.products.map(p=>[p.sku,p.price]),[["test-ci",11000]]);
 assert.equal(catalog.whatsapp,"2250700000000");
 assert.match(await (await get("/boutique")).text(),/id="root"/);
 assert.equal(catalog.checkoutEnabled,true);
 const input={name:"Client CI",phone:"0700000000",commune:"Test",items:[{sku:"test-ci",quantity:1,price:1}],requestKey:randomUUID()};
 const first=await post(input);
 assert.equal(first.status,201);
 const body=await first.json();
 assert.match(body.reference,/^SK-[0-9A-F]{12}$/);
 assert.equal(body.subtotal,11000);
 assert.deepEqual(await (await post(input)).json(),body);
 assert.equal((await post({...input,requestKey:randomUUID()})).status,409);
 assert.equal((await get("/api/admin/boutique/orders")).status,401);
 const orders=await fetch(base+"/api/admin/boutique/orders",{headers:{"x-admin-code":"test-ci-admin"}});
 assert.equal(orders.status,200);
 assert.equal((await orders.json()).orders.length,1);
 const update=(ref,status,auth=true)=>fetch(base+"/api/admin/boutique/orders/"+ref+"/status",{
   method:"PATCH",headers:{"Content-Type":"application/json",...(auth?{"x-admin-code":"test-ci-admin"}:{})},body:JSON.stringify({status})
 });
 assert.equal((await update(body.reference,"cancelled",false)).status,401);
 const cancellations=await Promise.all([update(body.reference,"cancelled"),update(body.reference,"cancelled")]);
 assert.deepEqual(cancellations.map(r=>r.status),[200,200]);
 assert.equal((await db.query("SELECT remaining FROM boutique_stock WHERE sku='test-ci'")).rows[0].remaining,1);
 assert.equal((await post(input)).status,409);
 const replacement=await post({...input,requestKey:randomUUID()});
 assert.equal(replacement.status,201);
 const replacementRef=(await replacement.json()).reference;
 assert.equal((await update(replacementRef,"confirmed")).status,200);
 assert.equal((await update(replacementRef,"cancelled")).status,409);
 assert.equal((await db.query("SELECT remaining FROM boutique_stock WHERE sku='test-ci'")).rows[0].remaining,0);
 const blocked=spawn(process.execPath,["dist-server/server.cjs"],{env:{...env,PORT:"3812",BOUTIQUE_WHATSAPP:"invalid"},stdio:"inherit"});
 try {
   let response;
   for(let i=0;i<50;i++){
     try{const r=await fetch("http://127.0.0.1:3812/api/boutique/catalogue");if(r.ok){response=await r.json();break;}}catch{}
     await new Promise(r=>setTimeout(r,200));
   }
   assert.equal(response?.checkoutEnabled,false);
   assert.equal(response?.whatsapp,null);
   const noOrder=await fetch("http://127.0.0.1:3812/api/boutique/order",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...input,requestKey:randomUUID()})});
   assert.equal(noOrder.status,503);
 } finally { blocked.kill(); }
 console.log("Catalogue, prix serveur, stock, annulation idempotente, WhatsApp requis et protection admin : OK");
}finally{
 server.kill();
 await db.end();
}
