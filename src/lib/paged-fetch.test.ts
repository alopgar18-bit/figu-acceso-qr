import { describe, expect, it } from "vitest";
import { fetchAllPaged } from "./paged-fetch";

describe("fetchAllPaged", () => {
  it("lee todas las filas aunque la sesión supere las 1000 por petición", async () => {
    const all = Array.from({ length: 2432 }, (_, i) => i);
    const rows = await fetchAllPaged<number>(async (from, to) => ({
      data: all.slice(from, Math.min(to + 1, from + 1000)),
      error: null,
    }));
    expect(rows).toHaveLength(2432);
    expect(new Set(rows).size).toBe(2432);
  });

  it("propaga el error en lugar de devolver un recuento parcial", async () => {
    await expect(
      fetchAllPaged<number>(async () => ({ data: null, error: { message: "fallo" } })),
    ).rejects.toMatchObject({ message: "fallo" });
  });
});
