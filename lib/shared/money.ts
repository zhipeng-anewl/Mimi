declare const centsBrand: unique symbol;

export type Cents = number & { readonly [centsBrand]: true };

export function toCents(value: number): Cents {
  if (!Number.isSafeInteger(value)) {
    throw new RangeError("金额必须是安全整数分");
  }

  return value as Cents;
}

export function addCents(...values: readonly Cents[]): Cents {
  let total = 0;

  for (const value of values) {
    total += value;

    if (!Number.isSafeInteger(total)) {
      throw new RangeError("金额累加超出安全整数范围");
    }
  }

  return toCents(total);
}

export function subtractCents(left: Cents, right: Cents): Cents {
  return toCents(left - right);
}

export function multiplyCents(value: Cents, quantity: number): Cents {
  if (!Number.isSafeInteger(quantity) || quantity < 0) {
    throw new RangeError("数量必须是非负安全整数");
  }

  return toCents(value * quantity);
}

export function formatCents(value: Cents): string {
  const sign = value < 0 ? "-" : "";
  const absolute = Math.abs(value);
  const yuan = Math.floor(absolute / 100);
  const fen = absolute % 100;

  return `${sign}${yuan}.${fen.toString().padStart(2, "0")}`;
}
