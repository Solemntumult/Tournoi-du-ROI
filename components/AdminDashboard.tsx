"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  computeBracketPlan,
  estimateGroupStageTiming,
  formatBracketSummary,
  formatClock,
  getExtraQualifierLabel,
  getGroupBalanceWarning,
} from "@/lib/tournament-rules";
import { LocalDateTime } from "@/components/LocalDateTime";
import { TournamentStatusBadge } from "@/components/StatusBadge";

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
  isPaused: boolean;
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

  const groupTiming =
    Number.isFinite(playerCount) &&
    Number.isFinite(groupCount) &&
    Number.isFinite(clockMinutes) &&
    Number.isFinite(clockIncrementSeconds)
      ? estimateGroupStageTiming(
          playerCount,
          groupCount,
          clockMinutes,
          clockIncrementSeconds
        )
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
        text: `Tirage des poules effectué pour « ${tournament.name} » — matchs n°1 lancés (${payload.createdChallenges ?? 0} défis Lichess créés)${payload.roundOpenError ? `. Note : ${payload.roundOpenError}` : "."}`,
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
        `Lancer tous les matchs n°${nextRound} (toutes poules confondues) et créer les défis Lichess correspondants pour « ${tournament.name} » ?`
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
          text: payload.error ?? "Impossible de lancer les matchs.",
        });
        return;
      }

      setActionMessage({
        kind: "ok",
        text: `Matchs n°${payload.round} lancés (${payload.createdChallenges ?? 0} défis Lichess créés).`,
        id: tournament.id,
      });
      router.refresh();
    } catch {
      setActionMessage({
        kind: "error",
        text: "Erreur réseau lors du lancement des matchs.",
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

      const extraLabel = getExtraQualifierLabel(
        tournament.qualifiersPerGroup,
        "short"
      );
      setActionMessage({
        kind: "ok",
        text: `Phase finale lancée (${payload.bracketSize} qualifiés${payload.bestThirdsCount ? ` dont ${payload.bestThirdsCount} meilleurs ${extraLabel}` : ""}, ${payload.createdChallenges ?? 0} défis créés).`,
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

  async function handleTogglePause(tournament: AdminTournamentSummary) {
    setActionMessage(null);
    const nextPaused = !tournament.isPaused;
    const confirmation = nextPaused
      ? `Mettre « ${tournament.name} » en pause ? Les parties déjà lancées peuvent se terminer, mais aucun nouveau match ni tour suivant ne sera déclenché jusqu'à la reprise.`
      : `Reprendre « ${tournament.name} » ? La synchronisation va vérifier les résultats et relancer la suite du tournoi (et recréer les liens expirés si besoin).`;

    if (!window.confirm(confirmation)) return;

    setBusyKey(`pause:${tournament.id}`);
    try {
      const response = await fetch(
        `/api/admin/tournaments/${tournament.id}/pause`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ paused: nextPaused }),
        }
      );

      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
        paused?: boolean;
        resetExpiredGames?: number;
        syncResult?: {
          createdChallenges?: number;
        } | null;
      };

      if (!response.ok) {
        setActionMessage({
          kind: "error",
          text: payload.error ?? "Impossible de modifier l'état de pause.",
        });
        return;
      }

      if (payload.paused) {
        setActionMessage({
          kind: "ok",
          text: `Tournoi « ${tournament.name} » mis en pause. Aucun nouveau match ne démarrera avant la reprise.`,
          id: tournament.id,
        });
      } else {
        const created = payload.syncResult?.createdChallenges ?? 0;
        const reset = payload.resetExpiredGames ?? 0;
        setActionMessage({
          kind: "ok",
          text: `Tournoi « ${tournament.name} » repris${reset > 0 ? ` (${reset} lien(s) expiré(s) réinitialisé(s))` : ""}${created > 0 ? ` — ${created} nouveau(x) défi(s) Lichess créé(s).` : "."}`,
          id: tournament.id,
        });
      }
      router.refresh();
    } catch {
      setActionMessage({
        kind: "error",
        text: "Erreur réseau lors du changement d'état de pause.",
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
    <div className="space-y-10 animate-reveal">
      <section className="flex flex-col gap-3 border-b border-line pb-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-gold">
            Espace organisateur
          </p>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
            Administration
          </h1>
          <p className="text-sm text-ink-secondary">
            Création et pilotage des tournois Lichess.
          </p>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="tdr-btn-secondary w-fit px-3.5 py-1.5 text-sm"
        >
          Déconnexion
        </button>
      </section>

      <section className="tdr-card p-6 space-y-5">
        <div className="space-y-1">
          <h2 className="font-display text-2xl font-semibold text-ink">
            Créer un nouveau tournoi
          </h2>
          <p className="text-xs text-ink-secondary">
            N doit être pair. Si G × Q n&apos;est pas une puissance de 2 (2, 4,
            8 ou 16), le système complète avec les meilleurs repêchés
            lorsqu&apos;il y a suffisamment de poules et de joueurs.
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
              className="tdr-input px-4 py-3 font-display text-2xl font-semibold sm:text-3xl"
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
                className="tdr-input tabular-nums"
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
                className="tdr-input tabular-nums"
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
                className="tdr-input tabular-nums"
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
                className="tdr-input tabular-nums"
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
                className="tdr-input tabular-nums"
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
                className="tdr-input tabular-nums"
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
                className="tdr-input tabular-nums"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="round-window"
                className="block text-xs font-medium text-ink-secondary"
              >
                Expiration défi (h)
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
                className="tdr-input tabular-nums"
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
              className="tdr-input max-w-xs"
            />
            <p className="text-xs text-ink-muted">
              Si renseignée, les inscriptions ouvrent tout de suite et le
              tournoi démarre automatiquement à cette date une fois complet.
              Sinon, il démarre dès la dernière inscription.
            </p>
          </div>

          <label className="flex items-center gap-2.5 text-sm text-ink-secondary cursor-pointer">
            <input
              type="checkbox"
              checked={rated}
              onChange={(event) => setRated(event.target.checked)}
              className="h-4 w-4 rounded border-line-strong bg-surface accent-gold"
            />
            Parties classées sur Lichess (décoché par défaut : amicales)
          </label>

          <div className="rounded-lg border border-line bg-surface px-4 py-3 text-xs text-ink-secondary tabular-nums space-y-1">
            <p className={bracketPlan?.valid ? "text-ink" : "text-loss"}>
              Phase finale : {bracketSummary}
            </p>
            {groupTiming ? (
              <p className="text-ink-secondary">
                Poules simultanées : {groupTiming.totalRounds} séries de matchs
                ({groupTiming.matchesPerRound} matchs lancés en même temps par
                série
                {groupTiming.hasByePerRound ? ", 1 repos par poule impaire" : ""}
                ) · Durée max estimée :{" "}
                <strong className="text-ink">
                  {groupTiming.maxDurationLabel}
                </strong>
                .
              </p>
            ) : null}
            {balanceWarning ? (
              <p className="text-gold">{balanceWarning}</p>
            ) : null}
          </div>

          {error ? (
            <p className="rounded-md border border-loss-border bg-loss-soft px-3.5 py-2.5 text-sm text-loss">
              {error}
            </p>
          ) : null}

          {success ? (
            <div className="rounded-md border border-win-border bg-win-soft px-4 py-3 text-sm text-ink space-y-1">
              <p className="font-medium text-win">{success.message}</p>
              {success.warning ? (
                <p className="text-xs text-gold">{success.warning}</p>
              ) : null}
              <p className="text-xs">
                <Link
                  href={`/t/${success.id}`}
                  className="font-medium text-gold underline underline-offset-4"
                >
                  Ouvrir la page du tournoi
                </Link>
              </p>
            </div>
          ) : null}

          <button
            type="submit"
            disabled={submitting}
            className="tdr-btn-primary px-5 py-2.5 text-sm"
          >
            {submitting ? "Création..." : "Créer le tournoi"}
          </button>
        </form>
      </section>

      <section className="space-y-4">
        <h2 className="font-display text-2xl font-semibold text-ink">
          Tournois existants
        </h2>

        {actionMessage ? (
          <p
            className={
              actionMessage.kind === "ok"
                ? "rounded-md border border-win-border bg-win-soft px-3.5 py-2.5 text-sm text-win"
                : "rounded-md border border-loss-border bg-loss-soft px-3.5 py-2.5 text-sm text-loss"
            }
          >
            {actionMessage.text}{" "}
            {actionMessage.id ? (
              <Link
                href={`/t/${actionMessage.id}`}
                className="font-medium text-gold underline underline-offset-4"
              >
                Ouvrir le tournoi
              </Link>
            ) : null}
          </p>
        ) : null}

        {tournaments.length === 0 ? (
          <p className="tdr-card p-6 text-sm text-ink-secondary">
            Aucun tournoi créé pour le moment.
          </p>
        ) : (
          <div className="divide-y divide-line tdr-card overflow-hidden">
            {tournaments.map((tournament) => {
              const canDraw =
                tournament.status === "inscriptions" &&
                !tournament.isPaused &&
                tournament.registeredCount >= tournament.groupCount * 2;
              const canOpenNextRound =
                tournament.status === "poules" &&
                !tournament.isPaused &&
                (tournament.maxGroupRound === 0 ||
                  tournament.currentGroupRound < tournament.maxGroupRound);
              const canStartKnockout =
                tournament.status === "poules" &&
                !tournament.isPaused &&
                tournament.maxGroupRound > 0 &&
                tournament.pendingGroupMatches === 0;
              const canPause = tournament.status !== "termine";
              const canSync =
                tournament.status === "poules" ||
                tournament.status === "phase_finale";

              return (
                <div
                  key={tournament.id}
                  className="flex flex-col gap-3 px-5 py-4 lg:flex-row lg:items-center lg:justify-between hover:bg-card-hover/40 transition-colors"
                >
                  <div className="space-y-1">
                    <Link
                      href={`/t/${tournament.id}`}
                      className="font-display text-xl font-semibold text-ink hover:text-gold hover:underline"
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
                        ? ` · Match n°${tournament.currentGroupRound}/${tournament.maxGroupRound}`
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
                    <TournamentStatusBadge
                      status={tournament.status}
                      paused={tournament.isPaused}
                      compact
                    />

                    {tournament.status === "inscriptions" ? (
                      <>
                        <Link
                          href={`/t/${tournament.id}/inscription`}
                          className="text-xs font-medium text-gold underline underline-offset-4 hover:text-gold-hover px-1"
                        >
                          Lien inscription
                        </Link>
                        <button
                          type="button"
                          disabled={
                            !canDraw || busyKey === `draw:${tournament.id}`
                          }
                          onClick={() => handleDraw(tournament)}
                          className="tdr-btn-primary px-3 py-1.5 text-xs"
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
                        className="tdr-btn-primary px-3 py-1.5 text-xs"
                      >
                        {busyKey === `round:${tournament.id}`
                          ? "Création défis..."
                          : `Lancer match n°${tournament.currentGroupRound + 1}`}
                      </button>
                    ) : null}

                    {canStartKnockout ? (
                      <button
                        type="button"
                        disabled={busyKey === `ko:${tournament.id}`}
                        onClick={() => handleStartKnockout(tournament)}
                        className="tdr-btn-primary px-3 py-1.5 text-xs"
                      >
                        {busyKey === `ko:${tournament.id}`
                          ? "Lancement..."
                          : "Lancer phase finale"}
                      </button>
                    ) : null}

                    {canPause ? (
                      <button
                        type="button"
                        disabled={busyKey === `pause:${tournament.id}`}
                        onClick={() => handleTogglePause(tournament)}
                        className={
                          tournament.isPaused
                            ? "tdr-btn-primary px-3 py-1.5 text-xs"
                            : "inline-flex items-center justify-center rounded-md border border-gold-border bg-gold-soft px-3 py-1.5 text-xs font-medium text-gold hover:bg-gold/20 disabled:opacity-50 transition-colors"
                        }
                      >
                        {busyKey === `pause:${tournament.id}`
                          ? tournament.isPaused
                            ? "Reprise..."
                            : "Pause..."
                          : tournament.isPaused
                            ? "Reprendre"
                            : "Mettre en pause"}
                      </button>
                    ) : null}

                    {canSync ? (
                      <button
                        type="button"
                        disabled={busyKey === `sync:${tournament.id}`}
                        onClick={() => handleSync(tournament)}
                        className="tdr-btn-secondary px-3 py-1.5 text-xs"
                      >
                        {busyKey === `sync:${tournament.id}`
                          ? "Synchro..."
                          : "Actualiser"}
                      </button>
                    ) : null}

                    <Link
                      href={`/admin/tournois/${tournament.id}`}
                      className="tdr-btn-secondary px-3 py-1.5 text-xs"
                    >
                      Audit / Corriger
                    </Link>

                    <button
                      type="button"
                      disabled={busyKey === `delete:${tournament.id}`}
                      onClick={() => handleDelete(tournament)}
                      className="inline-flex items-center justify-center rounded-md border border-loss-border bg-surface px-3 py-1.5 text-xs font-medium text-loss hover:bg-loss-soft disabled:opacity-50 transition-colors"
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
