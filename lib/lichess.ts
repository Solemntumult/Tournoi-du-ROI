/**
 * Client minimal pour l'API officielle Lichess (https://lichess.org/api).
 * Usage strictement côté serveur : ne jamais importer depuis un composant client.
 * Aucun jeton n'est journalisé ni exposé dans les messages d'erreur.
 */

const LICHESS_BASE_URL = "https://lichess.org";
const EXPORT_IDS_MAX_BATCH = 300;
const FINISHED_EXCLUSIONS = new Set(["created", "started"]);

export const DEFAULT_TOURNAMENT_RULES = [
  "noRematch",
  "noGiveTime",
  "noClaimWin",
  "noEarlyDraw",
] as const;

export type LichessRule = (typeof DEFAULT_TOURNAMENT_RULES)[number];

export class LichessApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly details?: string
  ) {
    super(message);
    this.name = "LichessApiError";
  }
}

export class LichessRateLimitError extends LichessApiError {
  constructor(public readonly retryAfterSeconds: number = 60) {
    super(
      `Limite de débit Lichess atteinte (HTTP 429). Réessayer dans ${retryAfterSeconds}s.`,
      429
    );
    this.name = "LichessRateLimitError";
  }
}

export interface LichessUser {
  id: string;
  username: string;
  disabled?: boolean;
  tosViolation?: boolean;
}

export interface CreateOpenChallengeInput {
  whiteUsername: string;
  blackUsername: string;
  clockLimitSeconds: number;
  clockIncrementSeconds: number;
  rated?: boolean;
  expiresAtMs?: number;
  name?: string;
  rules?: readonly LichessRule[];
}

export interface LichessOpenChallenge {
  id: string;
  url: string;
  urlWhite?: string;
  urlBlack?: string;
  status?: string;
  rated?: boolean;
  variant?: { key?: string; name?: string };
  timeControl?: { type?: string; limit?: number; increment?: number };
}

export interface LichessGamePlayer {
  user?: {
    id?: string;
    name?: string;
  };
}

export interface LichessGameExport {
  id: string;
  status: string;
  winner?: "white" | "black";
  rated?: boolean;
  variant?: string;
  players?: {
    white?: LichessGamePlayer;
    black?: LichessGamePlayer;
  };
}

function getApiToken(): string {
  const token = process.env.LICHESS_API_TOKEN?.trim();
  if (!token) {
    throw new Error(
      "Variable d'environnement LICHESS_API_TOKEN manquante côté serveur."
    );
  }
  return token;
}

function handleRateLimit(response: Response): void {
  if (response.status === 429) {
    const header = response.headers.get("retry-after");
    const parsed = header ? Number.parseInt(header, 10) : NaN;
    const waitSeconds =
      Number.isFinite(parsed) && parsed > 60 ? parsed : 60;
    throw new LichessRateLimitError(waitSeconds);
  }
}

/**
 * Vérifie qu'un compte Lichess existe et n'est pas désactivé.
 * Retourne null si le compte n'existe pas (HTTP 404).
 */
export async function fetchLichessUser(
  username: string
): Promise<LichessUser | null> {
  const clean = username.trim();
  if (!clean) {
    return null;
  }

  const response = await fetch(
    `${LICHESS_BASE_URL}/api/user/${encodeURIComponent(clean)}`,
    {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store",
    }
  );

  handleRateLimit(response);

  if (response.status === 404) {
    return null;
  }
  if (!response.ok) {
    throw new LichessApiError(
      `Erreur Lichess lors de la vérification du compte (${response.status}).`,
      response.status
    );
  }

  const data = (await response.json()) as Partial<LichessUser>;
  if (!data.id || !data.username) {
    throw new LichessApiError(
      "Réponse inattendue de Lichess pour le profil utilisateur.",
      502
    );
  }

  return {
    id: data.id,
    username: data.username,
    disabled: data.disabled,
    tosViolation: data.tosViolation,
  };
}

/**
 * Crée un défi ouvert restreint à deux comptes Lichess via le paramètre `users`.
 * Le premier identifiant (`whiteUsername`) reçoit les Blancs.
 */
export async function createOpenChallenge(
  input: CreateOpenChallengeInput
): Promise<LichessOpenChallenge> {
  const token = getApiToken();
  const body = new URLSearchParams();

  body.set("rated", input.rated ? "true" : "false");
  body.set("clock.limit", String(input.clockLimitSeconds));
  body.set("clock.increment", String(input.clockIncrementSeconds));
  body.set("users", `${input.whiteUsername.trim()},${input.blackUsername.trim()}`);

  if (input.expiresAtMs !== undefined) {
    body.set("expiresAt", String(Math.floor(input.expiresAtMs)));
  }
  if (input.name) {
    body.set("name", input.name);
  }
  const rules = input.rules ?? DEFAULT_TOURNAMENT_RULES;
  if (rules.length > 0) {
    body.set("rules", rules.join(","));
  }

  const response = await fetch(`${LICHESS_BASE_URL}/api/challenge/open`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body: body.toString(),
    cache: "no-store",
  });

  handleRateLimit(response);

  if (!response.ok) {
    const errorText = await response.text().catch(() => "");
    throw new LichessApiError(
      `Échec de la création du défi Lichess (${response.status}).`,
      response.status,
      errorText.slice(0, 300)
    );
  }

  const raw = (await response.json()) as {
    challenge?: LichessOpenChallenge;
    id?: string;
    url?: string;
    urlWhite?: string;
    urlBlack?: string;
    status?: string;
    rated?: boolean;
    variant?: { key?: string; name?: string };
    timeControl?: { type?: string; limit?: number; increment?: number };
  };

  // Selon la version de la réponse Lichess, les champs peuvent être à la racine
  // ou sous une clé `challenge`.
  const target = raw.challenge ?? raw;
  if (!target.id || !target.url) {
    throw new LichessApiError(
      "Réponse inattendue de Lichess lors de la création du défi.",
      502
    );
  }

  return {
    id: target.id,
    url: target.url,
    urlWhite: target.urlWhite ?? raw.urlWhite,
    urlBlack: target.urlBlack ?? raw.urlBlack,
    status: target.status,
    rated: target.rated,
    variant: target.variant,
    timeControl: target.timeControl,
  };
}

/**
 * Annule un défi ouvert (nécessite le jeton du compte créateur).
 */
export async function cancelChallenge(challengeId: string): Promise<boolean> {
  const token = getApiToken();
  const response = await fetch(
    `${LICHESS_BASE_URL}/api/challenge/${encodeURIComponent(challengeId)}/cancel`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
      },
      cache: "no-store",
    }
  );

  handleRateLimit(response);
  return response.ok;
}

/**
 * Lit le statut d'un défi ouvert via GET /api/challenge/{challengeId}/show.
 * Retourne null si le défi n'est plus en attente (HTTP 404).
 */
export async function fetchChallengeStatus(
  challengeId: string
): Promise<{ status: string } | null> {
  const token = process.env.LICHESS_API_TOKEN?.trim();
  const headers: Record<string, string> = { Accept: "application/json" };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(
    `${LICHESS_BASE_URL}/api/challenge/${encodeURIComponent(challengeId)}/show`,
    {
      method: "GET",
      headers,
      cache: "no-store",
    }
  );

  handleRateLimit(response);

  if (response.status === 404) {
    return null;
  }
  if (!response.ok) {
    return null;
  }

  const data = (await response.json()) as { status?: string };
  if (!data.status) return null;
  return { status: data.status };
}

/**
 * Lit l'état d'une partie unique. Retourne null si la partie n'existe pas encore
 * ou a expiré sans avoir été jouée (HTTP 404).
 */
export async function exportGame(
  gameId: string
): Promise<LichessGameExport | null> {
  const response = await fetch(
    `${LICHESS_BASE_URL}/game/export/${encodeURIComponent(gameId)}?moves=false&pgnInJson=false&ongoing=true`,
    {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store",
    }
  );

  handleRateLimit(response);

  if (response.status === 404) {
    return null;
  }
  if (!response.ok) {
    throw new LichessApiError(
      `Erreur Lichess lors de la lecture de la partie (${response.status}).`,
      response.status
    );
  }

  return (await response.json()) as LichessGameExport;
}

/**
 * Lit plusieurs parties par lots séquentiels (maximum 300 IDs par requête Lichess).
 */
export async function exportGamesByIds(
  gameIds: string[]
): Promise<Map<string, LichessGameExport>> {
  const uniqueIds = Array.from(
    new Set(gameIds.map((id) => id.trim()).filter(Boolean))
  );
  const results = new Map<string, LichessGameExport>();

  for (let i = 0; i < uniqueIds.length; i += EXPORT_IDS_MAX_BATCH) {
    const batch = uniqueIds.slice(i, i + EXPORT_IDS_MAX_BATCH);
    const response = await fetch(
      `${LICHESS_BASE_URL}/api/games/export/_ids?moves=false&pgnInJson=false&ongoing=true`,
      {
        method: "POST",
        headers: {
          "Content-Type": "text/plain",
          Accept: "application/x-ndjson",
        },
        body: batch.join(","),
        cache: "no-store",
      }
    );

    handleRateLimit(response);

    if (!response.ok) {
      throw new LichessApiError(
        `Erreur Lichess lors de la lecture groupée (${response.status}).`,
        response.status
      );
    }

    const text = await response.text();
    for (const line of text.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const parsed = JSON.parse(trimmed) as LichessGameExport;
      if (parsed.id) {
        results.set(parsed.id, parsed);
      }
    }
  }

  return results;
}

export interface LichessUserStatus {
  id: string;
  name: string;
  online: boolean;
  playing: boolean;
}

const USERS_STATUS_MAX_BATCH = 100;

/**
 * Récupère le statut en ligne en temps réel d'un lot d'utilisateurs Lichess
 * via GET /api/users/status?ids=... (1 requête par tranche de 100 pseudos).
 */
export async function fetchUsersStatus(
  usernames: string[]
): Promise<Map<string, LichessUserStatus>> {
  const uniqueIds = Array.from(
    new Set(usernames.map((u) => u.trim().toLowerCase()).filter(Boolean))
  );
  const results = new Map<string, LichessUserStatus>();

  for (let i = 0; i < uniqueIds.length; i += USERS_STATUS_MAX_BATCH) {
    const batch = uniqueIds.slice(i, i + USERS_STATUS_MAX_BATCH);
    const response = await fetch(
      `${LICHESS_BASE_URL}/api/users/status?ids=${batch.map(encodeURIComponent).join(",")}`,
      {
        method: "GET",
        headers: { Accept: "application/json" },
        cache: "no-store",
      }
    );

    handleRateLimit(response);

    if (!response.ok) {
      throw new LichessApiError(
        `Erreur Lichess lors de la vérification de présence (${response.status}).`,
        response.status
      );
    }

    const list = (await response.json()) as Array<{
      id?: string;
      name?: string;
      online?: boolean;
      playing?: boolean;
    }>;

    for (const item of list) {
      if (!item.id) continue;
      results.set(item.id.toLowerCase(), {
        id: item.id,
        name: item.name ?? item.id,
        online: Boolean(item.online),
        playing: Boolean(item.playing),
      });
    }
  }

  return results;
}

/**
 * Détermine si un statut Lichess correspond à une partie terminée.
 */
export function isLichessGameFinished(status: string): boolean {
  return !FINISHED_EXCLUSIONS.has(status);
}

/**
 * Convertit le résultat brut Lichess en résultat normalisé (white | black | draw).
 * Retourne null si la partie n'est pas encore terminée.
 */
export function normalizeLichessResult(
  game: Pick<LichessGameExport, "status" | "winner">
): "white" | "black" | "draw" | null {
  if (!isLichessGameFinished(game.status)) {
    return null;
  }
  if (game.winner === "white" || game.winner === "black") {
    return game.winner;
  }
  return "draw";
}
