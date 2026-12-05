import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { NextRequest, NextResponse } from "next/server";
import { shopSql } from "./shop-db";
export const GUEST_COOKIE = "mehrab_guest_orders_v1";
const MAX_AGE = 180 * 24 * 60 * 60;
const TOKEN = /^[a-f0-9]{64}$/;
export function guestToken(req: NextRequest) {
  const token = req.cookies.get(GUEST_COOKIE)?.value;
  return token && TOKEN.test(token) ? token : null;
}
export function newGuestToken() { return randomBytes(32).toString("hex"); }
export function guestHash(token: string) { return createHash("sha256").update(token).digest("hex"); }
export function setGuestCookie(res: NextResponse, token: string, maxAge = MAX_AGE) {
  res.cookies.set(GUEST_COOKIE, token, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/api/shop", maxAge });
}
function recoverySecret() {
  const secret = process.env.SHOP_RECOVERY_SECRET || process.env.ADMIN_SESSION_SECRET || "";
  if (secret.length < 32) throw new Error("Recovery secret not configured");
  return secret;
}
export function assertRecoveryConfig() { recoverySecret(); }
function signature(code:string, stamp:string, expiry:string) {
  return createHmac("sha256", recoverySecret()).update(`mehrab-order-recovery-v1:${code}:${stamp}:${expiry}`).digest("hex");
}
export function recoveryToken(code: string, stamp: string) {
  const expiry=String(Math.floor(Date.now()/1000)+MAX_AGE);
  return `${expiry}.${signature(code,stamp,expiry)}`;
}
export function validRecoveryToken(code: string, stamp: string, token: unknown) {
  if(typeof token!=="string"||!/^\d{10,12}\.[a-f0-9]{64}$/.test(token))return false;
  const [expiry,mac]=token.split(".");const now=Math.floor(Date.now()/1000);
  return Number(expiry)>now && Number(expiry)<=now+MAX_AGE+60 && timingSafeEqual(Buffer.from(mac,"hex"),Buffer.from(signature(code,stamp,expiry),"hex"));
}
export async function grantGuestOrder(token: string, code: string) {
  await shopSql!`INSERT INTO public.shop_guest_access_v1(device_hash,order_code,expires_at)
    VALUES (${guestHash(token)},${code},NOW()+INTERVAL '180 days')
    ON CONFLICT(device_hash,order_code) DO UPDATE SET expires_at=EXCLUDED.expires_at`;
}
