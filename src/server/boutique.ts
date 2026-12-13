import type { Express, Request, Response } from "express";
import type { Pool } from "pg";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import rateLimit from "express-rate-limit";

export async function initBoutique(pool: Pool) {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS boutique_stock (
      sku text PRIMARY KEY, name text NOT NULL, brand text NOT NULL,
      base_fcfa integer NOT NULL CHECK (base_fcfa IN (4000,7000,8000)),
      remaining integer NOT NULL CHECK (remaining >= 0),
      photo_url text NOT NULL DEFAULT '', youtube_id text NOT NULL DEFAULT '', details text NOT NULL DEFAULT '', usage text NOT NULL DEFAULT '',
      active boolean NOT NULL DEFAULT false
    );
    CREATE TABLE IF NOT EXISTS boutique_requests (
      reference text PRIMARY KEY, request_key uuid NOT NULL UNIQUE,
      name text NOT NULL, phone text NOT NULL, commune text NOT NULL,
      lines jsonb NOT NULL, products_fcfa integer NOT NULL, status text NOT NULL DEFAULT 'received', created_at timestamptz NOT NULL DEFAULT now()
    );
    ALTER TABLE boutique_requests ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'received';
    ALTER TABLE boutique_requests ADD COLUMN IF NOT EXISTS delivery_fcfa integer CHECK (delivery_fcfa >= 0);
  `);
}

export function registerBoutique(app: Express, pool: Pool | null, requireAdmin: any) {
  const whatsapp = /^2250[157]\d{8}$/.test(process.env.BOUTIQUE_WHATSAPP ?? "") ? process.env.BOUTIQUE_WHATSAPP! : null;
  const enabled = () => process.env.BOUTIQUE_CHECKOUT_ENABLED === "true" && whatsapp !== null;
  const secret = process.env.BOUTIQUE_PROMO_SECRET ?? "";
  const deliveryFee = 1000;
  const offerConfigured = secret.length >= 32;
  const duration = 24 * 60 * 60 * 1000;
  const increase = 2500;
  const activationDelay = 30000;
  const isOfferActive = (start:number,now=Date.now()) => now>=start+activationDelay && now<start+duration;
  const offerCookie = "skindiag_offer";
  const sign = (value: string) => createHmac("sha256", secret).update("skin-boutique-v1:" + value).digest("hex");
  function readStart(req: Request) {
    const m = (req.get("cookie") ?? "").match(/(?:^|;\s*)skindiag_offer=(\d{13})\.([0-9a-f]{64})(?:;|$)/);
    if (!m || Number(m[1]) > Date.now() || !timingSafeEqual(Buffer.from(m[2],"hex"), Buffer.from(sign(m[1]),"hex"))) return null;
    return Number(m[1]);
  }
  function getOfferStart(req: Request, res: Response) {
    const stored = readStart(req);
    if (stored !== null) return stored;
    const stamp = String(Date.now());
    res.cookie(offerCookie, stamp+"."+sign(stamp), {
      httpOnly:true, secure:process.env.NODE_ENV === "production", sameSite:"lax", maxAge:365*duration, path:"/api/boutique"
    });
    return Number(stamp);
  }
  const unavailable = (res: any) => res.status(503).json({ message: "La boutique est momentanément indisponible." });
  const clean = (v: unknown, max: number) => typeof v === "string" && v.trim().length <= max ? v.trim() : "";
  app.get("/api/boutique/catalogue", async (req, res) => {
    if (!pool) return unavailable(res);
    try {
      const result = await pool.query(`SELECT sku,name,brand,base_fcfa+4000 AS price,remaining,
        photo_url AS "photoUrl", youtube_id AS "youtubeId", details, usage FROM boutique_stock WHERE active ORDER BY brand,name`);
      const start = offerConfigured && enabled() ? getOfferStart(req,res) : null;
      const now = Date.now();
      const offer = start === null ? null : {startsAt:start+activationDelay,expiresAt:start+duration,active:isOfferActive(start,now),expired:now>=start+duration,serverNow:now};
      const products = offer === null ? result.rows : result.rows.map(row=>({...row,price:row.price+(offer.active?0:increase)}));
      res.set("Cache-Control","private, no-store").json({ products, checkoutEnabled: enabled(), whatsapp: enabled() ? whatsapp : null, offer, delivery: { zone: "Abidjan", fee: deliveryFee } });
    } catch { return unavailable(res); }
  });
  app.post("/api/boutique/order", rateLimit({ windowMs:60000, limit:8, standardHeaders:true, legacyHeaders:false }), async (req, res) => {
    if (!pool || !enabled()) return unavailable(res);
    const body = req.body ?? {};
    if (body.deliveryAbidjan !== true) return res.status(400).json({message:"La livraison en ligne est disponible à Abidjan uniquement."});
    const name = clean(body.name, 80), commune = clean(body.commune, 80);
    const phone = clean(body.phone, 24).replace(/[ .()-]/g,"").replace(/^(?:\+|00)?225(?=\d{10}$)/,"");
    const key = clean(body.requestKey, 36);
    const entries = Array.isArray(body.items) ? body.items : [];
    const lines = new Map<string,number>();
    if (!name || !commune || !/^0[157]\d{8}$/.test(phone) || !/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(key) || !entries.length || entries.length > 20) {
      return res.status(400).json({message:"Vérifiez le panier et vos coordonnées (numéro ivoirien à 10 chiffres)."});
    }
    for (const entry of entries) {
      const sku = clean(entry?.sku, 64), qty = entry?.quantity;
      if (!/^[a-z0-9-]+$/.test(sku) || !Number.isInteger(qty) || qty < 1 || qty > 10 || lines.has(sku)) {
        return res.status(400).json({message:"Vérifiez les quantités du panier."});
      }
      lines.set(sku,qty);
    }
    const client = await pool.connect().catch(() => null);
    if (!client) return unavailable(res);
    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock(hashtext($1))",[key]);
      const existing = await client.query("SELECT reference,products_fcfa,delivery_fcfa,status FROM boutique_requests WHERE request_key=$1",[key]);
      if (existing.rows[0]) {
        await client.query("COMMIT");
        if (existing.rows[0].status === "cancelled") {
          return res.status(409).json({message:"Cette réservation a été annulée. Actualisez le catalogue pour recommander."});
        }
        const previous = existing.rows[0];
        return res.json({ reference: previous.reference, subtotal: previous.products_fcfa, deliveryFee: previous.delivery_fcfa, total: previous.delivery_fcfa === null ? null : previous.products_fcfa+previous.delivery_fcfa });
      }
      const stock = await client.query("SELECT sku,name,base_fcfa,remaining FROM boutique_stock WHERE active AND sku=ANY($1::text[]) ORDER BY sku FOR UPDATE",[[...lines.keys()]]);
      if (stock.rowCount !== lines.size || stock.rows.some(row => row.remaining < lines.get(row.sku)!)) {
        await client.query("ROLLBACK");
        return res.status(409).json({message:"Le stock a changé. Actualisez le catalogue avant de commander."});
      }
      const start = offerConfigured ? readStart(req) : null;
      if (offerConfigured && start === null) {
        await client.query("ROLLBACK");
        return res.status(409).json({code:"PRICE_REVIEW_REQUIRED",message:"Rechargez le prix de votre panier avant de valider."});
      }
      const surcharge = start !== null && !isOfferActive(start) ? increase : 0;
      const snapshot = stock.rows.map(row=>({sku:row.sku,name:row.name,quantity:lines.get(row.sku)!,unitPrice:row.base_fcfa+4000+surcharge}));
      const subtotal = snapshot.reduce((total,row)=>total+row.quantity*row.unitPrice,0);
      const total = subtotal+deliveryFee;
      if (body.expectedTotal !== total || (offerConfigured && body.expectedSubtotal !== subtotal)) {
        await client.query("ROLLBACK");
        return res.status(409).json({code:"PRICE_REVIEW_REQUIRED",message:"Le prix a changé. Vérifiez le nouveau total puis validez à nouveau."});
      }
      const reference = "SK-"+randomBytes(6).toString("hex").toUpperCase();
      for (const row of snapshot) await client.query("UPDATE boutique_stock SET remaining=remaining-$1 WHERE sku=$2",[row.quantity,row.sku]);
      await client.query("INSERT INTO boutique_requests (reference,request_key,name,phone,commune,lines,products_fcfa,delivery_fcfa) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)",
        [reference,key,name,phone,commune,JSON.stringify(snapshot),subtotal,deliveryFee]);
      await client.query("COMMIT");
      return res.status(201).json({reference,subtotal,deliveryFee,total});
    } catch { await client.query("ROLLBACK").catch(()=>{}); return unavailable(res); }
    finally { client.release(); }
  });
  app.get("/api/admin/boutique/orders", requireAdmin, async (_req, res) => {
    if (!pool) return unavailable(res);
    try {
      const { rows } = await pool.query("SELECT reference,name,phone,commune,lines,products_fcfa,delivery_fcfa,status,created_at FROM boutique_requests ORDER BY created_at DESC LIMIT 100");
      return res.set("Cache-Control","no-store").json({orders:rows});
    } catch { return unavailable(res); }
  });

  app.patch("/api/admin/boutique/orders/:reference/status", requireAdmin, async (req, res) => {
    if (!pool) return unavailable(res);
    const reference = clean(req.params.reference, 15), status = req.body?.status;
    if (!/^SK-[0-9A-F]{12}$/.test(reference) || !["confirmed","cancelled"].includes(status)) {
      return res.status(400).json({message:"Action invalide."});
    }
    const client = await pool.connect().catch(() => null);
    if (!client) return unavailable(res);
    try {
      await client.query("BEGIN");
      const result = await client.query("SELECT status,lines FROM boutique_requests WHERE reference=$1 FOR UPDATE",[reference]);
      const order = result.rows[0];
      if (!order || (order.status !== "received" && order.status !== status)) {
        await client.query("ROLLBACK");
        return res.status(order ? 409 : 404).json({message:order ? "La commande a déjà été traitée." : "Commande introuvable."});
      }
      if (order.status === "received") {
        if (status === "cancelled") {
          const lines = order.lines as {sku:string;quantity:number}[];
          await client.query("SELECT sku FROM boutique_stock WHERE sku=ANY($1::text[]) ORDER BY sku FOR UPDATE",[lines.map(row=>row.sku)]);
          for (const row of lines) {
            const stock = await client.query("UPDATE boutique_stock SET remaining=remaining+$1 WHERE sku=$2",[row.quantity,row.sku]);
            if (stock.rowCount !== 1) throw new Error("Stock manquant");
          }
        }
        await client.query("UPDATE boutique_requests SET status=$1 WHERE reference=$2",[status,reference]);
      }
      await client.query("COMMIT");
      return res.json({status});
    } catch { await client.query("ROLLBACK").catch(()=>{}); return unavailable(res); }
    finally { client.release(); }
  });

  app.get("/api/admin/boutique/stock", requireAdmin, async (_req,res) => {
    if (!pool) return unavailable(res);
    try { const {rows}=await pool.query(`SELECT sku,name,brand,base_fcfa AS "base",remaining,photo_url AS "photoUrl",youtube_id AS "youtubeId",details,usage,active FROM boutique_stock ORDER BY brand,name`);
      return res.set("Cache-Control","no-store").json({products:rows});
    } catch {return unavailable(res);}
  });
  app.put("/api/admin/boutique/stock/:sku", requireAdmin, async (req,res) => {
    if (!pool) return unavailable(res);
    const sku=clean(req.params.sku,64), body=req.body??{};
    const name=clean(body.name,140), brand=clean(body.brand,60), details=clean(body.details,1500), usage=clean(body.usage,800);
    const photo=clean(body.photoUrl,600), video=clean(body.youtubeId,11);
    const base=body.base, count=body.remaining, active=body.active===true;
    const expected=body.expectedRemaining;
    if (!/^[a-z0-9-]+$/.test(sku)||!name||!brand||![4000,7000,8000].includes(base)||!Number.isInteger(count)||count<0||count>10000||
         (expected!==null && (!Number.isInteger(expected)||expected<0)) || (photo && !/^https:\/\/[^\s]+$|^\/boutique\/[a-zA-Z0-9/_\-.]+$/.test(photo)) ||
         (video && !/^[\w-]{11}$/.test(video)) || (active && (!details || !photo))) {
      return res.status(400).json({message:"Vérifiez les champs. Une photo et une description sont requises pour publier."});
    }
    try {
      const values=[sku,name,brand,base,count,photo,video,details,usage,active];
      const saved=expected===null
        ? await pool.query(`INSERT INTO boutique_stock (sku,name,brand,base_fcfa,remaining,photo_url,youtube_id,details,usage,active)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (sku) DO NOTHING`,values)
        : await pool.query(`UPDATE boutique_stock SET name=$2,brand=$3,base_fcfa=$4,remaining=$5,photo_url=$6,youtube_id=$7,
          details=$8,usage=$9,active=$10 WHERE sku=$1 AND remaining=$11`,[...values,expected]);
      if (!saved.rowCount) return res.status(409).json({message:"Le stock a changé. Rechargez la fiche avant de l’enregistrer."});
      return res.json({ok:true});
    } catch { return unavailable(res); }
  });
}
