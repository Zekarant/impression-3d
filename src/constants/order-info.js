const publicText = value => (value ?? '').trim().replace(/\r\n/g, '\n');

export const orderInfo = {
  seller: publicText(import.meta.env.VITE_ORDER_SELLER_NOTICE),
  terms: publicText(import.meta.env.VITE_ORDER_TERMS),
};
