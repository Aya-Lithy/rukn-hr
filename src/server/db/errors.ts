import 'server-only';

/** Drizzle wraps the driver's error, and the two drivers wrap it differently. This looks at every layer. */
export function brokenRule(error: unknown): { code: string; constraint: string } | null {
  for (let layer: unknown = error; layer instanceof Error; layer = layer.cause) {
    const { code, constraint } = layer as { code?: unknown; constraint?: unknown };
    if (typeof code === 'string' && /^23\d{3}$/.test(code)) {
      return { code, constraint: typeof constraint === 'string' ? constraint : '' };
    }
  }
  return null;
}

/** Postgres refused a second row with the same value. */
export const isDuplicate = (error: unknown): boolean => brokenRule(error)?.code === '23505';
