"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  TOURNAMENT_STATUS_LABELS,
  computeBracketPlan,
  formatBracketSummary,
  formatClock,
  getGroupBalanceWarning,
} from "@/lib/tournament-rules";
import { LocalDateTime } from "@/components/LocalDateTime";

export interface AdminTournamentSummary {
  id: string;
  name: string;
  status: string;
  playerCount: number;
  registeredCount: number;
  groupCount: number;
  qualifiersPerGroup: number;
  clockLimitSeconds: number;
  clockIncrementSeconds: number;
  currentGroupRound: number;
  maxGroupRound: number;
  pendingGroupMatches: number;
  startsAt: string | null;
}

export function AdminDashboard({
  tournaments,
}: {
  tournaments: AdminTournamentSummary[];
}) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [playerCount, setPlayerCount] = useState(8);
  const [groupCount, setGroupCount] = useState(2);
  const [qualifiersPerGroup, setQualifiersPerGroup] = useState(2);
  const [clockMinutes, setClockMinutes] = useState(10);
  const [clockIncrementSeconds, setClockIncrementSeconds] = useState(5);
  const [armageddonMinutes, setArmageddonMinutes] = useState(3);
  const [armageddonIncrementSeconds, setArmageddonIncrementSeconds] =
    useState(2);
  const [roundWindowHours, setRoundWindowHours] = useState(48);
  const [startsAtLocal, setStartsAtLocal] = useState("");
  const [rated, setRated] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<{
    kind: "ok" | "error";
    text: string;
    id?: string;
  } | null>(null);
  const [success, setSuccess] = useState<{
    message: string;
    warning: string | null;
    id: string;
  } | null>(null);

  const bracketPlan =
    Number.isFinite(playerCount) &&
    Number.isFinite(groupCount) &&
    Number.isFinite(qualifiersPerGroup)
      ? computeBracketPlan(playerCount, groupCount, qualifiersPerGroup)
      : null;

  const bracketSummary =
    Number.isFinite(playerCount) &&
    Number.isFinite(groupCount) &&
    Number.isFinite(qualifiersPerGroup)
      ? formatBracketSummary(playerCount, groupCount, qualifiersPerGroup)
      : "";

  const balanceWarning =
    Number.isFinite(playerCount) && Number.isFinite(groupCount) && groupCount > 0
      ? getGroupBalanceWarning(playerCount, groupCount)
      : null;

  async function handleLogout() {
    await fetch("/api/admin/logout", { method: "POST" });
    router.refresh();
  }

  async function handleCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSuccess(null);
    setSubmitting(true);

    try {
      const startsAtIso = startsAtLocal
        ? new Date(startsAtLocal).toISOString()
        : null;

      const response = await fetch("/api/admin/tournaments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          playerCount,
          groupCount,
          qualifiersPerGroup,
          clockMinutes,
          clockIncrementSeconds,
          armageddonMinutes,
          armageddonIncrementSeconds,
          roundWindowHours,
          rated,
          startsAt: startsAtIso,
        }),
      });

      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
        warning?: string | null;
        tournament?: { id: string; name: string };
      };

      if (!response.ok || !payload.tournament) {
        setError(payload.error ?? "Impossible de créer le tournoi.");
        return;
      }

      setSuccess({
        message: `Tournoi « ${payload.tournament.name} » créé.`,
        warning: payload.warning ?? null,
        id: payload.tournament.id,
      });
      setName("");
      setStartsAtLocal("");
      router.refresh();
    } catch {
      setError("Erreur réseau. Veuillez réessayer.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDraw(tournament: AdminTournamentSummary) {
    setActionMessage(null);
    const incomplete = tournament.registeredCount < tournament.playerCount;
    const confirmation = incomplete
      ? `Lancer le tirage maintenant avec ${tournament.registeredCount} joueurs sur ${tournament.playerCount} prévus ? Les inscriptions seront fermées définitivement.`
      : `Lancer le tirage aléatoire des ${tournament.groupCount} poules ? Les inscriptions seront fermées définitivement.`;

    if (!window.confirm(confirmation)) return;

    setBusyKey(`draw:${tournament.id}`);
    try {
      const response = await fetch(
        `/api/admin/tournaments/${tournament.id}/draw`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ allowIncomplete: incomplete }),
        }
      );

      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
        createdChallenges?: number;
        roundOpenError?: string | null;
      };

      if (!response.ok) {
        setActionMessage({
          kind: "error",
          text: payload.error ?? "Impossible d'effectuer le tirage.",
        });
        return;
      }

      setActionMessage({
        kind: "ok",
        text: `Tirage des poules effectué pour « ${tournament.name} » — journée n°1 lancée (${payload.createdChallenges ?? 0} défis Lichess créés)${payload.roundOpenError ? `. Note : ${payload.roundOpenError}` : "."}`,
        id: tournament.id,
      });
      router.refresh();
    } catch {
      setActionMessage({
        kind: "error",
        text: "Erreur réseau lors du tirage.",
      });
    } finally {
      setBusyKey(null);
    }
  }

  async function handleOpenRound(tournament: AdminTournamentSummary) {
    setActionMessage(null);
    const nextRound = tournament.currentGroupRound + 1;
    if (
      !window.confirm(
        `Ouvrir la journée ${nextRound} et créer tous les défis Lichess correspondants pour « ${tournament.name} » ?`
      )
    ) {
      return;
    }

    setBusyKey(`round:${tournament.id}`);
    try {
      const response = await fetch(
        `/api/admin/tournaments/${tournament.id}/rounds/open`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ round: nextRound }),
        }
      );

      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
        round?: number;
        createdChallenges?: number;
      };

      if (!response.ok) {
        setActionMessage({
          kind: "error",
          text: payload.error ?? "Impossible d'ouvrir la journée.",
        });
        return;
      }

      setActionMessage({
        kind: "ok",
        text: `Journée n°${payload.round} ouverte (${payload.createdChallenges ?? 0} défis Lichess créés).`,
        id: tournament.id,
      });
      router.refresh();
    } catch {
      setActionMessage({
        kind: "error",
        text: "Erreur réseau lors de l'ouverture de la journée.",
      });
    } finally {
      setBusyKey(null);
    }
  }

  async function handleSync(tournament: AdminTournamentSummary) {
    setActionMessage(null);
    setBusyKey(`sync:${tournament.id}`);
    try {
      const response = await fetch("/api/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tournamentId: tournament.id, force: true }),
      });

      const payload = (await response.json().catch(() => ({}))) as {
        synced?: boolean;
        reason?: string;
        checkedGames?: number;
        updatedGames?: number;
        createdChallenges?: number;
      };

      if (!response.ok) {
        setActionMessage({
          kind: "error",
          text: payload.reason ?? "Erreur lors de la synchronisation.",
        });
        return;
      }

      setActionMessage({
        kind: "ok",
        text: `Actualisation terminée : ${payload.checkedGames ?? 0} partie(s) vérifiée(s), ${payload.updatedGames ?? 0} mise(s) à jour, ${payload.createdChallenges ?? 0} nouveau(x) défi(s).`,
        id: tournament.id,
      });
      router.refresh();
    } catch {
      setActionMessage({
        kind: "error",
        text: "Erreur réseau lors de l'actualisation.",
      });
    } finally {
      setBusyKey(null);
    }
  }

  async function handleStartKnockout(tournament: AdminTournamentSummary) {
    setActionMessage(null);
    if (
      !window.confirm(
        `Générer l'arbre final et créer la 1re partie de chaque confrontation pour « ${tournament.name} » ?`
      )
    ) {
      return;
    }

    setBusyKey(`ko:${tournament.id}`);
    try {
      const response = await fetch(
        `/api/admin/tournaments/${tournament.id}/start-knockout`,
        { method: "POST" }
      );

      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
        bracketSize?: number;
        bestThirdsCount?: number;
        createdChallenges?: number;
      };

      if (!response.ok) {
        setActionMessage({
          kind: "error",
          text: payload.error ?? "Impossible de lancer la phase finale.",
        });
        return;
      }

      setActionMessage({
        kind: "ok",
        text: `Phase finale lancée (${payload.bracketSize} qualifiés${payload.bestThirdsCount ? ` dont ${payload.bestThirdsCount} meilleurs 3e` : ""}, ${payload.createdChallenges ?? 0} défis créés).`,
        id: tournament.id,
      });
      router.refresh();
    } catch {
      setActionMessage({
        kind: "error",
        text: "Erreur réseau lors du lancement de la phase finale.",
      });
    } finally {
      setBusyKey(null);
    }
  }

  async function handleDelete(tournament: AdminTournamentSummary) {
    setActionMessage(null);
    const confirmation = `Supprimer définitivement « ${tournament.name} » ? Tous les joueurs, poules, matchs et résultats liés seront effacés.`;
    if (!window.confirm(confirmation)) return;

    setBusyKey(`delete:${tournament.id}`);
    try {
      const response = await fetch(`/api/admin/tournaments/${tournament.id}`, {
        method: "DELETE",
      });

      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
      };

      if (!response.ok) {
        setActionMessage({
          kind: "error",
          text: payload.error ?? "Impossible de supprimer le tournoi.",
        });
        return;
      }

      setActionMessage({
        kind: "ok",
        text: `Tournoi « ${tournament.name} » supprimé.`,
      });
      router.refresh();
    } catch {
      setActionMessage({
        kind: "error",
        text: "Erreur réseau lors de la suppression.",
      });
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <div className="space-y-10">
      <section className="flex flex-col gap-3 border-b border-line pb-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-ink">
            Administration
          </h1>
          <p className="text-sm text-ink-secondary">
            Création et pilotage des tournois Lichess.
          </p>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="w-fit rounded-md border border-line-strong bg-surface px-3 py-1.5 text-sm font-medium text-ink-secondary hover:bg-muted hover:text-ink transition-colors"
        >
          Déconnexion
        </button>
      </section>

      <section className="rounded-lg border border-line bg-surface p-6 space-y-5">
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-ink">
            Créer un nouveau tournoi
          </h2>
          <p className="text-xs text-ink-secondary">
            N doit être pair. Si G × Q n&apos;est pas une puissance de 2 (2, 4,
            8 ou 16), le système complète avec les meilleurs 3e lorsqu&apos;il y
            a suffisamment de poules.
          </p>
        </div>

        <form onSubmit={handleCreate} className="space-y-5">
          <div className="space-y-2">
            <label
              htmlFor="tournament-name"
              className="block text-sm font-medium text-ink"
            >
              Nom du tournoi
            </label>
            <input
              id="tournament-name"
              type="text"
              required
              minLength={3}
              maxLength={80}
              placeholder="Tournoi du Roi"
              value={name}
              onChange={(event) => setName(event.target.value)}
              className="w-full rounded-md border border-line-strong bg-surface px-4 py-3 text-xl font-semibold tracking-tight text-ink placeholder:text-ink-muted/70 outline-none focus:border-accent sm:text-2xl"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <label
                htmlFor="player-count"
                className="block text-sm font-medium text-ink"
              >
                Joueurs (N, pair)
              </label>
              <input
                id="player-count"
                type="number"
                min={2}
                max={128}
                step={1}
                required
                value={playerCount}
                onChange={(event) =>
                  setPlayerCount(Number.parseInt(event.target.value, 10) || 0)
                }
                className="w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink tabular-nums outline-none focus:border-accent"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="group-count"
                className="block text-sm font-medium text-ink"
              >
                Poules (G)
              </label>
              <input
                id="group-count"
                type="number"
                min={1}
                max={16}
                step={1}
                required
                value={groupCount}
                onChange={(event) =>
                  setGroupCount(Number.parseInt(event.target.value, 10) || 0)
                }
                className="w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink tabular-nums outline-none focus:border-accent"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="qualifiers-per-group"
                className="block text-sm font-medium text-ink"
              >
                Qualifiés / poule (Q)
              </label>
              <input
                id="qualifiers-per-group"
                type="number"
                min={1}
                max={8}
                step={1}
                required
                value={qualifiersPerGroup}
                onChange={(event) =>
                  setQualifiersPerGroup(
                    Number.parseInt(event.target.value, 10) || 0
                  )
                }
                className="w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink tabular-nums outline-none focus:border-accent"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <div className="space-y-1.5">
              <label
                htmlFor="clock-minutes"
                className="block text-xs font-medium text-ink-secondary"
              >
                Cadence (min)
              </label>
              <input
                id="clock-minutes"
                type="number"
                min={1}
                max={180}
                required
                value={clockMinutes}
                onChange={(event) =>
                  setClockMinutes(Number.parseInt(event.target.value, 10) || 0)
                }
                className="w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink tabular-nums outline-none focus:border-accent"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="clock-inc"
                className="block text-xs font-medium text-ink-secondary"
              >
                Incrément (s)
              </label>
              <input
                id="clock-inc"
                type="number"
                min={0}
                max={60}
                required
                value={clockIncrementSeconds}
                onChange={(event) =>
                  setClockIncrementSeconds(
                    Number.parseInt(event.target.value, 10) || 0
                  )
                }
                className="w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink tabular-nums outline-none focus:border-accent"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="arma-minutes"
                className="block text-xs font-medium text-ink-secondary"
              >
                Armageddon (min)
              </label>
              <input
                id="arma-minutes"
                type="number"
                min={1}
                max={30}
                required
                value={armageddonMinutes}
                onChange={(event) =>
                  setArmageddonMinutes(
                    Number.parseInt(event.target.value, 10) || 0
                  )
                }
                className="w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink tabular-nums outline-none focus:border-accent"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="arma-inc"
                className="block text-xs font-medium text-ink-secondary"
              >
                Armageddon inc. (s)
              </label>
              <input
                id="arma-inc"
                type="number"
                min={0}
                max={30}
                required
                value={armageddonIncrementSeconds}
                onChange={(event) =>
                  setArmageddonIncrementSeconds(
                    Number.parseInt(event.target.value, 10) || 0
                  )
                }
                className="w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink tabular-nums outline-none focus:border-accent"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="round-window"
                className="block text-xs font-medium text-ink-secondary"
              >
                Fenêtre journée (h)
              </label>
              <input
                id="round-window"
                type="number"
                min={1}
                max={168}
                required
                value={roundWindowHours}
                onChange={(event) =>
                  setRoundWindowHours(
                    Number.parseInt(event.target.value, 10) || 0
                  )
                }
                className="w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink tabular-nums outline-none focus:border-accent"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="starts-at"
              className="block text-sm font-medium text-ink"
            >
              Date et heure de début (optionnel)
            </label>
            <input
              id="starts-at"
              type="datetime-local"
              value={startsAtLocal}
              onChange={(event) => setStartsAtLocal(event.target.value)}
              className="w-full max-w-xs rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-accent"
            />
            <p className="text-xs text-ink-muted">
              Si renseignée, les inscriptions ouvrent tout de suite et le
              tournoi démarre automatiquement à cette date une fois complet.
              Sinon, il démarre dès la dernière inscription.
            </p>
          </div>

          <label className="flex items-center gap-2 text-sm text-ink-secondary">
            <input
              type="checkbox"
              checked={rated}
              onChange={(event) => setRated(event.target.checked)}
              className="h-4 w-4 rounded border-line-strong accent-accent"
            />
            Parties classées sur Lichess (décoché par défaut : amicales)
          </label>

          <div className="rounded-md border border-line bg-page px-3.5 py-2.5 text-xs text-ink-secondary tabular-nums space-y-1">
            <p className={bracketPlan?.valid ? "text-ink" : "text-red-800"}>
              Phase finale : {bracketSummary}
            </p>
            {balanceWarning ? (
              <p className="text-amber-800">{balanceWarning}</p>
            ) : null}
          </div>

          {error ? (
            <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
              {error}
            </p>
          ) : null}

          {success ? (
            <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-sm text-emerald-900 space-y-1">
              <p className="font-medium">{success.message}</p>
              {success.warning ? (
                <p className="text-xs text-amber-800">{success.warning}</p>
              ) : null}
              <p className="text-xs">
                <Link
                  href={`/t/${success.id}`}
                  className="font-medium underline underline-offset-4"
                >
                  Ouvrir la page du tournoi
                </Link>
              </p>
            </div>
          ) : null}

          <button
            type="submit"
            disabled={submitting}
            className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-white hover:bg-accent-hover disabled:opacity-60 transition-colors"
          >
            {submitting ? "Création..." : "Créer le tournoi"}
          </button>
        </form>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-ink">Tournois existants</h2>

        {actionMessage ? (
          <p
            className={
              actionMessage.kind === "ok"
                ? "rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900"
                : "rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
            }
          >
            {actionMessage.text}{" "}
            {actionMessage.id ? (
              <Link
                href={`/t/${actionMessage.id}`}
                className="font-medium underline underline-offset-4"
              >
                Ouvrir le tournoi
              </Link>
            ) : null}
          </p>
        ) : null}

        {tournaments.length === 0 ? (
          <p className="rounded-lg border border-line bg-surface p-6 text-sm text-ink-secondary">
            Aucun tournoi créé pour le moment.
          </p>
        ) : (
          <div className="divide-y divide-line rounded-lg border border-line bg-surface">
            {tournaments.map((tournament) => {
              const canDraw =
                tournament.status === "inscriptions" &&
                tournament.registeredCount >= tournament.groupCount * 2;
              const canOpenNextRound =
                tournament.status === "poules" &&
                (tournament.maxGroupRound === 0 ||
                  tournament.currentGroupRound < tournament.maxGroupRound);
              const canStartKnockout =
                tournament.status === "poules" &&
                tournament.maxGroupRound > 0 &&
                tournament.pendingGroupMatches === 0;
              const canSync =
                tournament.status === "poules" ||
                tournament.status === "phase_finale";

              return (
                <div
                  key={tournament.id}
                  className="flex flex-col gap-3 px-5 py-4 lg:flex-row lg:items-center lg:justify-between"
                >
                  <div className="space-y-1">
                    <Link
                      href={`/t/${tournament.id}`}
                      className="text-sm font-semibold text-ink hover:text-accent hover:underline"
                    >
                      {tournament.name}
                    </Link>
                    <p className="text-xs text-ink-secondary tabular-nums">
                      {tournament.registeredCount} / {tournament.playerCount}{" "}
                      inscrits · {tournament.groupCount} poules ·{" "}
                      {tournament.qualifiersPerGroup} qualifiés / poule ·
                      Cadence{" "}
                      {formatClock(
                        tournament.clockLimitSeconds,
                        tournament.clockIncrementSeconds
                      )}
                      {tournament.status === "poules" &&
                      tournament.maxGroupRound > 0
                        ? ` · Journée ${tournament.currentGroupRound}/${tournament.maxGroupRound}`
                        : ""}
                    </p>
                    {tournament.startsAt ? (
                      <p className="text-xs text-ink-muted">
                        Début prévu :{" "}
                        <LocalDateTime iso={tournament.startsAt} />
                      </p>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center rounded border border-line bg-page px-2.5 py-1 text-xs font-medium text-ink-secondary">
                      {TOURNAMENT_STATUS_LABELS[tournament.status] ??
                        tournament.status}
                    </span>

                    {tournament.status === "inscriptions" ? (
                      <>
                        <Link
                          href={`/t/${tournament.id}/inscription`}
                          className="text-xs font-medium text-accent underline underline-offset-4 hover:text-accent-hover"
                        >
                          Lien inscription
                        </Link>
                        <button
                          type="button"
                          disabled={
                            !canDraw || busyKey === `draw:${tournament.id}`
                          }
                          onClick={() => handleDraw(tournament)}
                          className="rounded-md bg-accent px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-hover disabled:opacity-50 transition-colors"
                        >
                          {busyKey === `draw:${tournament.id}`
                            ? "Tirage..."
                            : "Lancer le tirage"}
                        </button>
                      </>
                    ) : null}

                    {canOpenNextRound ? (
                      <button
                        type="button"
                        disabled={busyKey === `round:${tournament.id}`}
                        onClick={() => handleOpenRound(tournament)}
                        className="rounded-md bg-accent px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-hover disabled:opacity-50 transition-colors"
                      >
                        {busyKey === `round:${tournament.id}`
                          ? "Création défis..."
                          : `Ouvrir journée ${tournament.currentGroupRound + 1}`}
                      </button>
                    ) : null}

                    {canStartKnockout ? (
                      <button
                        type="button"
                        disabled={busyKey === `ko:${tournament.id}`}
                        onClick={() => handleStartKnockout(tournament)}
                        className="rounded-md bg-accent px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-hover disabled:opacity-50 transition-colors"
                      >
                        {busyKey === `ko:${tournament.id}`
                          ? "Lancement..."
                          : "Lancer phase finale"}
                      </button>
                    ) : null}

                    {canSync ? (
                      <button
                        type="button"
                        disabled={busyKey === `sync:${tournament.id}`}
                        onClick={() => handleSync(tournament)}
                        className="rounded-md border border-line-strong bg-surface px-3 py-1.5 text-xs font-medium text-ink-secondary hover:bg-muted hover:text-ink disabled:opacity-50 transition-colors"
                      >
                        {busyKey === `sync:${tournament.id}`
                          ? "Synchro..."
                          : "Actualiser"}
                      </button>
                    ) : null}

                    <Link
                      href={`/admin/tournois/${tournament.id}`}
                      className="rounded-md border border-line bg-surface px-3 py-1.5 text-xs font-medium text-ink-secondary hover:bg-muted hover:text-ink transition-colors"
                    >
                      Audit / Corriger
                    </Link>

                    <button
                      type="button"
                      disabled={busyKey === `delete:${tournament.id}`}
                      onClick={() => handleDelete(tournament)}
                      className="rounded-md border border-red-200 bg-surface px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50 transition-colors"
                    >
                      {busyKey === `delete:${tournament.id}`
                        ? "Suppression..."
                        : "Supprimer"}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
