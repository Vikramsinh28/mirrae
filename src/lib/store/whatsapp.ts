/** A chat with this number; wa.me wants the digits only. */
export const whatsappChatLink = (number: string): string => `https://wa.me/${number.replace(/\D/g, '')}`;

export interface OrderItem {
  name: string;
  priceLabel?: string | null;
  size?: string | null;
}

const named = ({ name, priceLabel }: OrderItem) => (priceLabel ? `${name} (${priceLabel})` : name);

/** The "order on WhatsApp" link: opens a chat with the merchant with the message already written. */
export function whatsappOrderLink(number: string, item: OrderItem, storeUrl: string, added: readonly OrderItem[] = []): string {
  const one = `Hi! I want to order: ${named(item)}${item.size ? `\nSize: ${item.size}` : ''}`;
  // A combined look: one numbered line per item, so the merchant cannot mix up which size is which.
  const many = [
    'Hi! I want to order:',
    ...[item, ...added].map((entry, index) => `${index + 1}. ${named(entry)}${entry.size ? ` - Size: ${entry.size}` : ''}`),
  ].join('\n');
  const text = `${added.length ? many : one}\n${storeUrl}`;
  return `${whatsappChatLink(number)}?text=${encodeURIComponent(text)}`;
}
