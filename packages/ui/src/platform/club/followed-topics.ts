"use client";

import { useCallback, useMemo, useState } from "react";
import { useAbortableJson, useSafeEffect } from "../hooks";
import { useOptionalPlatformCore } from "../platform-provider";

export interface FollowedTopics {
  leagues: string[];
  teams: string[];
}

const TOPICS_KEY = "pl-follow-topics-v1";
const TOPICS_EVENT = "pl:follow-topics";
const TOPICS_MAX = 40;

function sanitizeTopicList(v: unknown): string[] {
  return Array.isArray(v)
    ? Array.from(
        new Set(
          v.filter(
            (x): x is string => typeof x === "string" && x.trim().length > 0 && x.length <= 80,
          ),
        ),
      ).slice(0, TOPICS_MAX)
    : [];
}

function readTopics(): FollowedTopics {
  try {
    const raw = JSON.parse(
      window.localStorage.getItem(TOPICS_KEY) ?? "null",
    ) as Partial<FollowedTopics> | null;
    return {
      leagues: sanitizeTopicList(raw?.leagues),
      teams: sanitizeTopicList(raw?.teams),
    };
  } catch (err) {
    void err;
    return { leagues: [], teams: [] };
  }
}

function cacheTopicsLocally(next: FollowedTopics): void {
  try {
    window.localStorage.setItem(TOPICS_KEY, JSON.stringify(next));
  } catch (err) {
    void err;
  }
  window.dispatchEvent(new Event(TOPICS_EVENT));
}

export const teamTopicKey = (league: string, slug: string): string => `${league}:${slug}`;

export function useFollowedTopics(): {
  topics: FollowedTopics;
  toggleLeague: (league: string) => void;
  toggleTeam: (key: string) => void;
} {
  const core = useOptionalPlatformCore();
  const hasAccountSessionAuth = Boolean(core?.hasAccountSessionAuth);
  const [topics, setTopics] = useState<FollowedTopics>({ leagues: [], teams: [] });

  useSafeEffect(() => {
    const sync = (): void => setTopics(readTopics());
    sync();
    window.addEventListener(TOPICS_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(TOPICS_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const remotePrefsQuery = useAbortableJson<{
    preferences?: { followedTopics?: Partial<FollowedTopics> | null };
  }>("/api/me/preferences", { enabled: hasAccountSessionAuth });

  useSafeEffect(() => {
    const remoteRaw = remotePrefsQuery.data?.preferences?.followedTopics;
    if (!remoteRaw) return;
    const remote: FollowedTopics = {
      leagues: sanitizeTopicList(remoteRaw.leagues),
      teams: sanitizeTopicList(remoteRaw.teams),
    };
    setTopics(remote);
    cacheTopicsLocally(remote);
  }, [remotePrefsQuery.data]);

  const write = useCallback(
    (next: FollowedTopics) => {
      const prev = readTopics();
      setTopics(next);
      cacheTopicsLocally(next);
      if (!hasAccountSessionAuth) return;
      void (async () => {
        try {
          const res = await fetch("/api/me/preferences", {
            method: "PUT",
            credentials: "same-origin",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ followedTopics: next }),
          });
          if (!res.ok) throw new Error(String(res.status));
        } catch (err) {
          void err;
          setTopics(prev);
          cacheTopicsLocally(prev);
        }
      })();
    },
    [hasAccountSessionAuth],
  );

  const toggleLeague = useCallback(
    (league: string) => {
      const cur = readTopics();
      const nextLeagues = cur.leagues.includes(league)
        ? cur.leagues.filter((v) => v !== league)
        : [...cur.leagues, league].slice(0, TOPICS_MAX);
      write({ ...cur, leagues: nextLeagues });
    },
    [write],
  );

  const toggleTeam = useCallback(
    (key: string) => {
      const cur = readTopics();
      const nextTeams = cur.teams.includes(key)
        ? cur.teams.filter((v) => v !== key)
        : [...cur.teams, key].slice(0, TOPICS_MAX);
      write({ ...cur, teams: nextTeams });
    },
    [write],
  );

  return useMemo(
    () => ({
      topics,
      toggleLeague,
      toggleTeam,
    }),
    [toggleLeague, toggleTeam, topics],
  );
}
