// La API de datos devuelve como máximo 1000 filas por petición: cualquier
// recuento hecho sobre una sola lectura se queda clavado en 1000.
export const PAGE_SIZE = 1000;

export type PageResult<T> = { data: T[] | null; error: { message: string } | null };

export async function fetchAllPaged<T>(
  build: (from: number, to: number) => PromiseLike<PageResult<T>>,
  pageSize: number = PAGE_SIZE,
): Promise<T[]> {
  const out: T[] = [];
  let from = 0;
  // tope defensivo para evitar bucles infinitos
  for (let i = 0; i < 200; i++) {
    const { data, error } = await build(from, from + pageSize - 1);
    if (error) throw error;
    const rows = data ?? [];
    out.push(...rows);
    if (rows.length < pageSize) break;
    from += pageSize;
  }
  return out;
}
