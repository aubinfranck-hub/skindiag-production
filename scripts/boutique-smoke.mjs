import {spawn} from "node:child_process";
import {randomUUID} from "node:crypto";
import assert from "node:assert/strict";
import pg from "pg";
const database=process.env.SKINDIAG_CI_DB;
const u=new URL(database);
assert.equal(u.hostname,"127.0.0.1");
assert.equal(u.pathname,"/boutique_ci");
const env={...process.env,DATABASE_URL:database,PORT:"3811",BOUTIQUE_CHECKOUT_ENABLED:"true",BOUTIQUE_WHATSAPP:"2250700000000",ADMIN_SECRET:"test-ci-admin"};
const server=spawn(process.execPath,["dist-server/server.cjs"],{env,stdio:"inherit"});
const db=new pg.Pool({connectionString:database,ssl:{rejectUnauthorized:false}});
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
 console.log("Catalogue, prix serveur, stock, idempotence, protection admin : OK");
}finally{
 server.kill();
 await db.end();
}
