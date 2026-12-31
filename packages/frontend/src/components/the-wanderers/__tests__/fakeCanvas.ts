/**
 * Canvas stand-in that accepts every call, for checking that drawing never throws.
 * @returns Fake 2D context
 */
export function createFakeContext(): CanvasRenderingContext2D {
  const gradient = { addColorStop: () => undefined };
  return new Proxy({} as Record<string, unknown>, {
    get: (target, key: string) => {
      if (key in target) return target[key];
      if (key.startsWith("create")) return () => gradient;
      if (key === "getTransform") return () => ({ a: 1 });
      if (key === "measureText") return () => ({ width: 10 });
      return () => undefined;
    },
  }) as unknown as CanvasRenderingContext2D;
}
