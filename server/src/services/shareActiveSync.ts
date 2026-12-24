export function shareActiveSync(runSync: () => Promise<void>): () => Promise<void> {
  let active: Promise<void> | undefined;

  return () => {
    if (!active) {
      active = Promise.resolve()
        .then(runSync)
        .finally(() => {
          active = undefined;
        });
    }

    return active;
  };
}
