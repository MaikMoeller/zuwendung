export type Result<T> = { value: T; error?: never } | { error: string; value?: never };

export const success = <T>(value: T): Result<T> => ({ value });
export const failure = (error: string): Result<never> => ({ error });
export const hash = (content: string | Uint8Array): string =>
  new Bun.CryptoHasher("sha256").update(content).digest("hex");
export const validHash = (value: unknown): value is string =>
  typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
