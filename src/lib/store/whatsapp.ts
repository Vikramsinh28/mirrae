/** A chat with this number; wa.me wants the digits only. */
export const whatsappChatLink = (number: string): string => `https://wa.me/${number.replace(/\D/g, '')}`;

/** The "order on WhatsApp" link: opens a chat with the merchant with the message already written. */
export function whatsappOrderLink(
  number: string,
  item: { name: string; priceLabel?: string | null; size?: string | null },
  storeUrl: string
): string {
  const price = item.priceLabel ? ` (${item.priceLabel})` : '';
  const size = item.size ? `\nSize: ${item.size}` : '';
  const text = `Hi! I want to order: ${item.name}${price}${size}\n${storeUrl}`;
  return `${whatsappChatLink(number)}?text=${encodeURIComponent(text)}`;
}
