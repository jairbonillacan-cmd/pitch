import { useCallback, useLayoutEffect, useRef, useState, type SetStateAction } from "react";
import { draftKey, encodeDraft, resolveDraft } from "../parlay-draft";
import type { ParlayLeg, PlatformGame } from "../types";

export function useParlayDraft(
  scope: string | null,
  games: readonly PlatformGame[] | null,
  requestCatalog?: () => void,
  onDiscard?: () => void,
) {
  const [legs, updateLegs] = useState<ParlayLeg[]>([]);
  const [allowSgp, setAllowSgp] = useState(false);
  const [parlayStakeUnits, setParlayStakeUnits] = useState(1);
  const owner = useRef<string | null | undefined>(undefined);
  const restored = useRef<ParlayLeg[] | null>(null);
  const waiting = useRef(false);
  const setParlayLegs = useCallback((action: SetStateAction<ParlayLeg[]>) => {
    if (owner.current !== scope) return;
    waiting.current = false;
    restored.current = null;
    updateLegs(action);
  }, [scope]);
  const ready = owner.current === scope;
  useLayoutEffect(() => {
    const changing = scope !== owner.current;
    if (!changing && (!waiting.current || !games)) return;
    const mayRestore = owner.current === undefined || !changing;
    owner.current = scope;
    waiting.current = false;
    let draft = null;
    try {
      const raw = sessionStorage.getItem(draftKey);
      const result = mayRestore && scope && raw ? resolveDraft(raw, scope, games, Date.now()) : null;
      if (result === "pending") {
        waiting.current = true;
        requestCatalog?.();
      } else if (!result || result === "discard") {
        sessionStorage.removeItem(draftKey);
        if (result === "discard") onDiscard?.();
      } else {
        draft = result;
      }
    } catch {
      draft = null;
    }
    restored.current = draft?.legs ?? null;
    updateLegs(draft?.legs ?? []);
    setAllowSgp(draft?.allowSgp ?? false);
    setParlayStakeUnits(1);
  }, [scope, games, requestCatalog, onDiscard]);
  useLayoutEffect(() => {
    if (!ready || !scope || waiting.current || restored.current === legs) return;
    try {
      if (legs.length) sessionStorage.setItem(draftKey, encodeDraft(scope, legs, allowSgp, Date.now()));
      else sessionStorage.removeItem(draftKey);
    } catch {
      return;
    }
  }, [ready, scope, legs, allowSgp]);
  return {
    parlayLegs: ready ? legs : [], setParlayLegs,
    allowSgp: ready && allowSgp, setAllowSgp,
    parlayStakeUnits: ready ? parlayStakeUnits : 1, setParlayStakeUnits,
  };
}
