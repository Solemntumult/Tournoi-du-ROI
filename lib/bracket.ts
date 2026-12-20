import { rankBestThirds, type StandingRow } from "./standings";
import { computeBracketPlan, getExtraQualifierLabel } from "./tournament-rules";

export type KnockoutPhase = "huitieme" | "quart" | "demi" | "finale";

export interface QualifiedSeed {
  playerId: string;
  displayName: string;
  lichessUsernameDisplay: string;
  groupId: string;
  groupName: string;
  groupRank: number; // 1 = 1er, 2 = 2e, 3 = meilleur 3e
  isBestThird: boolean;
}

export interface BracketMatchNode {
  tempId: string;
  phase: KnockoutPhase;
  round: number; // index dans le tour (1-indexed)
  bracketSlot: number; // position stable pour l'affichage de l'arbre
  playerA: QualifiedSeed | null;
  playerB: QualifiedSeed | null;
  nextTempId: string | null;
  nextMatchSlot: "a" | "b" | null;
}

const PHASE_BY_MATCH_COUNT: Record<number, KnockoutPhase> = {
  8: "huitieme",
  4: "quart",
  2: "demi",
  1: "finale",
};

export const PHASE_LABELS: Record<string, string> = {
  poule: "Phase de poules",
  seizieme: "Seizièmes de finale",
  huitieme: "Huitièmes de finale",
  quart: "Quarts de finale",
  demi: "Demi-finales",
  finale: "Finale",
  armageddon: "Armageddon",
};

/**
 * Retourne un libellé de lien clair selon la phase et le statut de la partie :
 * - en cours (les deux joueurs sont entrés dans la partie) : "Regarder ..."
 * - en attente / créée : "Aller vers ..."
 */
export function getGameActionLabel(
  phase: string,
  status: string,
  isArmageddon = false
): string {
  const isLive = status === "en_cours";
  if (isArmageddon || phase === "armageddon") {
    return isLive ? "Regarder l'Armageddon" : "Aller vers l'Armageddon";
  }

  switch (phase) {
    case "finale":
      return isLive ? "Regarder la finale" : "Aller vers la finale";
    case "demi":
      return isLive ? "Regarder la demi-finale" : "Aller vers la demi-finale";
    case "quart":
      return isLive ? "Regarder le quart" : "Aller vers le quart";
    case "huitieme":
      return isLive ? "Regarder le huitième" : "Aller vers le huitième";
    case "seizieme":
      return isLive ? "Regarder le seizième" : "Aller vers le seizième";
    default:
      return isLive ? "Regarder le match" : "Aller vers le match";
  }
}

/**
 * Sélectionne les qualifiés (top Q de chaque poule + meilleurs 3e si nécessaire).
 */
export function selectQualifiers(
  groups: ReadonlyArray<{ id: string; name: string; standings: StandingRow[] }>,
  qualifiersPerGroup: number
): {
  qualifiers: QualifiedSeed[];
  targetBracketSize: number;
  bestThirdsCount: number;
} {
  const totalPlayers = groups.reduce((acc, g) => acc + g.standings.length, 0);
  const plan = computeBracketPlan(
    totalPlayers,
    groups.length,
    qualifiersPerGroup
  );
  if (!plan.valid) {
    throw new Error(plan.reason ?? "Configuration de phase finale invalide.");
  }

  const qualifiers: QualifiedSeed[] = [];
  for (const group of groups) {
    for (let r = 0; r < qualifiersPerGroup; r += 1) {
      const row = group.standings[r];
      if (!row) {
        throw new Error(
          `La poule ${group.name} ne dispose pas assez de joueurs pour ${qualifiersPerGroup} qualifiés.`
        );
      }
      qualifiers.push({
        playerId: row.playerId,
        displayName: row.displayName,
        lichessUsernameDisplay: row.lichessUsernameDisplay,
        groupId: group.id,
        groupName: group.name,
        groupRank: r + 1,
        isBestThird: false,
      });
    }
  }

  if (plan.bestExtraNeeded > 0) {
    const standingsWithNames = groups.map((g) =>
      g.standings.map((s) => ({ ...s, groupName: g.name }))
    );
    const rankedThirds = rankBestThirds(standingsWithNames, qualifiersPerGroup);
    const selectedThirds = rankedThirds.slice(0, plan.bestExtraNeeded);
    if (selectedThirds.length < plan.bestExtraNeeded) {
      const rankLabel = getExtraQualifierLabel(qualifiersPerGroup, "plural");
      throw new Error(
        `Impossible de sélectionner ${plan.bestExtraNeeded} meilleurs ${rankLabel}.`
      );
    }
    for (const third of selectedThirds) {
      qualifiers.push({
        playerId: third.playerId,
        displayName: third.displayName,
        lichessUsernameDisplay: third.lichessUsernameDisplay,
        groupId: third.groupId,
        groupName: third.groupName ?? "",
        groupRank: qualifiersPerGroup + 1,
        isBestThird: true,
      });
    }
  }

  return {
    qualifiers,
    targetBracketSize: plan.targetBracketSize,
    bestThirdsCount: plan.bestExtraNeeded,
  };
}

/**
 * Construit les paires du premier tour en croisant les poules :
 * - le 1er d'une poule affronte le 2e (ou meilleur 3e) d'une autre poule
 * - deux joueurs d'une même poule sont séparés dans des moitiés opposées
 *   de l'arbre autant que possible.
 */
export function buildCrossedFirstRoundPairs(
  qualifiers: readonly QualifiedSeed[]
): Array<[QualifiedSeed, QualifiedSeed]> {
  const n = qualifiers.length;
  if (n === 2) {
    return [[qualifiers[0]!, qualifiers[1]!]];
  }

  const numPairs = n / 2;
  const firsts = qualifiers
    .filter((q) => q.groupRank === 1)
    .sort((a, b) => a.groupName.localeCompare(b.groupName));
  const others = qualifiers
    .filter((q) => q.groupRank > 1)
    .sort((a, b) => {
      if (a.groupRank !== b.groupRank) return b.groupRank - a.groupRank;
      return a.groupName.localeCompare(b.groupName);
    });

  // Cas classique : G poules, 2 qualifiés par poule (G = numPairs)
  // Placement croisé : (1A vs 2B, 1C vs 2D) d'un côté ; (1B vs 2A, 1D vs 2C) de l'autre
  // afin que 1A et 2A ne puissent se rencontrer qu'en finale.
  if (firsts.length === numPairs && others.length === numPairs && numPairs % 2 === 0) {
    const leftPairs: Array<[QualifiedSeed, QualifiedSeed]> = [];
    const rightPairs: Array<[QualifiedSeed, QualifiedSeed]> = [];

    for (let i = 0; i < numPairs; i += 2) {
      const f1 = firsts[i]!;
      const f2 = firsts[i + 1]!;
      const o1 = others.find((o) => o.groupId === f1.groupId);
      const o2 = others.find((o) => o.groupId === f2.groupId);

      if (o1 && o2) {
        leftPairs.push([f1, o2]);
        rightPairs.push([f2, o1]);
      }
    }

    if (leftPairs.length + rightPairs.length === numPairs) {
      return [...leftPairs, ...rightPairs];
    }
  }

  // Cas général (avec meilleurs 3e, ou Q != 2, ou 1 poule) :
  // appariement glouton évitant d'opposer deux joueurs de la même poule,
  // puis séparation dans les deux moitiés de l'arbre.
  const remaining = [...qualifiers].sort((a, b) => {
    if (a.groupRank !== b.groupRank) return a.groupRank - b.groupRank;
    return a.groupName.localeCompare(b.groupName);
  });

  const pairs: Array<[QualifiedSeed, QualifiedSeed]> = [];
  const used = new Set<string>();

  for (const seed of remaining) {
    if (used.has(seed.playerId)) continue;
    used.add(seed.playerId);

    // Préfère un adversaire d'une autre poule et d'un rang différent (le plus bas).
    let opponentIndex = -1;
    for (let j = remaining.length - 1; j >= 0; j -= 1) {
      const cand = remaining[j]!;
      if (used.has(cand.playerId)) continue;
      if (cand.groupId !== seed.groupId && cand.groupRank !== seed.groupRank) {
        opponentIndex = j;
        break;
      }
    }
    if (opponentIndex === -1) {
      for (let j = remaining.length - 1; j >= 0; j -= 1) {
        const cand = remaining[j]!;
        if (used.has(cand.playerId)) continue;
        if (cand.groupId !== seed.groupId) {
          opponentIndex = j;
          break;
        }
      }
    }
    if (opponentIndex === -1) {
      for (let j = remaining.length - 1; j >= 0; j -= 1) {
        const cand = remaining[j]!;
        if (!used.has(cand.playerId)) {
          opponentIndex = j;
          break;
        }
      }
    }

    if (opponentIndex !== -1) {
      const opponent = remaining[opponentIndex]!;
      used.add(opponent.playerId);
      pairs.push([seed, opponent]);
    }
  }

  // Place les paires contenant des coéquipiers de poule dans des moitiés opposées si possible.
  const left: Array<[QualifiedSeed, QualifiedSeed]> = [];
  const right: Array<[QualifiedSeed, QualifiedSeed]> = [];
  const leftGroups = new Set<string>();
  const rightGroups = new Set<string>();
  const halfPairs = numPairs / 2;

  for (const pair of pairs) {
    const groupsInPair = [pair[0].groupId, pair[1].groupId];
    const leftConflicts = groupsInPair.filter((g) => leftGroups.has(g)).length;
    const rightConflicts = groupsInPair.filter((g) => rightGroups.has(g)).length;

    const placeLeft =
      left.length < halfPairs &&
      (right.length >= halfPairs || leftConflicts <= rightConflicts);

    if (placeLeft) {
      left.push(pair);
      for (const g of groupsInPair) leftGroups.add(g);
    } else {
      right.push(pair);
      for (const g of groupsInPair) rightGroups.add(g);
    }
  }

  return [...left, ...right];
}

/**
 * Génère la structure complète de l'arbre d'élimination directe.
 */
export function buildBracketTree(
  qualifiers: readonly QualifiedSeed[]
): BracketMatchNode[] {
  const n = qualifiers.length;
  if (![2, 4, 8, 16].includes(n)) {
    throw new Error(
      `Taille de tableau invalide (${n}). Attendu : 2, 4, 8 ou 16.`
    );
  }

  const firstPairs = buildCrossedFirstRoundPairs(qualifiers);
  const allNodes: BracketMatchNode[] = [];

  let currentRoundNodes: BracketMatchNode[] = firstPairs.map((pair, idx) => {
    const phase = PHASE_BY_MATCH_COUNT[firstPairs.length]!;
    return {
      tempId: `${phase}-${idx + 1}`,
      phase,
      round: idx + 1,
      bracketSlot: idx + 1,
      playerA: pair[0],
      playerB: pair[1],
      nextTempId: null,
      nextMatchSlot: null,
    };
  });

  allNodes.push(...currentRoundNodes);

  while (currentRoundNodes.length > 1) {
    const nextCount = currentRoundNodes.length / 2;
    const nextPhase = PHASE_BY_MATCH_COUNT[nextCount]!;
    const nextRoundNodes: BracketMatchNode[] = [];

    for (let i = 0; i < nextCount; i += 1) {
      const node: BracketMatchNode = {
        tempId: `${nextPhase}-${i + 1}`,
        phase: nextPhase,
        round: i + 1,
        bracketSlot: i + 1,
        playerA: null,
        playerB: null,
        nextTempId: null,
        nextMatchSlot: null,
      };
      nextRoundNodes.push(node);

      const childA = currentRoundNodes[i * 2]!;
      const childB = currentRoundNodes[i * 2 + 1]!;
      childA.nextTempId = node.tempId;
      childA.nextMatchSlot = "a";
      childB.nextTempId = node.tempId;
      childB.nextMatchSlot = "b";
    }

    allNodes.push(...nextRoundNodes);
    currentRoundNodes = nextRoundNodes;
  }

  return allNodes;
}
