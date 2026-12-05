export function asciiDigits(value: string) {
  return value.replace(/[۰-۹]/g, c => String(c.charCodeAt(0) - 0x06f0)).replace(/[٠-٩]/g, c => String(c.charCodeAt(0) - 0x0660));
}
export function normalizeOrderCode(value: string) { return asciiDigits(value.trim()).toUpperCase(); }
export function isLegacyOrderCode(code: string) { return /^MRB-[A-F0-9]{24}$/.test(code); }
export function isOrderCode(code: string) { return /^[A-Z]{2}[0-9]{4}$/.test(code) || isLegacyOrderCode(code); }
export function normalizePhone(value: string) {
  const phone = asciiDigits(value).replace(/[\s()-]/g, "");
  return /^(?:\+98|0098|98|0)?9\d{9}$/.test(phone) ? `0${phone.slice(-10)}` : null;
}
