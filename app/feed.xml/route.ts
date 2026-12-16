// Product feed for Google Merchant Center (free listings) and Meta Commerce
// Manager (Facebook / Instagram catalog): https://rooto.in/feed.xml
//
// RSS 2.0 with Google's g: fields — Meta reads the same format. Built from the
// LIVE product API on every fetch (Google/Meta fetch it on a schedule), so
// prices and stock always match the shop. Nothing here is hard-coded.

import { SITE_URL } from "@/lib/config"
import { getCatalog, productImage, shortName, formatRupees, type CatalogProduct } from "@/lib/catalog"

export const dynamic = "force-dynamic"

// Google product taxonomy path (text form is accepted by Google and Meta).
const GOOGLE_CATEGORY = "Food, Beverages & Tobacco > Food Items > Fruits & Vegetables > Fresh & Frozen Fruits"

function xml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;")
}

function inr(n: number): string {
  return `${n.toFixed(2)} INR`
}

/** "Fresh Guava (Koyya Pazham) – 1 kg" from "Koyya Pazham / Guava". */
function feedTitle(p: CatalogProduct): string {
  const english = shortName(p.name)
  const others = p.name
    .split(/\s*[\/\-]\s*/)
    .map((s) => s.trim())
    .filter((s) => s && s.toLowerCase() !== english.toLowerCase())
  const unit = (p.unit || "kg").toLowerCase()
  return `Fresh ${english}${others.length ? ` (${others.join(" / ")})` : ""} – 1 ${unit}`
}

function feedDescription(p: CatalogProduct): string {
  const english = shortName(p.name).toLowerCase()
  const unit = (p.unit || "kg").toLowerCase()
  const base = String(p.description || "")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
  const selling = `Price is for 1 ${unit}${
    p.piece_price ? `; also sold by the piece at ₹${formatRupees(p.piece_price)} each` : ""
  }.`
  const delivery =
    "Home delivery across South Chennai — Tambaram, Medavakkam, Pallikaranai, Selaiyur, Velachery and nearby areas. Order online at rooto.in."
  return [base || `Fresh ${english} from Rooto.`, selling, delivery].join(" ").slice(0, 5000)
}

function item(p: CatalogProduct): string {
  const link = `${SITE_URL}/product/${encodeURIComponent(p.slug)}`
  const regular = p.price_per_kg > 0 ? p.price_per_kg : p.final_price
  const onSale = p.final_price > 0 && p.final_price < regular
  const unit = (p.unit || "kg").toLowerCase()
  const available = p.in_stock && p.stock > 0

  const fields: [string, string][] = [
    ["g:id", String(p.id)],
    ["g:title", feedTitle(p)],
    ["g:description", feedDescription(p)],
    ["g:link", link],
    ["g:image_link", productImage(p.image)],
    ["g:availability", available ? "in_stock" : "out_of_stock"],
    ["g:price", inr(regular)],
    ...(onSale ? ([["g:sale_price", inr(p.final_price)]] as [string, string][]) : []),
    ["g:condition", "new"],
    ["g:brand", "Rooto"],
    ["g:identifier_exists", "no"],
    ["g:google_product_category", GOOGLE_CATEGORY],
    ["g:product_type", p.category || "Fruits"],
    // Weight-priced items: tell Google the price is per 1 kg.
    ...(unit === "kg"
      ? ([
          ["g:unit_pricing_measure", "1kg"],
          ["g:unit_pricing_base_measure", "1kg"],
        ] as [string, string][])
      : []),
  ]

  return `    <item>\n${fields.map(([k, v]) => `      <${k}>${xml(v)}</${k}>`).join("\n")}\n    </item>`
}

export async function GET(): Promise<Response> {
  const products = (await getCatalog()).filter((p) => p.final_price > 0 || p.price_per_kg > 0)

  // An empty feed would make Google/Meta delete every listing. If the product
  // API is down, answer 503 so they keep the last good copy and retry later.
  if (products.length === 0) {
    return new Response("Product list temporarily unavailable", {
      status: 503,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Retry-After": "3600" },
    })
  }

  const body = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">
  <channel>
    <title>Rooto – Fresh fruits, South Chennai</title>
    <link>${xml(SITE_URL)}</link>
    <description>Live product feed for Rooto (prices and stock update automatically).</description>
${products.map(item).join("\n")}
  </channel>
</rss>
`

  return new Response(body, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=900",
    },
  })
}
