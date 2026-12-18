import "../../daily-calendar.css";
import "../../editorial-primitives.css";
import "../../record-v2.css";
import React, { Suspense } from "react";
import { HistorialClubView } from "@pitchlab/ui/historial";
import { encodeHistorialWire, type HistorialWirePayload } from "@pitchlab/ui/historial-wire";
import { RecordSkeleton } from "@pitchlab/ui/route-skeletons";
import type { PlatformGame } from "@pitchlab/ui/types";
import { yieldForStreamFlush } from "../../../src/server/club-shell-viewer";
import { loadFinishedGames } from "../../../src/server/platform-data";

const historialWireMemo = new WeakMap<readonly PlatformGame[], HistorialWirePayload>();

function getOrEncodeHistorialWire(finished: readonly PlatformGame[]): HistorialWirePayload {
  const cached = historialWireMemo.get(finished);
  if (cached) return cached;
  const encoded = encodeHistorialWire(finished);
  historialWireMemo.set(finished, encoded);
  return encoded;
}

async function HistorialStreamContent(): Promise<React.JSX.Element> {
  await yieldForStreamFlush();
  const finished = await loadFinishedGames();
  const wire = getOrEncodeHistorialWire(finished);
  return <HistorialClubView initialWire={wire} />;
}

export default function ClubHistorialPage(): React.JSX.Element {
  return (
    <Suspense fallback={<RecordSkeleton />}>
      <HistorialStreamContent />
    </Suspense>
  );
}
