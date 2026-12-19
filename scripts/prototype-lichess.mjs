/**
 * Script CLI de prototype Lichess (étape 2).
 *
 * Usage :
 *   node --env-file=.env.local scripts/prototype-lichess.mjs create Jomvh Hako_Kratos
 *   node --env-file=.env.local scripts/prototype-lichess.mjs read <gameId>
 *   node --env-file=.env.local scripts/prototype-lichess.mjs cancel <gameId>
 */

const BASE_URL = "https://lichess.org";
const DEFAULT_RULES = "noRematch,noGiveTime,noClaimWin,noEarlyDraw";

function requireToken() {
  const token = process.env.LICHESS_API_TOKEN?.trim();
  if (!token) {
    console.error("Erreur : LICHESS_API_TOKEN manquant dans l'environnement.");
    process.exit(1);
  }
  return token;
}

async function createChallenge(white, black) {
  const token = requireToken();
  const expiresAt = Date.now() + 24 * 60 * 60 * 1000;

  const body = new URLSearchParams({
    rated: "false",
    "clock.limit": "180",
    "clock.increment": "2",
    users: `${white},${black}`,
    expiresAt: String(expiresAt),
    name: "Prototype Tournoi - Test",
    rules: DEFAULT_RULES,
  });

  const res = await fetch(`${BASE_URL}/api/challenge/open`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body: body.toString(),
  });

  const text = await res.text();
  if (!res.ok) {
    console.error(`Erreur HTTP ${res.status}:`, text);
    process.exit(1);
  }

  const data = JSON.parse(text);
  console.log(JSON.stringify(data, null, 2));
}

async function readGame(gameId) {
  console.log("--- GET /game/export/{gameId} ---");
  const singleRes = await fetch(
    `${BASE_URL}/game/export/${encodeURIComponent(gameId)}?moves=false&pgnInJson=false`,
    { headers: { Accept: "application/json" } }
  );
  console.log("HTTP:", singleRes.status);
  if (singleRes.ok) {
    const g = await singleRes.json();
    console.log(
      JSON.stringify(
        {
          id: g.id,
          status: g.status,
          winner: g.winner ?? null,
          rated: g.rated,
          white: g.players?.white?.user?.name ?? null,
          black: g.players?.black?.user?.name ?? null,
        },
        null,
        2
      )
    );
  } else {
    console.log(await singleRes.text());
  }

  console.log("\n--- POST /api/games/export/_ids ---");
  const batchRes = await fetch(
    `${BASE_URL}/api/games/export/_ids?moves=false&pgnInJson=false`,
    {
      method: "POST",
      headers: {
        "Content-Type": "text/plain",
        Accept: "application/x-ndjson",
      },
      body: gameId,
    }
  );
  console.log("HTTP:", batchRes.status);
  const ndjson = (await batchRes.text()).trim();
  console.log(ndjson || "(vide — la partie n'a peut-être pas encore démarré)");
}

async function cancelChallenge(gameId) {
  const token = requireToken();
  const res = await fetch(
    `${BASE_URL}/api/challenge/${encodeURIComponent(gameId)}/cancel`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
      },
    }
  );
  console.log("Cancel HTTP:", res.status, await res.text());
}

const [cmd, arg1, arg2] = process.argv.slice(2);
if (cmd === "create" && arg1 && arg2) {
  await createChallenge(arg1, arg2);
} else if (cmd === "read" && arg1) {
  await readGame(arg1);
} else if (cmd === "cancel" && arg1) {
  await cancelChallenge(arg1);
} else {
  console.error(
    "Usage:\n  create <white> <black>\n  read <gameId>\n  cancel <gameId>"
  );
  process.exit(1);
}
