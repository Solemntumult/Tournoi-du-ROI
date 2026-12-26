"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  LEAGUE_MAX_PLAYERS,
  LEAGUE_MIN_PLAYERS,
  WEEKDAY_OPTIONS,
  formatLeagueClock,
  planLeagueScheduleDates,
} from "@/lib/league-schedule";
import { LocalDateTime } from "@/components/LocalDateTime";
import { DuelStatusBadge, LeagueStatusBadge } from "@/components/StatusBadge";

export interface AdminLeagueSummary {
  id: string;
  name: string;
  status: string;
  maxPlayers: number;
  registeredCount: number;
  clockLimitSeconds: number;
  clockIncrementSeconds: number;
  currentRound: number;
  totalRounds: number;
  startsAt: string;
  endsAt: string;
  isPaused: boolean;
  championName: string | null;
  championUsername: string | null;
  hasLinkedDuel: boolean;
}

export interface AdminDuelSummary {
  id: string;
  title: string;
  status: string;
  kingDisplayName: string;
  kingLichessUsernameDisplay: string;
  challengerDisplayName: string;
  challengerLichessUsernameDisplay: string;
  clockLimitSeconds: number;
  clockIncrementSeconds: number;
  scheduledAt: string | null;
  winnerDisplayName: string | null;
  isPaused: boolean;
}

export interface AdminKingSummary {
  displayName: string;
  lichessUsernameDisplay: string;
}

function toLocalDateInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate()
  )}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function AdminLeaguesDuelsSection({
  leagues,
  duels,
  reigningKing,
}: {
  leagues: AdminLeagueSummary[];
  duels: AdminDuelSummary[];
  reigningKing: AdminKingSummary | null;
}) {
  const router = useRouter();

  const [defaults] = useState(() => {
    const now = new Date();
    const regClose = new Date(now.getTime() + 2 * 24 * 60 * 60 * 1000);
    regClose.setHours(18, 0, 0, 0);
    const start = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000);
    start.setHours(8, 0, 0, 0);
    const end = new Date(start.getTime() + 28 * 24 * 60 * 60 * 1000);
    end.setHours(23, 59, 0, 0);
    return {
      regClose: toLocalDateInput(regClose),
      start: toLocalDateInput(start),
      end: toLocalDateInput(end),
    };
  });

  // Formulaire Ligue des Challengers
  const [leagueName, setLeagueName] = useState("");
  const [maxPlayers, setMaxPlayers] = useState(8);
  const [leagueMinutes, setLeagueMinutes] = useState(10);
  const [leagueInc, setLeagueInc] = useState(5);
  const [regClosesLocal, setRegClosesLocal] = useState(defaults.regClose);
  const [startsAtLocal, setStartsAtLocal] = useState(defaults.start);
  const [endsAtLocal, setEndsAtLocal] = useState(defaults.end);
  const [matchDays, setMatchDays] = useState<number[]>([3, 5, 0]); // Mer, Ven, Dim
  const [matchTime, setMatchTime] = useState("20:00");
  const [allowDoubleHeader, setAllowDoubleHeader] = useState(true);
  const [graceMinutes, setGraceMinutes] = useState(15);
  const [windowHours, setWindowHours] = useState(24);
  const [leagueRated, setLeagueRated] = useState(false);

  const [creatingLeague, setCreatingLeague] = useState(false);
  const [leagueMsg, setLeagueMsg] = useState<{
    kind: "ok" | "error";
    text: string;
  } | null>(null);

  // Formulaire Duel pour le Trône
  const eligibleFinishedLeagues = leagues.filter(
    (l) => l.status === "terminee" && l.championName && !l.hasLinkedDuel
  );
  const [duelTitle, setDuelTitle] = useState("Duel pour le Trône");
  const [selectedLeagueId, setSelectedLeagueId] = useState(
    eligibleFinishedLeagues[0]?.id ?? ""
  );
  const [kingName, setKingName] = useState(reigningKing?.displayName ?? "");
  const [kingUsername, setKingUsername] = useState(
    reigningKing?.lichessUsernameDisplay ?? ""
  );
  const [challengerName, setChallengerName] = useState("");
  const [challengerUsername, setChallengerUsername] = useState("");
  const [duelMinutes, setDuelMinutes] = useState(10);
  const [duelInc, setDuelInc] = useState(5);
  const [duelArmaMin, setDuelArmaMin] = useState(3);
  const [duelArmaInc, setDuelArmaInc] = useState(2);
  const [duelScheduledLocal, setDuelScheduledLocal] = useState("");
  const [startDuelNow, setStartDuelNow] = useState(false);
  const [creatingDuel, setCreatingDuel] = useState(false);
  const [duelMsg, setDuelMsg] = useState<{
    kind: "ok" | "error";
    text: string;
  } | null>(null);

  const [busyKey, setBusyKey] = useState<string | null>(null);

  const [matchHourStr, matchMinStr] = matchTime.split(":");
  const matchTimeHour = Number.parseInt(matchHourStr ?? "20", 10) || 20;
  const matchTimeMinute = Number.parseInt(matchMinStr ?? "0", 10) || 0;
  const tzOffset =
    typeof window !== "undefined" ? new Date().getTimezoneOffset() : -60;

  const schedulePreview =
    startsAtLocal &&
    endsAtLocal &&
    !Number.isNaN(Date.parse(startsAtLocal)) &&
    !Number.isNaN(Date.parse(endsAtLocal))
      ? planLeagueScheduleDates({
          playerCount: maxPlayers,
          startsAt: new Date(startsAtLocal),
          endsAt: new Date(endsAtLocal),
          matchDays,
          matchTimeHour,
          matchTimeMinute,
          timezoneOffsetMinutes: tzOffset,
          allowDoubleHeader,
          gracePeriodMinutes: graceMinutes,
          roundWindowHours: windowHours,
        })
      : null;

  function toggleWeekday(day: number) {
    setMatchDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]
    );
  }

  async function handleCreateLeague(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLeagueMsg(null);
    setCreatingLeague(true);

    try {
      const response = await fetch("/api/admin/leagues", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: leagueName,
          maxPlayers,
          clockMinutes: leagueMinutes,
          clockIncrementSeconds: leagueInc,
          rated: leagueRated,
          registrationClosesAt: new Date(regClosesLocal).toISOString(),
          startsAt: new Date(startsAtLocal).toISOString(),
          endsAt: new Date(endsAtLocal).toISOString(),
          matchDays,
          matchTimeHour,
          matchTimeMinute,
          timezoneOffsetMinutes: new Date().getTimezoneOffset(),
          allowDoubleHeader,
          gracePeriodMinutes: graceMinutes,
          roundWindowHours: windowHours,
        }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
        league?: { name: string };
      };
      if (!response.ok || !payload.league) {
        setLeagueMsg({
          kind: "error",
          text: payload.error ?? "Impossible de créer la ligue.",
        });
        return;
      }

      setLeagueMsg({
        kind: "ok",
        text: `Ligue « ${payload.league.name} » créée.`,
      });
      setLeagueName("");
      router.refresh();
    } catch {
      setLeagueMsg({ kind: "error", text: "Erreur réseau." });
    } finally {
      setCreatingLeague(false);
    }
  }

  async function handleLeagueAction(
    key: string,
    url: string,
    method: "POST" | "DELETE",
    confirmText?: string,
    body?: Record<string, unknown>
  ) {
    if (confirmText && !window.confirm(confirmText)) return;
    setLeagueMsg(null);
    setBusyKey(key);
    try {
      const res = await fetch(url, {
        method,
        ...(body
          ? {
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(body),
            }
          : {}),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        error?: string;
        reason?: string;
      };
      if (!res.ok) {
        setLeagueMsg({
          kind: "error",
          text: payload.error ?? payload.reason ?? "Action impossible.",
        });
        return;
      }
      setLeagueMsg({ kind: "ok", text: "Action exécutée avec succès." });
      router.refresh();
    } catch {
      setLeagueMsg({ kind: "error", text: "Erreur réseau." });
    } finally {
      setBusyKey(null);
    }
  }

  async function handleCreateDuel(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setDuelMsg(null);
    setCreatingDuel(true);

    try {
      const response = await fetch("/api/admin/duels", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: duelTitle,
          leagueId: selectedLeagueId || null,
          ...(kingName.trim() ? { kingDisplayName: kingName.trim() } : {}),
          ...(kingUsername.trim()
            ? { kingLichessUsername: kingUsername.trim() }
            : {}),
          ...(!selectedLeagueId && challengerName.trim()
            ? { challengerDisplayName: challengerName.trim() }
            : {}),
          ...(!selectedLeagueId && challengerUsername.trim()
            ? { challengerLichessUsername: challengerUsername.trim() }
            : {}),
          clockMinutes: duelMinutes,
          clockIncrementSeconds: duelInc,
          armageddonMinutes: duelArmaMin,
          armageddonIncrementSeconds: duelArmaInc,
          rated: false,
          scheduledAt: duelScheduledLocal
            ? new Date(duelScheduledLocal).toISOString()
            : null,
          startImmediately: startDuelNow,
        }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
        duel?: { title: string };
      };
      if (!response.ok || !payload.duel) {
        setDuelMsg({
          kind: "error",
          text: payload.error ?? "Impossible de créer le duel.",
        });
        return;
      }
      setDuelMsg({
        kind: "ok",
        text: `Duel « ${payload.duel.title} » créé.`,
      });
      setSelectedLeagueId("");
      setChallengerName("");
      setChallengerUsername("");
      router.refresh();
    } catch {
      setDuelMsg({ kind: "error", text: "Erreur réseau." });
    } finally {
      setCreatingDuel(false);
    }
  }

  async function handleDuelAction(
    key: string,
    url: string,
    method: "POST" | "DELETE",
    confirmText?: string,
    body?: Record<string, unknown>
  ) {
    if (confirmText && !window.confirm(confirmText)) return;
    setDuelMsg(null);
    setBusyKey(key);
    try {
      const res = await fetch(url, {
        method,
        ...(body
          ? {
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(body),
            }
          : {}),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        error?: string;
        reason?: string;
      };
      if (!res.ok) {
        setDuelMsg({
          kind: "error",
          text: payload.error ?? payload.reason ?? "Action impossible.",
        });
        return;
      }
      setDuelMsg({ kind: "ok", text: "Action exécutée avec succès." });
      router.refresh();
    } catch {
      setDuelMsg({ kind: "error", text: "Erreur réseau." });
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <div className="space-y-10 border-t-2 border-line pt-10">
      {/* === SECTION 1 : LIGUE DES CHALLENGERS === */}
      <section className="space-y-5">
        <div className="space-y-1">
          <p className="tdr-label text-gold">Championnat mensuel</p>
          <h2 className="font-display text-2xl font-semibold text-ink sm:text-3xl">
            Ligue des Challengers
          </h2>
        </div>

        <details className="tdr-sec">
          <summary>
            <span>Créer une Ligue des Challengers</span>
            <span className="tdr-sec-meta on tabular-nums">
              {maxPlayers} joueurs · {leagueMinutes}+{leagueInc} ·{" "}
              {schedulePreview?.valid
                ? `${schedulePreview.totalRounds} journées`
                : "Planning à ajuster"}
            </span>
          </summary>

          <div className="tdr-sec-body">
            <form onSubmit={handleCreateLeague} className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-4">
                <div className="space-y-2 sm:col-span-2">
                  <label htmlFor="league-name" className="tdr-label">
                    Nom de la ligue
                  </label>
                  <input
                    id="league-name"
                    type="text"
                    required
                    minLength={3}
                    maxLength={80}
                    placeholder="Ex. Ligue des Challengers — Janvier"
                    value={leagueName}
                    onChange={(e) => setLeagueName(e.target.value)}
                    className="tdr-input"
                  />
                </div>

                <div className="space-y-2">
                  <label htmlFor="league-max-players" className="tdr-label">
                    Max joueurs ({LEAGUE_MIN_PLAYERS}–{LEAGUE_MAX_PLAYERS})
                  </label>
                  <input
                    id="league-max-players"
                    type="number"
                    min={LEAGUE_MIN_PLAYERS}
                    max={LEAGUE_MAX_PLAYERS}
                    required
                    value={maxPlayers}
                    onChange={(e) =>
                      setMaxPlayers(Number.parseInt(e.target.value, 10) || 4)
                    }
                    className="tdr-input tabular-nums"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-2">
                    <label htmlFor="league-min" className="tdr-label">
                      Cadence (min)
                    </label>
                    <input
                      id="league-min"
                      type="number"
                      min={1}
                      max={60}
                      required
                      value={leagueMinutes}
                      onChange={(e) =>
                        setLeagueMinutes(
                          Number.parseInt(e.target.value, 10) || 1
                        )
                      }
                      className="tdr-input tabular-nums"
                    />
                  </div>
                  <div className="space-y-2">
                    <label htmlFor="league-inc" className="tdr-label">
                      Incr. (s)
                    </label>
                    <input
                      id="league-inc"
                      type="number"
                      min={0}
                      max={60}
                      required
                      value={leagueInc}
                      onChange={(e) =>
                        setLeagueInc(Number.parseInt(e.target.value, 10) || 0)
                      }
                      className="tdr-input tabular-nums"
                    />
                  </div>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div className="space-y-2">
                  <label htmlFor="league-reg-close" className="tdr-label">
                    Clôture des inscriptions
                  </label>
                  <input
                    id="league-reg-close"
                    type="datetime-local"
                    required
                    value={regClosesLocal}
                    onChange={(e) => setRegClosesLocal(e.target.value)}
                    className="tdr-input"
                  />
                </div>
                <div className="space-y-2">
                  <label htmlFor="league-start" className="tdr-label">
                    Début de la ligue
                  </label>
                  <input
                    id="league-start"
                    type="datetime-local"
                    required
                    value={startsAtLocal}
                    onChange={(e) => setStartsAtLocal(e.target.value)}
                    className="tdr-input"
                  />
                </div>
                <div className="space-y-2">
                  <label htmlFor="league-end" className="tdr-label">
                    Fin de la ligue
                  </label>
                  <input
                    id="league-end"
                    type="datetime-local"
                    required
                    value={endsAtLocal}
                    onChange={(e) => setEndsAtLocal(e.target.value)}
                    className="tdr-input"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <p className="tdr-label">Jours de match dans la semaine</p>
                <div className="flex flex-wrap gap-2">
                  {WEEKDAY_OPTIONS.map((day) => {
                    const active = matchDays.includes(day.value);
                    return (
                      <button
                        key={day.value}
                        type="button"
                        onClick={() => toggleWeekday(day.value)}
                        className={`rounded-[9px] border-2 px-3 py-1.5 text-xs font-semibold transition-colors ${
                          active
                            ? "border-gold-border bg-gold-soft text-gold"
                            : "border-line-strong bg-surface text-ink-secondary hover:text-ink"
                        }`}
                      >
                        {day.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-4 items-end">
                <div className="space-y-2">
                  <label htmlFor="league-time" className="tdr-label">
                    Heure officielle
                  </label>
                  <input
                    id="league-time"
                    type="time"
                    required
                    value={matchTime}
                    onChange={(e) => setMatchTime(e.target.value)}
                    className="tdr-input tabular-nums"
                  />
                </div>
                <div className="space-y-2">
                  <label htmlFor="league-grace" className="tdr-label">
                    Grâce forfait (min)
                  </label>
                  <input
                    id="league-grace"
                    type="number"
                    min={5}
                    max={60}
                    required
                    value={graceMinutes}
                    onChange={(e) =>
                      setGraceMinutes(
                        Number.parseInt(e.target.value, 10) || 15
                      )
                    }
                    className="tdr-input tabular-nums"
                  />
                </div>
                <div className="space-y-2">
                  <label htmlFor="league-window" className="tdr-label">
                    Fenêtre journée (h)
                  </label>
                  <input
                    id="league-window"
                    type="number"
                    min={4}
                    max={72}
                    required
                    value={windowHours}
                    onChange={(e) =>
                      setWindowHours(Number.parseInt(e.target.value, 10) || 24)
                    }
                    className="tdr-input tabular-nums"
                  />
                </div>
                <label className="flex items-center gap-2 text-xs text-ink-secondary cursor-pointer pb-2.5">
                  <input
                    type="checkbox"
                    checked={allowDoubleHeader}
                    onChange={(e) => setAllowDoubleHeader(e.target.checked)}
                    className="h-4 w-4 accent-gold"
                  />
                  2 journées / soir si besoin
                </label>
              </div>

              <label className="flex items-center gap-2 text-sm text-ink-secondary cursor-pointer">
                <input
                  type="checkbox"
                  checked={leagueRated}
                  onChange={(e) => setLeagueRated(e.target.checked)}
                  className="h-4 w-4 accent-gold"
                />
                Parties classées sur Lichess
              </label>

              {schedulePreview ? (
                <div className="rounded-[12px] border-2 border-line-strong bg-surface px-4 py-3 text-xs leading-relaxed">
                  {schedulePreview.valid ? (
                    <p className="text-ink">
                      Aperçu pour {maxPlayers} joueurs :{" "}
                      <strong>{schedulePreview.totalRounds} journées</strong>{" "}
                      aller-retour sur{" "}
                      <strong>{schedulePreview.availableDaysCount}</strong>{" "}
                      jours disponibles
                      {schedulePreview.doubleHeaderDaysCount > 0
                        ? ` (${schedulePreview.doubleHeaderDaysCount} soirée(s) à 2 matchs)`
                        : ""}
                      .
                    </p>
                  ) : (
                    <p className="text-loss font-medium">
                      {schedulePreview.reason}
                    </p>
                  )}
                </div>
              ) : null}

              <div className="flex flex-wrap justify-end gap-2.5">
                <button
                  type="submit"
                  disabled={creatingLeague}
                  className="tdr-btn-primary"
                >
                  {creatingLeague ? "Création..." : "Créer la Ligue"}
                </button>
              </div>
            </form>
          </div>
        </details>

        {leagueMsg ? (
          <p
            className={
              leagueMsg.kind === "ok"
                ? "tdr-note tdr-note-ok text-win"
                : "tdr-note tdr-note-ko"
            }
          >
            {leagueMsg.text}
          </p>
        ) : null}

        {leagues.length > 0 ? (
          <div className="divide-y divide-line tdr-card overflow-hidden">
            {leagues.map((league) => {
              const canLaunch =
                league.status === "inscriptions" &&
                !league.isPaused &&
                league.registeredCount >= LEAGUE_MIN_PLAYERS;

              return (
                <div
                  key={league.id}
                  className="flex flex-col gap-3 px-5 py-4 lg:flex-row lg:items-center lg:justify-between"
                >
                  <div className="space-y-1">
                    <Link
                      href={`/ligue/${league.id}`}
                      className="font-display text-xl font-semibold text-ink hover:text-gold hover:underline"
                    >
                      {league.name}
                    </Link>
                    <p className="text-xs text-ink-secondary tabular-nums">
                      {league.registeredCount} / {league.maxPlayers} joueurs ·{" "}
                      Cadence{" "}
                      {formatLeagueClock(
                        league.clockLimitSeconds,
                        league.clockIncrementSeconds
                      )}
                      {league.totalRounds > 0
                        ? ` · Journée ${league.currentRound}/${league.totalRounds}`
                        : ""}
                      {league.championName
                        ? ` · Challenger : ${league.championName}`
                        : ""}
                    </p>
                    <p className="text-xs text-ink-muted">
                      <LocalDateTime iso={league.startsAt} /> →{" "}
                      <LocalDateTime iso={league.endsAt} />
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <LeagueStatusBadge
                      status={league.status}
                      paused={league.isPaused}
                    />

                    {league.status === "inscriptions" ? (
                      <>
                        <Link
                          href={`/ligue/${league.id}/inscription`}
                          className="text-xs font-medium text-gold underline underline-offset-4 px-1"
                        >
                          Lien inscription
                        </Link>
                        <button
                          type="button"
                          disabled={
                            !canLaunch || busyKey === `l-launch:${league.id}`
                          }
                          onClick={() =>
                            handleLeagueAction(
                              `l-launch:${league.id}`,
                              `/api/admin/leagues/${league.id}/launch`,
                              "POST",
                              `Clôturer les inscriptions et générer le calendrier aller-retour de « ${league.name} » avec ${league.registeredCount} joueurs ?`
                            )
                          }
                          className="tdr-btn-primary tdr-btn-sm"
                        >
                          Lancer calendrier
                        </button>
                      </>
                    ) : null}

                    {league.status !== "terminee" ? (
                      <button
                        type="button"
                        disabled={busyKey === `l-pause:${league.id}`}
                        onClick={() =>
                          handleLeagueAction(
                            `l-pause:${league.id}`,
                            `/api/admin/leagues/${league.id}/pause`,
                            "POST",
                            undefined,
                            { paused: !league.isPaused }
                          )
                        }
                        className="tdr-btn-secondary tdr-btn-sm"
                      >
                        {league.isPaused ? "Reprendre" : "Pause"}
                      </button>
                    ) : null}

                    {league.status === "en_cours" ? (
                      <button
                        type="button"
                        disabled={busyKey === `l-sync:${league.id}`}
                        onClick={() =>
                          handleLeagueAction(
                            `l-sync:${league.id}`,
                            "/api/sync",
                            "POST",
                            undefined,
                            { leagueId: league.id, force: true }
                          )
                        }
                        className="tdr-btn-secondary tdr-btn-sm"
                      >
                        Actualiser
                      </button>
                    ) : null}

                    <Link
                      href={`/admin/ligues/${league.id}`}
                      className="tdr-btn-secondary tdr-btn-sm"
                    >
                      Audit / Corriger
                    </Link>

                    <button
                      type="button"
                      disabled={busyKey === `l-del:${league.id}`}
                      onClick={() =>
                        handleLeagueAction(
                          `l-del:${league.id}`,
                          `/api/admin/leagues/${league.id}`,
                          "DELETE",
                          `Supprimer définitivement la ligue « ${league.name} » ?`
                        )
                      }
                      className="tdr-btn-danger tdr-btn-sm"
                    >
                      Supprimer
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : null}
      </section>

      {/* === SECTION 2 : DUEL POUR LE TRÔNE (ROI VS CHALLENGER) === */}
      <section className="space-y-5">
        <div className="space-y-1">
          <p className="tdr-label text-gold">
            Défi du Mois · 6 parties + Armageddon
          </p>
          <h2 className="font-display text-2xl font-semibold text-ink sm:text-3xl">
            Duels pour le Trône
          </h2>
        </div>

        <details className="tdr-sec">
          <summary>
            <span>Créer un Duel pour le Trône</span>
            <span className="tdr-sec-meta on tabular-nums">
              6 parties · {duelMinutes}+{duelInc} · Armageddon {duelArmaMin}+
              {duelArmaInc}
            </span>
          </summary>

          <div className="tdr-sec-body">
            <form onSubmit={handleCreateDuel} className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <label htmlFor="duel-title" className="tdr-label">
                    Titre du duel
                  </label>
                  <input
                    id="duel-title"
                    type="text"
                    required
                    minLength={3}
                    maxLength={80}
                    value={duelTitle}
                    onChange={(e) => setDuelTitle(e.target.value)}
                    className="tdr-input"
                  />
                </div>

                <div className="space-y-2">
                  <label htmlFor="duel-league" className="tdr-label">
                    Lier à une Ligue terminée (optionnel)
                  </label>
                  <select
                    id="duel-league"
                    value={selectedLeagueId}
                    onChange={(e) => setSelectedLeagueId(e.target.value)}
                    className="tdr-input"
                  >
                    <option value="">Saisie manuelle du Challenger</option>
                    {eligibleFinishedLeagues.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name} — {l.championName} (@{l.championUsername})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <label htmlFor="duel-king-name" className="tdr-label">
                    Roi en titre (nom affiché)
                  </label>
                  <input
                    id="duel-king-name"
                    type="text"
                    placeholder="Détecté automatiquement si un Roi existe"
                    value={kingName}
                    onChange={(e) => setKingName(e.target.value)}
                    className="tdr-input"
                  />
                </div>
                <div className="space-y-2">
                  <label htmlFor="duel-king-user" className="tdr-label">
                    Roi en titre (pseudo Lichess)
                  </label>
                  <input
                    id="duel-king-user"
                    type="text"
                    placeholder="Pseudo Lichess"
                    value={kingUsername}
                    onChange={(e) => setKingUsername(e.target.value)}
                    className="tdr-input"
                  />
                </div>
              </div>

              {!selectedLeagueId ? (
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <label htmlFor="duel-chal-name" className="tdr-label">
                      Challenger (nom affiché)
                    </label>
                    <input
                      id="duel-chal-name"
                      type="text"
                      required={!selectedLeagueId}
                      value={challengerName}
                      onChange={(e) => setChallengerName(e.target.value)}
                      className="tdr-input"
                    />
                  </div>
                  <div className="space-y-2">
                    <label htmlFor="duel-chal-user" className="tdr-label">
                      Challenger (pseudo Lichess)
                    </label>
                    <input
                      id="duel-chal-user"
                      type="text"
                      required={!selectedLeagueId}
                      value={challengerUsername}
                      onChange={(e) => setChallengerUsername(e.target.value)}
                      className="tdr-input"
                    />
                  </div>
                </div>
              ) : null}

              <div className="grid gap-4 sm:grid-cols-5">
                <div className="space-y-2">
                  <label htmlFor="duel-minutes" className="tdr-label">
                    Cadence (min)
                  </label>
                  <input
                    id="duel-minutes"
                    type="number"
                    min={1}
                    max={180}
                    value={duelMinutes}
                    onChange={(e) =>
                      setDuelMinutes(Number.parseInt(e.target.value, 10) || 10)
                    }
                    className="tdr-input tabular-nums"
                  />
                </div>
                <div className="space-y-2">
                  <label htmlFor="duel-inc" className="tdr-label">
                    Incr. (s)
                  </label>
                  <input
                    id="duel-inc"
                    type="number"
                    min={0}
                    max={60}
                    value={duelInc}
                    onChange={(e) =>
                      setDuelInc(Number.parseInt(e.target.value, 10) || 0)
                    }
                    className="tdr-input tabular-nums"
                  />
                </div>
                <div className="space-y-2">
                  <label htmlFor="duel-arma-min" className="tdr-label">
                    Armageddon (min)
                  </label>
                  <input
                    id="duel-arma-min"
                    type="number"
                    min={1}
                    max={30}
                    value={duelArmaMin}
                    onChange={(e) =>
                      setDuelArmaMin(Number.parseInt(e.target.value, 10) || 3)
                    }
                    className="tdr-input tabular-nums"
                  />
                </div>
                <div className="space-y-2">
                  <label htmlFor="duel-arma-inc" className="tdr-label">
                    Arma. incr. (s)
                  </label>
                  <input
                    id="duel-arma-inc"
                    type="number"
                    min={0}
                    max={30}
                    value={duelArmaInc}
                    onChange={(e) =>
                      setDuelArmaInc(Number.parseInt(e.target.value, 10) || 2)
                    }
                    className="tdr-input tabular-nums"
                  />
                </div>
                <div className="space-y-2">
                  <label htmlFor="duel-scheduled" className="tdr-label">
                    Coup d&apos;envoi (opt.)
                  </label>
                  <input
                    id="duel-scheduled"
                    type="datetime-local"
                    value={duelScheduledLocal}
                    onChange={(e) => setDuelScheduledLocal(e.target.value)}
                    className="tdr-input"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-sm text-ink-secondary cursor-pointer">
                <input
                  type="checkbox"
                  checked={startDuelNow}
                  onChange={(e) => setStartDuelNow(e.target.checked)}
                  className="h-4 w-4 accent-gold"
                />
                Lancer la Partie 1 sur Lichess immédiatement après la création
              </label>

              <div className="flex flex-wrap justify-end gap-2.5">
                <button
                  type="submit"
                  disabled={creatingDuel}
                  className="tdr-btn-primary"
                >
                  {creatingDuel ? "Création..." : "Créer le Duel pour le Trône"}
                </button>
              </div>
            </form>
          </div>
        </details>

        {duelMsg ? (
          <p
            className={
              duelMsg.kind === "ok"
                ? "tdr-note tdr-note-ok text-win"
                : "tdr-note tdr-note-ko"
            }
          >
            {duelMsg.text}
          </p>
        ) : null}

        {duels.length > 0 ? (
          <div className="divide-y divide-line tdr-card overflow-hidden">
            {duels.map((duel) => (
              <div
                key={duel.id}
                className="flex flex-col gap-3 px-5 py-4 lg:flex-row lg:items-center lg:justify-between"
              >
                <div className="space-y-1">
                  <Link
                    href={`/duels/${duel.id}`}
                    className="font-display text-xl font-semibold text-ink hover:text-gold hover:underline"
                  >
                    {duel.title}
                  </Link>
                  <p className="text-xs text-ink-secondary">
                    <strong className="text-gold">{duel.kingDisplayName}</strong>{" "}
                    (@{duel.kingLichessUsernameDisplay}) vs{" "}
                    <strong className="text-ink">
                      {duel.challengerDisplayName}
                    </strong>{" "}
                    (@{duel.challengerLichessUsernameDisplay}) ·{" "}
                    {formatLeagueClock(
                      duel.clockLimitSeconds,
                      duel.clockIncrementSeconds
                    )}
                    {duel.winnerDisplayName
                      ? ` · Vainqueur : ${duel.winnerDisplayName}`
                      : ""}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <DuelStatusBadge status={duel.status} paused={duel.isPaused} />

                  {duel.status === "en_attente" && !duel.isPaused ? (
                    <button
                      type="button"
                      disabled={busyKey === `d-start:${duel.id}`}
                      onClick={() =>
                        handleDuelAction(
                          `d-start:${duel.id}`,
                          `/api/admin/duels/${duel.id}/start`,
                          "POST",
                          `Lancer le Duel « ${duel.title} » et créer la Partie 1 sur Lichess ?`
                        )
                      }
                      className="tdr-btn-primary tdr-btn-sm"
                    >
                      Lancer Partie 1
                    </button>
                  ) : null}

                  {duel.status !== "termine" ? (
                    <button
                      type="button"
                      disabled={busyKey === `d-pause:${duel.id}`}
                      onClick={() =>
                        handleDuelAction(
                          `d-pause:${duel.id}`,
                          `/api/admin/duels/${duel.id}/pause`,
                          "POST",
                          undefined,
                          { paused: !duel.isPaused }
                        )
                      }
                      className="tdr-btn-secondary tdr-btn-sm"
                    >
                      {duel.isPaused ? "Reprendre" : "Pause"}
                    </button>
                  ) : null}

                  {duel.status === "en_cours" ? (
                    <button
                      type="button"
                      disabled={busyKey === `d-sync:${duel.id}`}
                      onClick={() =>
                        handleDuelAction(
                          `d-sync:${duel.id}`,
                          "/api/sync",
                          "POST",
                          undefined,
                          { duelId: duel.id, force: true }
                        )
                      }
                      className="tdr-btn-secondary tdr-btn-sm"
                    >
                      Actualiser
                    </button>
                  ) : null}

                  <Link
                    href={`/admin/duels/${duel.id}`}
                    className="tdr-btn-secondary tdr-btn-sm"
                  >
                    Audit / Corriger
                  </Link>

                  <button
                    type="button"
                    disabled={busyKey === `d-del:${duel.id}`}
                    onClick={() =>
                      handleDuelAction(
                        `d-del:${duel.id}`,
                        `/api/admin/duels/${duel.id}`,
                        "DELETE",
                        `Supprimer définitivement le Duel « ${duel.title} » ?`
                      )
                    }
                    className="tdr-btn-danger tdr-btn-sm"
                  >
                    Supprimer
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : null}
      </section>
    </div>
  );
}
