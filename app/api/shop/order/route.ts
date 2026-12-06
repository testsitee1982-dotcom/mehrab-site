import { NextRequest, NextResponse } from "next/server";
import { randomInt } from "node:crypto";
import { z } from "zod";
import { products } from "@/app/lib/products";
import { ensureShopDatabase, shopNoCache, shopSql } from "@/app/lib/shop-db";
import { paymentReady } from "@/app/lib/shop-payment";
import { rateLimit } from "@/app/lib/rateLimit";
import { normalizePhone } from "@/app/lib/shop-order-code";
import { guestToken, newGuestToken, guestHash, setGuestCookie, assertRecoveryConfig } from "@/app/lib/shop-guest-auth";
import { isSameOrigin } from "@/app/lib/shop-admin-auth";
export const runtime = "nodejs";

const requestSchema = z.object({
  customer: z.object({
    name: z.string().trim().min(3).max(120),
    phone: z.string().max(40).transform(v => normalizePhone(v)).refine(v => v !== null),
    address: z.string().trim().min(8).max(1000),
    note: z.string().trim().max(1000).optional().default(""),
  }),
  items: z.array(z.object({ id: z.string(), qty: z.number().int().min(1).max(100) })).min(1).max(products.length),
});

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return NextResponse.json({error:"درخواست نامعتبر"},{status:403,headers:shopNoCache});
  const client = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const rl = await rateLimit(`shop-create:${client}`, 8, 60 * 60 * 1000);
  if (rl.unavailable) return NextResponse.json({error:"سامانه موقتاً در دسترس نیست"},{status:503,headers:shopNoCache});
  if (!rl.ok) {
    return NextResponse.json({error: "تعداد درخواست‌ها بیش از حد مجاز است"}, {status: 429, headers: shopNoCache});
  }
  if (!paymentReady) {
    return NextResponse.json({error: "نام صاحب حساب هنوز در تنظیمات فروشگاه ثبت نشده است"}, {status: 503, headers: shopNoCache});
  }
  let input;
  try {
    input = requestSchema.parse(await request.json());
  } catch {
    return NextResponse.json({error: "اطلاعات سفارش ناقص یا نامعتبر است"}, {status: 400, headers: shopNoCache});
  }
  if (new Set(input.items.map(x => x.id)).size !== input.items.length) {
    return NextResponse.json({error: "اقلام تکراری در سفارش وجود دارد"}, {status: 400, headers: shopNoCache});
  }
  try {
    await ensureShopDatabase();
    const chosen = input.items.map(x => {
      const p = products.find(p => p.id === x.id);
      if (!p) throw new Error("UNKNOWN_PRODUCT");
      return {id: p.id, name: p.name, qty: x.qty, price: p.price, lineTotal: p.price * x.qty};
    });
    const available = await shopSql!`SELECT product_id, is_available FROM shop_inventory_v1`;
    const flags = new Map(available.map(row => [String(row.product_id), row.is_available === true]));
    if (chosen.some(item => flags.get(item.id) !== true)) {
      return NextResponse.json({error: "یکی از کالاها ناموجود شده است. سبد را اصلاح کنید."}, {status: 409, headers: shopNoCache});
    }
    const total = chosen.reduce((sum,x) => sum + x.lineTotal, 0);
    const token = guestToken(request) || newGuestToken();
    const {name,phone,address,note} = input.customer;
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
    assertRecoveryConfig();
    for (let attempt=0; attempt<32; attempt++) {
      const code = alphabet[randomInt(26)] + alphabet[randomInt(26)] + String(randomInt(10000)).padStart(4,"0");
      const inserted = await shopSql!`
        WITH created AS (
          INSERT INTO shop_orders_v1 (order_code,customer_name,customer_phone,customer_address,customer_note,items,total_toman)
          VALUES (${code},${name},${phone!},${address},${note},${JSON.stringify(chosen)}::jsonb,${total})
          ON CONFLICT(order_code) DO NOTHING RETURNING order_code
        ), access_grant AS (
          INSERT INTO public.shop_guest_access_v1(device_hash,order_code,expires_at)
          SELECT ${guestHash(token)},order_code,NOW()+INTERVAL '180 days' FROM created RETURNING order_code
        ), history AS (
          INSERT INTO shop_order_history_v1(order_code,event) SELECT order_code,'created' FROM access_grant RETURNING order_code
        ) SELECT order_code FROM history`;
      if (!inserted.length) continue;
      const res = NextResponse.json({ok:true,code,total,status:"awaiting_receipt"},{status:201,headers:shopNoCache});
      setGuestCookie(res,token);
      return res;
    }
    return NextResponse.json({error:"صدور کد پیگیری ممکن نشد؛ دوباره تلاش کنید"},{status:503,headers:shopNoCache});
  } catch (err) {
    if ((err as Error).message === "UNKNOWN_PRODUCT") return NextResponse.json({error:"کالای نامعتبر"},{status:400, headers:shopNoCache});
    console.error("Shop order creation failed",err);
    return NextResponse.json({error:"ثبت سفارش انجام نشد؛ دوباره تلاش کنید"},{status:503,headers:shopNoCache});
  }
}
