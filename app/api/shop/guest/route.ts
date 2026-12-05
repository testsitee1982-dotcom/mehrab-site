import { NextRequest, NextResponse } from "next/server";
import { ensureShopDatabase, shopSql, shopNoCache } from "@/app/lib/shop-db";
import { guestToken, guestHash, newGuestToken, setGuestCookie, grantGuestOrder, validRecoveryToken } from "@/app/lib/shop-guest-auth";
import { isOrderCode, isLegacyOrderCode, normalizeOrderCode, normalizePhone } from "@/app/lib/shop-order-code";
import { isSameOrigin } from "@/app/lib/shop-admin-auth";
import { rateLimit } from "@/app/lib/rateLimit";
export const runtime="nodejs";
export const dynamic="force-dynamic";
function reply(body:object,status=200){return NextResponse.json(body,{status,headers:shopNoCache});}
export async function GET(req:NextRequest){
  const token=guestToken(req); if(!token) return reply({orders:[]});
  try {
    await ensureShopDatabase();
    const page=Math.min(100000,Math.max(1,Number(req.nextUrl.searchParams.get("page"))||1));
    const offset=(Math.floor(page)-1)*50;
    const rows=await shopSql!`SELECT o.order_code,o.total_toman::text AS total,o.status,o.created_at
      FROM shop_orders_v1 o JOIN public.shop_guest_access_v1 a ON a.order_code=o.order_code
      WHERE a.device_hash=${guestHash(token)} AND a.expires_at>NOW() ORDER BY o.created_at DESC,o.order_code LIMIT 51 OFFSET ${offset}`;
    return reply({orders:rows.slice(0,50),hasMore:rows.length>50});
  }catch{return reply({error:"سامانه موقتاً در دسترس نیست"},503);}
}
export async function POST(req:NextRequest){
  if(!isSameOrigin(req)) return reply({error:"درخواست نامعتبر"},403);
  const body=await req.json().catch(()=>null);
  if(body?.action==="forget"){
    const token=guestToken(req);
    try{if(token) await shopSql!`DELETE FROM public.shop_guest_access_v1 WHERE device_hash=${guestHash(token)}`;}
    catch{return reply({error:"حذف دسترسی موقتاً ممکن نیست"},503);}
    const res=reply({ok:true});setGuestCookie(res,"",0);return res;
  }
  if(body?.action!=="recover" || typeof body.code!=="string" || body.code.length>40) return reply({error:"درخواست نامعتبر"},400);
  const code=normalizeOrderCode(body.code);
  if(!isOrderCode(code)) return reply({error:"کد پیگیری نامعتبر"},400);
  const ip=req.headers.get("x-forwarded-for")?.split(",")[0]?.trim()||"unknown";
  const rl=await rateLimit(`guest-recover:${ip}`,10,15*60*1000);
  if(rl.unavailable) return reply({error:"سامانه موقتاً در دسترس نیست"},503);
  if(!rl.ok) return reply({error:"تعداد تلاش‌ها بیش از حد مجاز است"},429);
  const denied=()=>reply({error:"اطلاعات بازیابی معتبر نیست؛ با فروشگاه تماس بگیرید"},401);
  try{
    await ensureShopDatabase();
    let rows;
    if(typeof body.token==="string") {
      if(!/^\d{10,12}\.[a-f0-9]{64}$/.test(body.token)) return denied();
      rows=await shopSql!`SELECT order_code,EXTRACT(EPOCH FROM created_at)::text AS recovery_stamp FROM shop_orders_v1 WHERE order_code=${code}`;
      if(!rows.length||!validRecoveryToken(code,String(rows[0].recovery_stamp),body.token))return denied();
    }
    else if(isLegacyOrderCode(code) && typeof body.phone==="string" && body.phone.length<=40){
      const phone=normalizePhone(body.phone);if(!phone) return denied();
      rows=await shopSql!`SELECT order_code FROM shop_orders_v1 WHERE order_code=${code} AND right(customer_phone,10)=${phone.slice(-10)}`;
    }else return denied();
    if(!rows.length) return denied();
    const token=guestToken(req)||newGuestToken();await grantGuestOrder(token,code);
    const res=reply({ok:true,code});setGuestCookie(res,token);return res;
  }catch{return reply({error:"سامانه موقتاً در دسترس نیست"},503);}
}
