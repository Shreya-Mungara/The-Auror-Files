const BASE_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

// --- Game Setup & Lobby ---
export async function createGame() {
  const res = await fetch(`${BASE_URL}/api/game/create`, { method: "POST" });
  if (!res.ok) throw new Error("Failed to create game lobby");
  return res.json(); // { session_id, message }
}

export async function joinGame(sessionId: string, playerName: string) {
  const res = await fetch(`${BASE_URL}/api/game/${sessionId}/join`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ player_name: playerName }),
  });
  if (!res.ok) {
    const err = await res.json();
    throw new Error(err.detail || "Failed to join game");
  }
  return res.json(); // { message, assigned_role }
}

export async function getGameStatus(sessionId: string) {
  const res = await fetch(`${BASE_URL}/api/game/${sessionId}/status`);
  if (!res.ok) throw new Error("Session not found");
  return res.json(); // { session_id, status, players }
}

export async function setPlayerReady(sessionId: string, playerName: string) {
  const res = await fetch(`${BASE_URL}/api/game/${sessionId}/ready/${playerName}`, { method: "POST" });
  if (!res.ok) throw new Error("Failed to set ready status");
  return res.json();
}

export async function startGame(sessionId: string) {
  const res = await fetch(`${BASE_URL}/api/game/${sessionId}/start`, { method: "POST" });
  if (!res.ok) {
    const err = await res.json();
    throw new Error(err.detail || "Cannot start game yet");
  }
  return res.json();
}

// --- Player Intel & Dynamic Clues ---
export async function getPlayerPrivateInfo(sessionId: string, playerName: string) {
  const res = await fetch(`${BASE_URL}/api/game/${sessionId}/player/${playerName}`);
  if (!res.ok) throw new Error("Failed to fetch player private info");
  return res.json(); // { player_name, role, alibi, secret_whisper }
}

export async function getPlayerClue(sessionId: string, playerName: string) {
  const res = await fetch(`${BASE_URL}/api/game/${sessionId}/clue/${encodeURIComponent(playerName)}`);
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.detail || "Failed to fetch player clue and dossier.");
  }
  return res.json();
}

export async function getPublicFiles(sessionId: string) {
  const res = await fetch(`${BASE_URL}/api/game/${sessionId}/public-files`);
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.detail || "Failed to fetch public case files.");
  }
  return res.json();
}

export async function revealPlayerAlibi(sessionId: string, playerName: string) {
  const res = await fetch(`${BASE_URL}/api/game/${sessionId}/reveal-alibi`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ player_name: playerName }),
  });
  if (!res.ok) {
    const errData = await res.json();
    throw new Error(errData.detail || "Failed to reveal alibi.");
  }
  return res.json();
}

// --- Accusations ---
export async function submitAccusation(sessionId: string, playerName: string, culprit: string, method: string) {
  const res = await fetch(`${BASE_URL}/api/game/${sessionId}/accuse`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      player_name: playerName,
      guessed_culprit: culprit,
      guessed_method: method,
    }),
  });
  if (!res.ok) throw new Error("Failed to submit accusation");
  return res.json(); // { player, is_solved, feedback, verdict_message, case_file_reveal }
}