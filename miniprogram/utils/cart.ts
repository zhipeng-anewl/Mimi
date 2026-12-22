const CART_STORAGE_KEY = "mimi_cart";

export interface CartItem {
  skuId: string;
  productId: string;
  productName: string;
  skuName: string;
  priceCents: number;
  quantity: number;
  unlimitedStock: boolean;
  availableQuantity: number | null;
}

export interface StoredCart {
  merchantId: string;
  merchantName: string;
  items: CartItem[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isCartItem(value: unknown): value is CartItem {
  if (!isRecord(value)) {
    return false;
  }

  return (
    typeof value.skuId === "string" &&
    typeof value.productId === "string" &&
    typeof value.productName === "string" &&
    typeof value.skuName === "string" &&
    typeof value.priceCents === "number" &&
    typeof value.quantity === "number" &&
    typeof value.unlimitedStock === "boolean" &&
    (typeof value.availableQuantity === "number" ||
      value.availableQuantity === null)
  );
}

function isStoredCart(value: unknown): value is StoredCart {
  if (!isRecord(value) || !Array.isArray(value.items)) {
    return false;
  }

  return (
    typeof value.merchantId === "string" &&
    typeof value.merchantName === "string" &&
    value.items.every(isCartItem)
  );
}

export function getCart(): StoredCart | null {
  const value = wx.getStorageSync<unknown>(CART_STORAGE_KEY);
  return isStoredCart(value) ? value : null;
}

export function saveCart(cart: StoredCart): void {
  wx.setStorageSync(CART_STORAGE_KEY, cart);
}

export function clearCart(): void {
  wx.removeStorageSync(CART_STORAGE_KEY);
}

export function cartItemCount(cart: StoredCart | null): number {
  return cart === null
    ? 0
    : cart.items.reduce((sum, item) => sum + item.quantity, 0);
}

export function cartSubtotal(cart: StoredCart | null): number {
  return cart === null
    ? 0
    : cart.items.reduce(
        (sum, item) => sum + item.priceCents * item.quantity,
        0,
      );
}

export function addCartItem(
  merchant: { id: string; name: string },
  item: Omit<CartItem, "quantity">,
  replaceOtherMerchant = false,
): { cart: StoredCart | null; requiresReplace: boolean } {
  const current = getCart();

  if (
    current !== null &&
    current.merchantId !== merchant.id &&
    !replaceOtherMerchant
  ) {
    return { cart: current, requiresReplace: true };
  }

  const base: StoredCart =
    current !== null && current.merchantId === merchant.id
      ? current
      : {
          merchantId: merchant.id,
          merchantName: merchant.name,
          items: [],
        };

  const existing = base.items.find((candidate) => candidate.skuId === item.skuId);

  if (existing !== undefined) {
    const maxQuantity =
      item.availableQuantity === null
        ? 99
        : Math.min(99, Math.max(1, item.availableQuantity));
    const quantity = Math.min(maxQuantity, existing.quantity + 1);
    const cart: StoredCart = {
      ...base,
      items: base.items.map((candidate) =>
        candidate.skuId === item.skuId
          ? { ...candidate, quantity }
          : candidate,
      ),
    };
    saveCart(cart);
    return { cart, requiresReplace: false };
  }

  const cart: StoredCart = {
    ...base,
    items: [...base.items, { ...item, quantity: 1 }],
  };
  saveCart(cart);
  return { cart, requiresReplace: false };
}

export function updateCartQuantity(skuId: string, quantity: number): StoredCart | null {
  const current = getCart();

  if (current === null) {
    return null;
  }

  const nextItems = current.items
    .map((item) =>
      item.skuId === skuId
        ? { ...item, quantity: Math.max(1, Math.min(99, quantity)) }
        : item,
    )
    .filter((item) => item.quantity > 0);
  const cart = { ...current, items: nextItems };

  if (cart.items.length === 0) {
    clearCart();
    return null;
  }

  saveCart(cart);
  return cart;
}

export function removeCartItem(skuId: string): StoredCart | null {
  const current = getCart();

  if (current === null) {
    return null;
  }

  const cart = {
    ...current,
    items: current.items.filter((item) => item.skuId !== skuId),
  };

  if (cart.items.length === 0) {
    clearCart();
    return null;
  }

  saveCart(cart);
  return cart;
}
