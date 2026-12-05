import { createHmac, createHash, randomInt } from "node:crypto";
import { shopSql } from "./shop-db";
export async function rateLimit(key: string, limit: number, windowMs: number) {
  try {
    if (!shopSql) throw new Error("Database not configured");
    const secret = process.env.ADMIN_SESSION_SECRET;
    const hash = secret ? createHmac("sha256", secret).update(`rate-limit-v1:${key}`).digest("hex") : createHash("sha256").update(key).digest("hex");
    const rows = await shopSql`
      INSERT INTO public.security_rate_limits_v1 AS b(bucket_key,request_count,reset_at)
      VALUES (${hash},1,statement_timestamp()+(${windowMs}::bigint * INTERVAL '1 millisecond'))
      ON CONFLICT(bucket_key) DO UPDATE SET
        request_count=CASE WHEN b.reset_at<=statement_timestamp() THEN 1 ELSE LEAST(b.request_count,${limit}::integer)+1 END,
        reset_at=CASE WHEN b.reset_at<=statement_timestamp() THEN EXCLUDED.reset_at ELSE b.reset_at END
      RETURNING request_count, reset_at`;
    const count = Number(rows[0].request_count);
    // Best-effort bounded cleanup; never deletes an active counter.
    if (randomInt(100) === 0) {
      try { await shopSql`DELETE FROM public.security_rate_limits_v1 WHERE reset_at<=statement_timestamp() AND bucket_key IN (SELECT bucket_key FROM public.security_rate_limits_v1 WHERE reset_at<=statement_timestamp() ORDER BY reset_at LIMIT 200)`; } catch { /* retry on another request */ }
      try { await shopSql`DELETE FROM public.shop_guest_access_v1 WHERE expires_at<=statement_timestamp() AND (device_hash,order_code) IN (SELECT device_hash,order_code FROM public.shop_guest_access_v1 WHERE expires_at<=statement_timestamp() ORDER BY expires_at LIMIT 200)`; } catch { /* retry on another request */ }
    }
    return {ok: count<=limit, remaining: Math.max(0,limit-count), unavailable:false};
  } catch {
    return {ok:false,remaining:0,unavailable:true};
  }
}
