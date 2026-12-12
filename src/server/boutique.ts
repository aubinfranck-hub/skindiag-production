import type { Express } from "express";
import type { Pool } from "pg";
import { randomBytes } from "node:crypto";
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
      lines jsonb NOT NULL, products_fcfa integer NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
    );
  `);
}

export function registerBoutique(app: Express, pool: Pool | null, requireAdmin: any) {
  const enabled = () => process.env.BOUTIQUE_CHECKOUT_ENABLED === "true";
  const unavailable = (res: any) => res.status(503).json({ message: "La boutique est momentanément indisponible." });
  const clean = (v: unknown, max: number) => typeof v === "string" && v.trim().length <= max ? v.trim() : "";
  app.get("/api/boutique/catalogue", async (_req, res) => {
    if (!pool) return unavailable(res);
    try {
      const result = await pool.query(`SELECT sku,name,brand,base_fcfa+4000 AS price,remaining,
        photo_url AS "photoUrl", youtube_id AS "youtubeId", details, usage FROM boutique_stock WHERE active ORDER BY brand,name`);
      res.set("Cache-Control","no-store").json({ products: result.rows, checkoutEnabled: enabled(), whatsapp: /^225[0157][0-9]{9}$/.test(process.env.BOUTIQUE_WHATSAPP ?? '') ? process.env.BOUTIQUE_WHATSAPP : null });
    } catch { return unavailable(res); }
  });
  app.post("/api/boutique/order", rateLimit({ windowMs:60000, limit:8, standardHeaders:true, legacyHeaders:false }), async (req, res) => {
    if (!pool || !enabled()) return unavailable(res);
    const body = req.body ?? {};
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
      const existing = await client.query("SELECT reference,products_fcfa FROM boutique_requests WHERE request_key=$1",[key]);
      if (existing.rows[0]) {
        await client.query("COMMIT");
        return res.json({ reference: existing.rows[0].reference, subtotal: existing.rows[0].products_fcfa });
      }
      const stock = await client.query("SELECT sku,name,base_fcfa,remaining FROM boutique_stock WHERE active AND sku=ANY($1::text[]) ORDER BY sku FOR UPDATE",[[...lines.keys()]]);
      if (stock.rowCount !== lines.size || stock.rows.some(row => row.remaining < lines.get(row.sku)!)) {
        await client.query("ROLLBACK");
        return res.status(409).json({message:"Le stock a changé. Actualisez le catalogue avant de commander."});
      }
      const snapshot = stock.rows.map(row=>({sku:row.sku,name:row.name,quantity:lines.get(row.sku)!,unitPrice:row.base_fcfa+4000}));
      const subtotal = snapshot.reduce((total,row)=>total+row.quantity*row.unitPrice,0);
      const reference = "SK-"+randomBytes(6).toString("hex").toUpperCase();
      for (const row of snapshot) await client.query("UPDATE boutique_stock SET remaining=remaining-$1 WHERE sku=$2",[row.quantity,row.sku]);
      await client.query("INSERT INTO boutique_requests (reference,request_key,name,phone,commune,lines,products_fcfa) VALUES ($1,$2,$3,$4,$5,$6,$7)",
        [reference,key,name,phone,commune,JSON.stringify(snapshot),subtotal]);
      await client.query("COMMIT");
      return res.status(201).json({reference,subtotal});
    } catch { await client.query("ROLLBACK").catch(()=>{}); return unavailable(res); }
    finally { client.release(); }
  });
  app.get("/api/admin/boutique/orders", requireAdmin, async (_req, res) => {
    if (!pool) return unavailable(res);
    try {
      const { rows } = await pool.query("SELECT reference,name,phone,commune,lines,products_fcfa,created_at FROM boutique_requests ORDER BY created_at DESC LIMIT 100");
      return res.set("Cache-Control","no-store").json({orders:rows});
    } catch { return unavailable(res); }
  });
}
