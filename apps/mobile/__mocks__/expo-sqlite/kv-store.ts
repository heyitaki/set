const store = new Map<string, string>();

export default {
  getItemSync: (k: string) => store.get(k) ?? null,
  setItemSync: (k: string, v: string) => void store.set(k, v),
};
