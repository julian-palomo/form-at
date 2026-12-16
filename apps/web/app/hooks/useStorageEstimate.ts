import { useEffect, useState } from "react";

type Estimate = { quota?: number; usage?: number };

// The browser's storage estimate, read on mount and again whenever
// `refreshKey` changes (the caller passes something that moves when storage
// does, such as the number of saved sets). Null while it is being read, in a
// browser without `navigator.storage.estimate`, and when the read fails: the
// three mean "no figure to show".
export function useStorageEstimate(refreshKey: number): Estimate | null {
  const [estimate, setEstimate] = useState<Estimate | null>(null);

  // `refreshKey` is read only to re-run the effect.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the key is the trigger, not an input
  useEffect(() => {
    let current = true;
    const read = navigator.storage?.estimate?.bind(navigator.storage);
    if (!read) {
      setEstimate(null);
      return;
    }
    read().then(
      (value) => {
        if (current) setEstimate({ quota: value.quota, usage: value.usage });
      },
      // A blocked or failing estimate is the same as none: no figure.
      () => {
        if (current) setEstimate(null);
      },
    );
    return () => {
      current = false;
    };
  }, [refreshKey]);

  return estimate;
}
