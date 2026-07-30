"use client";
import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import { KeyRound, CheckCircle2, Scroll, Loader2, Users, Copy, Check } from "lucide-react";
import { useRouter } from "next/navigation";
import { createGame, joinGame, getGameStatus, setPlayerReady, startGame } from "@/lib/api";

export default function LobbyPage() {
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
  const [playerName, setPlayerName] = useState("");
  const [sessionId, setSessionId] = useState("");
  const [joined, setJoined] = useState(false);
  const [isReady, setIsReady] = useState(false);
  const [players, setPlayers] = useState<Record<string, any>>({});
  const [assignedRole, setAssignedRole] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [loading, setLoading] = useState(false);
  const [roomInput, setRoomInput] = useState("");
  const [copiedSession, setCopiedSession] = useState(false);

  useEffect(() => {
    setMounted(true);
    // Check if there's an existing active session in localStorage
    const savedSession = localStorage.getItem("auror_session_id");
    if (savedSession) {
      setSessionId(savedSession);
    }
  }, []);

  // Poll lobby status when inside a session
  useEffect(() => {
    if (!sessionId || !joined) return;
    const interval = setInterval(async () => {
      try {
        const data = await getGameStatus(sessionId);
        setPlayers(data.players || {});
        if (data.status !== "LOBBY") {
          // Game has started! Redirect to investigation desk
          router.push(`/investigation?session=${sessionId}&player=${encodeURIComponent(playerName)}`);
        }
      } catch (err) {
        console.error("Polling error:", err);
      }
    }, 2000);
    return () => clearInterval(interval);
  }, [sessionId, joined, playerName, router]);

  const handleJoinOrCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!playerName.trim()) return;
    setLoading(true);
    setErrorMsg("");

    try {
      // Force uppercase so case mismatches never trigger "Session not found"
      let activeSession = roomInput.trim().toUpperCase();
      
      // If no session code is provided, create a new game room automatically
      if (!activeSession) {
        const newGame = await createGame();
        activeSession = newGame.session_id;
      }

      // Save to local storage for persistence across pages
      localStorage.setItem("auror_session_id", activeSession);
      localStorage.setItem("auror_player_name", playerName.trim());

      // Join the game room
      const joinRes = await joinGame(activeSession, playerName.trim());
      setSessionId(activeSession);
      setAssignedRole(joinRes.assigned_role);
      setJoined(true);
    } catch (err: any) {
      setErrorMsg(err.message || "Failed to join session.");
    } finally {
      setLoading(false);
    }
  };

  const handleReadyUp = async () => {
    try {
      await setPlayerReady(sessionId, playerName.trim());
      setIsReady(true);
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  const handleStartGame = async () => {
    try {
      await startGame(sessionId);
      router.push(`/investigation?session=${sessionId}&player=${encodeURIComponent(playerName)}`);
    } catch (err: any) {
      setErrorMsg(err.detail || err.message);
    }
  };

  if (!mounted) return null;

  return (
    <main className="min-h-screen text-[#d4d4d8] flex flex-col items-center justify-center p-6 relative overflow-hidden font-serif">
      <div className="absolute inset-0 bg-cover bg-center bg-no-repeat pointer-events-none z-0" style={{ backgroundImage: `url('/login.jpg')` }} />
      <div className="absolute inset-0 bg-black/35 pointer-events-none z-0" />

      <motion.div 
        animate={{
          boxShadow: [
            "0 0 15px rgba(217,119,6,0.1), 0 20px 40px rgba(0,0,0,0.8)",
            "0 0 30px rgba(245,158,11,0.25), 0 20px 40px rgba(0,0,0,0.8)",
            "0 0 15px rgba(217,119,6,0.1), 0 20px 40px rgba(0,0,0,0.8)",
          ],
          borderColor: ["rgba(217, 119, 6, 0.25)", "rgba(245, 158, 11, 0.55)", "rgba(217, 119, 6, 0.25)"]
        }}
        transition={{ duration: 4, repeat: Infinity, ease: "easeInOut" }}
        className="max-w-md w-full bg-[#0a0e17]/90 border backdrop-blur-md p-8 rounded-xl relative z-10 shadow-2xl"
      >
        <div className="flex flex-col items-center text-center mb-6 border-b border-amber-500/20 pb-6">
          <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-full text-amber-400 mb-3 shadow-inner">
            <Scroll className="w-6 h-6 animate-pulse" />
          </div>
          <span className="text-[10px] tracking-[0.3em] uppercase text-amber-400/80 font-sans font-semibold mb-1">
            Department of Magical Law Enforcement
          </span>
          <h1 className="text-3xl font-bold tracking-widest text-[#f4f4f5] font-serif">THE AUROR FILES</h1>
          <p className="text-xs text-amber-200/70 mt-1.5 tracking-wider italic font-serif">&ldquo;Strictly Confidential — Level 4 Clearance&rdquo;</p>
        </div>

        {errorMsg && (
          <div className="mb-4 p-3 bg-red-950/40 border border-red-500/50 rounded text-xs text-red-300 font-sans">
            {errorMsg}
          </div>
        )}

        {!joined ? (
          <form onSubmit={handleJoinOrCreate} className="space-y-4 font-sans">
            <div>
              <label className="block text-xs uppercase tracking-widest text-slate-300 mb-2 font-medium">Investigator Codename</label>
              <div className="relative">
                <KeyRound className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-amber-500/70" />
                <input
                  type="text"
                  value={playerName}
                  onChange={(e) => setPlayerName(e.target.value)}
                  placeholder="e.g. Auror Vance"
                  className="w-full bg-[#131926]/90 border border-slate-700/80 rounded-lg px-4 py-3 pl-10 text-slate-200 placeholder-slate-500 focus:outline-none focus:border-amber-500 text-sm font-serif shadow-inner"
                  required
                />
              </div>
            </div>

            <div>
              <label className="block text-xs uppercase tracking-widest text-slate-300 mb-2 font-medium">Room Code (Leave blank to create new)</label>
              <input
                type="text"
                value={roomInput}
                onChange={(e) => setRoomInput(e.target.value.toUpperCase())}
                placeholder="e.g. AB12-CD34 (Optional)"
                className="w-full bg-[#131926]/90 border border-slate-700/80 rounded-lg px-4 py-3 text-slate-200 placeholder-slate-500 focus:outline-none focus:border-amber-500 text-sm font-mono shadow-inner uppercase"
              />
            </div>

            <motion.button
              whileHover={{ scale: 1.01 }}
              whileTap={{ scale: 0.99 }}
              type="submit"
              disabled={loading}
              className="w-full bg-gradient-to-r from-amber-700 to-amber-900 hover:from-amber-600 text-amber-100 font-bold py-3 rounded-lg shadow-lg tracking-widest uppercase text-xs transition border border-amber-500/40 font-serif flex items-center justify-center gap-2"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : "Swear Oath & Enter Briefing Room"}
            </motion.button>
          </form>
        ) : (
          <div className="space-y-5 font-sans">
            <div className="p-4 bg-[#111826]/90 border border-emerald-500/30 rounded-lg flex items-center space-x-3 text-emerald-400 text-sm shadow-inner">
              <CheckCircle2 className="w-5 h-5 flex-shrink-0 text-emerald-400" />
              <div>
                <p className="font-semibold text-emerald-300">Oath Recorded</p>
                <p className="text-xs text-slate-300">Assigned Role: <span className="text-amber-400 font-bold uppercase">{assignedRole}</span></p>
                <p className="text-[10px] text-slate-400 font-mono mt-0.5">Room: {sessionId}</p>
              </div>
            </div>

            {/* COPY ROOM CODE BUTTON */}
              <button
                onClick={() => {
                  navigator.clipboard.writeText(sessionId);
                  setCopiedSession(true);
                  setTimeout(() => setCopiedSession(false), 2000);
                }}
                className="flex items-center space-x-1.5 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 px-3 py-1.5 rounded-lg text-xs text-amber-300 transition font-mono shadow-sm"
                title="Copy Room Code"
              >
                <span>{copiedSession ? "Copied!" : "Copy Code"}</span>
                {copiedSession ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              </button>

            {/* Connected Roster */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-300 uppercase tracking-widest px-1">
                <span className="flex items-center gap-1.5"><Users className="w-4 h-4 text-amber-400" /> Chamber Roster</span>
                <span className="text-amber-400 font-mono">{Object.keys(players).length} Connected</span>
              </div>
              <div className="bg-[#0f1420]/90 border border-[#1e283b] rounded-lg p-3 space-y-2">
                {Object.values(players).map((p: any, idx: number) => (
                  <div key={idx} className="flex items-center justify-between text-xs py-1.5 px-3 bg-[#151d2d] rounded border border-[#232f46] text-slate-200">
                    <span className="font-mono">{p.name || "Agent"} ({p.role})</span>
                    <span className={`text-[10px] uppercase font-bold ${p.is_ready ? 'text-emerald-400' : 'text-amber-400'}`}>
                      {p.is_ready ? "Ready" : "Waiting"}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Robust Host Check with Case-Insensitive Name Matching */}
            {(() => {
              const playerEntries = Object.values(players) as any[];
              const currentPlayerEntry = playerEntries.find(
                (p) => p && p.name && p.name.trim().toLowerCase() === playerName.trim().toLowerCase()
              );
              
              const isHost = currentPlayerEntry?.is_host === true;
              const totalPlayers = playerEntries.length;
              const hasEnoughPlayers = totalPlayers >= 3;
              const allReady = hasEnoughPlayers && playerEntries.every((p) => p && p.is_ready);

              if (!isReady) {
                return (
                  <button
                    onClick={handleReadyUp}
                    className="w-full bg-amber-600 hover:bg-amber-500 text-slate-950 font-bold py-2.5 rounded-lg text-xs uppercase tracking-widest transition"
                  >
                    Declare Readiness
                  </button>
                );
              }

              if (isHost) {
                return (
                  <div className="space-y-2">
                    <p className="text-center text-xs text-emerald-400 font-bold tracking-wider">⚡ You are the Host</p>
                    <button
                      onClick={handleStartGame}
                      disabled={!allReady}
                      className={`w-full font-bold py-2.5 rounded-lg text-xs uppercase tracking-widest border shadow-lg transition ${
                        allReady 
                          ? "bg-gradient-to-r from-emerald-700 to-emerald-900 hover:from-emerald-600 text-emerald-100 border-emerald-500/40 cursor-pointer" 
                          : "bg-zinc-800 text-zinc-500 border-zinc-700 cursor-not-allowed opacity-60"
                      }`}
                    >
                      {allReady ? "Launch Investigation" : "Waiting for Chamber to Fill & Ready..."}
                    </button>
                  </div>
                );
              }

              return (
                <div className="text-center py-2 bg-slate-950/40 border border-slate-800 rounded-lg">
                  <p className="text-[11px] text-amber-400/80 italic font-mono">Waiting for the Host to launch...</p>
                </div>
              );
            })()}
          </div>
        )}
      </motion.div>
    </main>
  );
}