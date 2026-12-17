"use client";

import React, { useCallback, useId, useState } from "react";
import { sportHasDraw } from "@pitchlab/contracts/client";
import { MaestroIcon } from "../../components/MaestroPrimitives";
import { requestJson, useJsonMutation, useSafeEffect } from "../../hooks";
import { usePlatformCore } from "../../platform-provider";
import type { PlatformGame } from "../../types";
import { parseKickoffUtcMs } from "./pre-match-logic";

export interface MatchCommunityPollProps {
  game: PlatformGame;
  headingLevel?: 2 | 3;
  embedded?: boolean;
  mainPickOverride?: { label: string; p: number } | null;
  nowOverride?: Date | number;
}

interface Tally {
  ganador: { home: number; draw: number; away: number };
  pick: { si: number; no: number };
  mine: { ganador: string | null; pick: string | null };
}

const EMPTY: Tally = { ganador: { home: 0, draw: 0, away: 0 }, pick: { si: 0, no: 0 }, mine: { ganador: null, pick: null } };

function pct(n: number, total: number): number {
  return total > 0 ? Math.round((n / total) * 100) : 0;
}

export function MatchCommunityPoll({
  game,
  headingLevel = 2,
  embedded = false,
  mainPickOverride,
  nowOverride,
}: MatchCommunityPollProps): React.JSX.Element {
  const { hasAccountSession } = usePlatformCore();
  const titleId = useId();
  const [tally, setTally] = useState<Tally>(EMPTY);
  const [error, setError] = useState<string>("");
  const { run: runVote, busy } = useJsonMutation<
    { readonly question: "ganador" | "pick"; readonly choice: string; readonly prevTally: Tally },
    { readonly tally?: Tally; readonly error?: string } | null
  >(
    ({ question, choice }) => ({
      url: "/api/social/votes",
      method: "POST",
      body: { gameId: game.id, question, choice },
      fallbackError: "No se pudo guardar tu voto.",
      networkError: "No se pudo guardar tu voto. Revisa tu conexión.",
    }),
    {
      onSuccess: (data, { prevTally }) => {
        if (data?.tally) setTally(data.tally);
        else {
          setTally(prevTally);
          setError(data?.error ?? "No se pudo guardar tu voto.");
        }
      },
      onError: (failure, { prevTally }) => {
        setTally(prevTally);
        setError(failure.error);
      },
    },
  );
  const hasDraw = sportHasDraw(game.sport);
  const rawMainPick = game.picks[0] && !game.picks[0].isRedacted ? game.picks[0] : null;
  const activeMainPick =
    mainPickOverride !== undefined
      ? mainPickOverride
      : rawMainPick
        ? { label: rawMainPick.label, p: rawMainPick.p }
        : null;
  const [clientNowMs, setClientNowMs] = useState<number | null>(null);
  useSafeEffect(() => {
    if (nowOverride !== undefined) return;
    setClientNowMs(Date.now());
  }, [nowOverride]);
  const kickoffMs = parseKickoffUtcMs(game.kickoffUtc);
  const nowMs =
    nowOverride !== undefined
      ? typeof nowOverride === "number"
        ? nowOverride
        : nowOverride.getTime()
      : clientNowMs;
  const closed =
    game.status !== "NS" ||
    (nowMs !== null && Number.isFinite(kickoffMs) && kickoffMs <= nowMs);
  const HeadingTag = headingLevel === 3 ? "h3" : "h2";
  useSafeEffect(() => {
    if (!hasAccountSession) return;
    let alive = true;
    const controller = new AbortController();
    void requestJson<{ readonly tally?: Tally } | null>(
      `/api/social/votes?gameId=${encodeURIComponent(game.id)}`,
      { signal: controller.signal },
    ).then((res) => {
      if (alive && res.ok && res.data?.tally) setTally(res.data.tally);
    });
    return () => {
      alive = false;
      controller.abort();
    };
  }, [game.id, hasAccountSession]);
  const vote = useCallback(
    async (question: "ganador" | "pick", choice: string) => {
      if (closed || busy) return;
      setError("");
      const previous = tally.mine[question];
      if (previous === choice) return;
      const prevTally: Tally = {
        ganador: { ...tally.ganador },
        pick: { ...tally.pick },
        mine: { ...tally.mine },
      };
      setTally((t) => {
        const next: Tally = { ganador: { ...t.ganador }, pick: { ...t.pick }, mine: { ...t.mine, [question]: choice } };
        const bucket = next[question] as Record<string, number>;
        if (previous && bucket[previous] !== undefined) bucket[previous] = Math.max(0, bucket[previous]! - 1);
        bucket[choice] = (bucket[choice] ?? 0) + 1;
        return next;
      });
      if (!hasAccountSession) return;
      await runVote({ question, choice, prevTally });
    },
    [busy, closed, hasAccountSession, runVote, tally],
  );
  const winnerOptions = [
    { key: "home", label: game.home.shortName, model: game.x12 ? game.x12[0] : null },
    ...(hasDraw ? [{ key: "draw", label: "Empate", model: game.x12 ? game.x12[1] : null }] : []),
    { key: "away", label: game.away.shortName, model: game.x12 ? game.x12[2] : null },
  ];
  const winnerTotal = tally.ganador.home + tally.ganador.draw + tally.ganador.away;
  const pickTotal = tally.pick.si + tally.pick.no;
  return (
    <section
      className={embedded ? "pl-poll pl-poll--embedded" : "pl-poll glass-card glass-ring"}
      aria-labelledby={titleId}
      data-community-poll=""
    >
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <HeadingTag id={titleId} className="m-0 text-base font-extrabold">
            La comunidad vota
          </HeadingTag>
          <p className="m-0 text-xs" style={{ color: "var(--pl-text-muted)" }}>
            {closed ? "Votación cerrada: el partido ya empezó." : "Vota y compara con el modelo. Puedes cambiar tu voto hasta el inicio."}
          </p>
        </div>
        <MaestroIcon name="users" size={18} style={{ color: "var(--pl-text-muted)" }} />
      </header>
      <PollQuestion
        title="¿Quién gana?"
        options={winnerOptions.map((o) => ({
          key: o.key,
          label: o.label,
          votes: tally.ganador[o.key as keyof Tally["ganador"]],
          modelP: o.model,
        }))}
        total={winnerTotal}
        mine={tally.mine.ganador}
        disabled={closed}
        onVote={(k) => vote("ganador", k)}
      />
      {activeMainPick ? (
        <PollQuestion
          title={`¿Se dará «${activeMainPick.label}»?`}
          options={[
            { key: "si", label: "Sí", votes: tally.pick.si, modelP: activeMainPick.p },
            { key: "no", label: "No", votes: tally.pick.no, modelP: 1 - activeMainPick.p },
          ]}
          total={pickTotal}
          mine={tally.mine.pick}
          disabled={closed}
          onVote={(k) => vote("pick", k)}
        />
      ) : null}
      {error ? (
        <p role="alert" className="m-0 text-xs font-semibold" style={{ color: "var(--pl-danger)" }}>
          {error}
        </p>
      ) : null}
      {hasAccountSession ? null : (
        <p className="m-0 text-xs" style={{ color: "var(--pl-text-muted)" }}>
          Con la vista de socio beta tu voto queda solo en esta pantalla. Con tu cuenta se suma al conteo de todos.
        </p>
      )}
    </section>
  );
}
function PollQuestion({
  title,
  options,
  total,
  mine,
  disabled,
  onVote,
}: {
  title: string;
  options: Array<{ key: string; label: string; votes: number; modelP: number | null }>;
  total: number;
  mine: string | null;
  disabled: boolean;
  onVote: (key: string) => void;
}): React.JSX.Element {
  const reveal = Boolean(mine) || disabled;
  return (
    <fieldset className="pl-poll-q">
      <legend className="text-sm font-bold">{title}</legend>
      <div className="pl-poll-options" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
        {options.map((o) => {
          const share = pct(o.votes, total);
          return (
            <button
              key={o.key}
              type="button"
              className={`pl-poll-option ${mine === o.key ? "is-mine" : ""}`.trim()}
              aria-pressed={mine === o.key}
              disabled={disabled}
              onClick={() => onVote(o.key)}
            >
              {reveal ? <span className="pl-poll-fill" style={{ width: `${share}%` }} aria-hidden="true" /> : null}
              <span className="pl-poll-label">
                {mine === o.key ? <MaestroIcon name="check" size={12} /> : null}
                <span className="truncate">{o.label}</span>
              </span>
              {reveal ? <strong className="pl-poll-share num">{share} %</strong> : null}
            </button>
          );
        })}
      </div>
      {reveal ? (
        <p className="m-0 text-[11px] num" style={{ color: "var(--pl-text-muted)" }}>
          {total} {total === 1 ? "voto" : "votos"}
          {options.every((o) => o.modelP !== null)
            ? ` · Modelo: ${options.map((o) => `${o.label} ${Math.round((o.modelP ?? 0) * 100)} %`).join(" · ")}`
            : null}
        </p>
      ) : null}
    </fieldset>
  );
}
