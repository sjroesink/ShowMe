type KatexModule = typeof import("katex").default;

let cachedKatex: KatexModule | null = null;
let loadingPromise: Promise<KatexModule> | null = null;

async function loadKatex(): Promise<KatexModule> {
  if (cachedKatex) return cachedKatex;
  if (!loadingPromise) {
    loadingPromise = Promise.all([
      import("katex"),
      import("katex/dist/katex.min.css").catch(() => undefined),
    ]).then(([mod]) => {
      cachedKatex = mod.default;
      return cachedKatex;
    });
  }
  return loadingPromise;
}

function renderWithInstance(katex: KatexModule, latex: string, displayMode: boolean): string {
  return katex.renderToString(latex, {
    displayMode,
    throwOnError: false,
    trust: false,
    strict: false,
    output: "htmlAndMathml",
  });
}

export function renderKatexSyncIfLoaded(latex: string, displayMode: boolean): string | null {
  if (!cachedKatex) return null;
  try {
    return renderWithInstance(cachedKatex, latex, displayMode);
  } catch {
    return null;
  }
}

export async function renderKatex(latex: string, displayMode: boolean): Promise<string> {
  const katex = await loadKatex();
  return renderWithInstance(katex, latex, displayMode);
}
