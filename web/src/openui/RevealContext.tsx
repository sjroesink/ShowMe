import React, { createContext, useContext, useMemo, useRef } from "react";

interface RevealScopeContextValue {
  requestReveal: () => void;
}

const RevealScopeContext = createContext<RevealScopeContextValue | null>(null);

export function RevealScope({
  onReveal,
  children,
}: {
  onReveal: () => void;
  children: React.ReactNode;
}) {
  const parent = useContext(RevealScopeContext);
  const onRevealRef = useRef(onReveal);
  onRevealRef.current = onReveal;

  const value = useMemo<RevealScopeContextValue>(
    () => ({
      requestReveal: () => {
        parent?.requestReveal();
        onRevealRef.current();
      },
    }),
    [parent],
  );

  return <RevealScopeContext.Provider value={value}>{children}</RevealScopeContext.Provider>;
}

export function useRevealScope(): RevealScopeContextValue | null {
  return useContext(RevealScopeContext);
}
