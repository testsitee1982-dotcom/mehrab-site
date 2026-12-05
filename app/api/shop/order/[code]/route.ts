import { NextRequest, NextResponse } from "next/server";
import { ensureShopDatabase, shopNoCache, shopSql } from "@/app/lib/shop-db";
import { isOrderCode } from "@/app/lib/shop-order-code";
import { guestToken, guestHash, recoveryToken } from "@/app/lib/shop-guest-auth";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(req: NextRequest, context: {params: Promise<{code:string}>}) {
  const {code} = await context.params;
  const denied=()=>NextResponse.json({error:"برای مشاهده این سفارش ابتدا دسترسی آن را بازیابی کنید"},{status:401,headers:shopNoCache});
  if (!isOrderCode(code)) return NextResponse.json({error:"کد پیگیری نامعتبر"},{status:400,headers:shopNoCache});
  const token=guestToken(req); if(!token) return denied();
  try {
    await ensureShopDatabase();
    const rows = await shopSql!`SELECT o.order_code,o.customer_name,o.customer_phone,o.customer_address,o.customer_note,o.items,o.total_toman::text AS total,o.status,o.created_at,o.receipt_uploaded_at,o.decided_at,o.rejection_reason,EXTRACT(EPOCH FROM o.created_at)::text AS recovery_stamp
      FROM shop_orders_v1 o JOIN public.shop_guest_access_v1 a ON a.order_code=o.order_code
      WHERE o.order_code=${code} AND a.device_hash=${guestHash(token)} AND a.expires_at>NOW() LIMIT 1`;
    if (!rows.length) return denied();
    const timeline = await shopSql!`SELECT event, created_at FROM shop_order_history_v1 WHERE order_code = ${code} ORDER BY id ASC`;
    const {recovery_stamp,...order}=rows[0];
    return NextResponse.json({order,timeline,recoveryToken:recoveryToken(code,String(recovery_stamp))},{headers:shopNoCache});
  } catch { return NextResponse.json({error:"سامانه پیگیری موقتاً در دسترس نیست"},{status:503,headers:shopNoCache}); }
}
