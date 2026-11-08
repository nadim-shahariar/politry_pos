/** A trailing % means percentage; a plain number is a currency discount. */
export function getLineAmounts(qty: unknown, rate: unknown, rawDiscount: unknown = 0) {
  const quantity = Number(qty);
  const price = Number(rate);
  if (!Number.isFinite(quantity) || quantity < 0 || !Number.isFinite(price) || price < 0) {
    throw new Error("Quantity and price must be non-negative numbers.");
  }
  const gross = Math.round((quantity * price + Number.EPSILON) * 100) / 100;
  if (!Number.isFinite(gross)) throw new Error("Line amount is too large.");
  const text = String(rawDiscount ?? "").trim();
  if (text && !/^\d+(?:\.\d+)?\s*%?$/.test(text)) throw new Error("Enter a discount amount (10) or percentage (10%).");
  const percent = text.endsWith("%");
  const value = text ? Number(text.replace(/\s*%$/, "")) : 0;
  if (!Number.isFinite(value) || value < 0 || (percent && value > 100)) throw new Error("Discount percentage must be between 0% and 100%.");
  const discount = Math.round(((percent ? gross * value / 100 : value) + Number.EPSILON) * 100) / 100;
  if (discount > gross) throw new Error("Discount cannot exceed the line amount.");
  return { gross, discount, net: Math.round((gross - discount + Number.EPSILON) * 100) / 100 };
}

/** Saved discounts are currency amounts; draft percentages retain their % suffix. */
export function getDiscountPercent(qty: unknown, rate: unknown, rawDiscount: unknown): string {
  const text = String(rawDiscount ?? '').trim();
  if (text.endsWith('%')) return text.slice(0, -1).trim();
  const gross = Number(qty) * Number(rate);
  return gross > 0 ? String(Math.round((Number(rawDiscount || 0) / gross * 100) * 10000) / 10000) : '0';
}
