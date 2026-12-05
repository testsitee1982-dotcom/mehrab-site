"use client";
export type InvoiceOrder = {order_code:string;customer_name:string;customer_phone:string;customer_address:string;customer_note:string;items:{id:string;name:string;qty:number;price:number;lineTotal:number}[];total:string;status:string;created_at:string};
export const orderStatusNames:Record<string,string>={awaiting_receipt:"منتظر رسید",pending_review:"در انتظار بررسی",approved:"تأیید پرداخت",rejected:"رد پرداخت"};
export function orderDate(value:string|null){return value?new Intl.DateTimeFormat("fa-IR",{timeZone:"Asia/Tehran",dateStyle:"medium",timeStyle:"short"}).format(new Date(value)):"—";}
const money=(n:number|string)=>Number(n).toLocaleString("fa-IR");
export default function ShopInvoice({order}:{order:InvoiceOrder}){
  const id=`invoice-${order.order_code}`;
  function print(){
    // Print only this invoice, without other orders, recovery links or bank receipts.
    const invoice=document.getElementById(id);if(!invoice)return;
    const frame=document.createElement("iframe");frame.style.position="fixed";frame.style.width="0";frame.style.height="0";frame.style.border="0";document.body.appendChild(frame);
    const doc=frame.contentDocument;const win=frame.contentWindow;if(!doc||!win){frame.remove();return;}
    doc.open();doc.write('<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>فاکتور سفارش</title><style>body{font-family:Tahoma,Arial,sans-serif;color:#111;padding:24px;line-height:1.9}table{width:100%;border-collapse:collapse}th,td{border:1px solid #bbb;padding:8px;text-align:right}h2{font-size:20px}p{margin:6px 0}button{display:none}@page{margin:15mm}</style></head><body></body></html>');doc.close();
    const clone=invoice.cloneNode(true) as HTMLElement;clone.querySelectorAll("button").forEach(el=>el.remove());doc.body.appendChild(clone);
    win.addEventListener("afterprint",()=>frame.remove(),{once:true});win.focus();win.print();setTimeout(()=>frame.remove(),120000);
  }
  return <section id={id} dir="rtl" className="space-y-3 rounded-xl border border-white/20 p-4">
    <header className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-xl font-bold">رعد و برق مهراب — فاکتور سفارش</h2><button type="button" onClick={print} className="rounded-lg border border-white/30 px-3 py-2 text-sm">چاپ / ذخیره PDF</button></header>
    <p>کد پیگیری: <strong dir="ltr">{order.order_code}</strong> | ثبت: {orderDate(order.created_at)}</p>
    <p>وضعیت: {orderStatusNames[order.status]||order.status}</p>
    <p>نام مشتری: {order.customer_name}</p><p>شماره تماس: <span dir="ltr">{order.customer_phone}</span></p><p>آدرس تحویل: {order.customer_address}</p>{order.customer_note&&<p>توضیحات: {order.customer_note}</p>}
    <div className="overflow-x-auto"><table className="w-full text-right text-sm"><thead><tr className="border-b border-white/20"><th className="p-2">شرح کالا</th><th className="p-2">تعداد</th><th className="p-2">واحد (تومان)</th><th className="p-2">جمع (تومان)</th></tr></thead><tbody>{order.items.map((it,i)=><tr key={i} className="border-b border-white/10"><td className="p-2">{it.name}</td><td className="p-2">{money(it.qty)}</td><td className="p-2">{money(it.price)}</td><td className="p-2">{money(it.lineTotal)}</td></tr>)}</tbody></table></div>
    <p className="text-lg font-bold">مبلغ ثبت‌شده: {money(order.total)} تومان</p><p className="text-sm">{order.status==="approved"?"پرداخت توسط مدیر تأیید شده است.":"این فاکتور ثبت سفارش است و به معنای تأیید پرداخت نیست."}</p>
  </section>;
}
