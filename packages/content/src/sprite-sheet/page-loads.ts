/** `load` run once a page however often and however close together it is asked for; a page whose load
 *  failed is tried again at the next ask. */
export function oncePerPage(load: (page: string) => Promise<void>): (page: string) => Promise<void> {
  const loads = new Map<string, Promise<void>>();
  return (page) => {
    let loading = loads.get(page);
    if (loading === undefined) {
      loading = load(page).catch((err: unknown) => {
        loads.delete(page);
        throw err;
      });
      loads.set(page, loading);
    }
    return loading;
  };
}
