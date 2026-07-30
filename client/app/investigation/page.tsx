"use client";
import { Suspense, useState, useEffect } from "react";
import { motion } from "framer-motion";
import { Scroll, BookOpen, UserCheck, AlertTriangle, Newspaper, Loader2 } from "lucide-react";
import { useSearchParams, useRouter } from "next/navigation";
import { getPlayerClue, getPublicFiles, submitAccusation, revealPlayerAlibi } from "@/lib/api";

function InvestigationContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const sessionId = searchParams.get("session") || "";
  const playerName = searchParams.get("player") || "Auror Vance";

  // Lifted globally so all travel and accusation handlers can access it
  const cleanSessionId = sessionId.trim().toLowerCase();

  const [activeTab, setActiveTab] = useState<"workstation" | "vault" | "dossier" | "accuse">("workstation");
  const [isMapOpen, setIsMapOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");
  const [triviaData, setTriviaData] = useState<{ id: number; difficulty: string; question: string; options: string[]; answer: string } | null>(null);
  const [showTriviaModal, setShowTriviaModal] = useState(false);
  const [pendingTargetLocation, setPendingTargetLocation] = useState("");
  const [triviaErrorBanner, setTriviaErrorBanner] = useState("");
  const [isClueTrivia, setIsClueTrivia] = useState(false);
  const [notification, setNotification] = useState<{ message: string; type: "success" | "error" } | null>(null);
  const [revealedAlibis, setRevealedAlibis] = useState<Record<string, string>>({});

  // Live Backend Data States
  const [playerRole, setPlayerRole] = useState("");
  const [privateAlibi, setPrivateAlibi] = useState("");
  const [secretWhisper, setSecretWhisper] = useState("");
  const [publicFiles, setPublicFilesData] = useState<Record<string, string>>({});
  const [expertHandbook, setExpertHandbook] = useState<any[]>([]);
  const [sessionPlayers, setSessionPlayers] = useState<string[]>([]);
  const [vaultSubTab, setVaultSubTab] = useState<"public" | "expert">("public");
  const [publicCategoryTab, setPublicCategoryTab] = useState<"spells" | "potions" | "creatures" | "entities">("spells");
  const [tierClues, setTierClues] = useState<Record<number, Record<string, string>>>({
    1: {},
    2: {},
    3: {}
  });
  const [unlockedTiers, setUnlockedTiers] = useState<Record<number, string[]>>({
    1: [],
    2: [],
    3: []
  });
  const [currentTier, setCurrentTier] = useState<number>(1);

  // Accusation Form States
  const [guessedCulprit, setGuessedCulprit] = useState("");
  const [guessedMethod, setGuessedMethod] = useState("");
  const [verdictResult, setVerdictResult] = useState<any>(null);
  const [gameOver, setGameOver] = useState(false);
  const [winnerSide, setWinnerSide] = useState<string | null>(null);
  const [caseRevealData, setCaseRevealData] = useState<any>(null);

  // Location & Movement States
  const [currentLocation, setCurrentLocation] = useState("Ministry Atrium");
  const [roommates, setRoommates] = useState<string[]>([]);
  const [isTraveling, setIsTraveling] = useState(false);

  const [showVotingModal, setShowVotingModal] = useState(false);
  const [votedTarget, setVotedTarget] = useState("");
  const [voteSubmitted, setVoteSubmitted] = useState(false);
  const [voteResultMsg, setVoteResultMsg] = useState("");
  const [isGhost, setIsGhost] = useState(false);
  const [votingActive, setVotingActive] = useState(false);

  useEffect(() => {
    if (!sessionId || !playerName) {
      router.push("/");
      return;
    }

    async function loadInvestigationData() {
      setLoading(true);
      try {
        const clueData = await getPlayerClue(cleanSessionId, playerName);
        setPlayerRole(clueData.role);
        setPrivateAlibi(clueData.private_alibi || clueData.alibi);
        setSecretWhisper(clueData.secondary_objective || clueData.secret_whisper);
        
        setExpertHandbook(clueData.expert_handbooks || (clueData.expert_handbook ? [clueData.expert_handbook] : []));

        const publicData = await getPublicFiles(cleanSessionId);
        setPublicFilesData(publicData.public_case_files || {});

        const vaultRes = await fetch(`http://localhost:8000/api/game/${cleanSessionId}/vault/${playerName}`);
        const vaultData = await vaultRes.json();
        if (vaultData && vaultData.public_case_files) {
          setPublicFilesData(vaultData.public_case_files); // Room-filtered records!
        }

        const statusRes = await fetch(`http://localhost:8000/api/game/${cleanSessionId}/status`);
        const statusData = await statusRes.json();
        if (statusData && statusData.players) {
          setSessionPlayers(Object.keys(statusData.players));
        }
      } catch (err: any) {
        setErrorMsg(err.message || "Failed to load active case files.");
      } finally {
        setLoading(false);
      }
    }

    loadInvestigationData();

    async function pollGameStatus() {
      try {
        const ghostRes = await fetch(`http://localhost:8000/api/game/${cleanSessionId}/spectator/${playerName}`);
        const ghostData = await ghostRes.json();
        if (ghostData.is_ghost) {
          setIsGhost(true);
        }

        const statusRes = await fetch(`http://localhost:8000/api/game/${cleanSessionId}/status`);
        const statusData = await statusRes.json();
        if (statusData) {
          setVotingActive(statusData.voting_active);
          if (statusData.revealed_alibis) {
            setRevealedAlibis(statusData.revealed_alibis);
          }

          if (statusData.game_over) {
            setGameOver(true);
            setWinnerSide(statusData.winner_side);
            if (statusData.case_reveal) {
              setCaseRevealData(statusData.case_reveal);
            }
          }

          // FIX: Filter out eliminated players/ghosts so they don't appear in the voting list
          if (statusData.players) {
            const livingPlayerNames = Object.values(statusData.players)
              .filter((p: any) => !p.is_eliminated)
              .map((p: any) => p.name);
            setSessionPlayers(livingPlayerNames);
          }

          const tierMap: Record<string, number> = { "ROUND_1": 1, "ROUND_2": 2, "ROUND_3": 3 };
          if (statusData.status && tierMap[statusData.status]) {
            setCurrentTier(tierMap[statusData.status]);
          }

          if (!statusData.voting_active) {
            setShowVotingModal(false);
            setVoteSubmitted(false);
            setVotedTarget("");
          }
        }
      } catch (err) {
        console.error("Error polling game status:", err);
      }
    }

    pollGameStatus();
    const pollInterval = setInterval(pollGameStatus, 4000);

    return () => clearInterval(pollInterval);
  }, [cleanSessionId, playerName, router]);

  const handleAccusationSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const result = await submitAccusation(cleanSessionId, playerName, guessedCulprit, guessedMethod);
      setVerdictResult(result);
    } catch (err: any) {
      setErrorMsg(err.message || "Failed to submit final verdict.");
    }
  };

  const showNotification = (message: string, type: "success" | "error" = "success") => {
    setNotification({ message, type });
    setTimeout(() => {
      setNotification(null);
    }, 4500);
  };

  const completeRoomTransition = async (targetLocation: string) => {
    setIsTraveling(true);
    try {
      // 1. Permanently update player location on the backend
      const res = await fetch(`http://localhost:8000/api/game/${cleanSessionId}/move`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ player_name: playerName, target_location: targetLocation })
      });
      const data = await res.json();
      
      if (res.ok) {
        setCurrentLocation(data.current_location || targetLocation);
        setRoommates(data.investigators_present || []);
        setIsMapOpen(false);

        // 2. Fetch strict room-filtered knowledge vault records for the new room
        const vaultRes = await fetch(`http://localhost:8000/api/game/${cleanSessionId}/vault/${playerName}`);
        const vaultData = await vaultRes.json();
        if (vaultData && vaultData.public_case_files) {
          setPublicFilesData(vaultData.public_case_files);
        }
      }
    } catch (err: any) {
      setErrorMsg("Network error during transition.");
    } finally {
      setIsTraveling(false);
    }
  };

  const handleRoomTravel = async (targetLocation: string) => {
    await completeRoomTransition(targetLocation);
  };

  const handleRoomTravelRequest = async (targetLocation: string) => {
    // If clicking your current room, do nothing
    if (targetLocation === currentLocation) {
      setIsMapOpen(false);
      return;
    }

    setIsTraveling(true);
    try {
      // ALWAYS trigger a security ward trivia challenge when moving between any rooms!
      try {
        const triviaRes = await fetch(`http://localhost:8000/api/game/${cleanSessionId}/trivia/random`);
        if (!triviaRes.ok) throw new Error("Failed to load trivia");
        const triviaJson = await triviaRes.json();
        setTriviaData(triviaJson);
      } catch (netErr) {
        console.error("Trivia fetch failed, using fallback:", netErr);
        setTriviaData({
          id: 1,
          difficulty: "easy",
          question: "What protective charm repels Dementors?",
          options: ["Expecto Patronum", "Lumos", "Alohomora", "Expelliarmus"],
          answer: "Expecto Patronum"
        });
      }
      setPendingTargetLocation(targetLocation);
      setIsClueTrivia(false);
      setShowTriviaModal(true);
      setIsMapOpen(false);
    } catch (err) {
      console.error("Travel error:", err);
    } finally {
      setIsTraveling(false);
    }
  };

  const roomThemes: Record<string, { bgImage: string; accentColor: string; glowColor: string; label: string }> = {
    "Ministry Atrium": {
      bgImage: "/login.jpg",
      accentColor: "border-amber-500 text-amber-300",
      glowColor: "shadow-[0_0_25px_rgba(245,158,11,0.15)]",
      label: "Ministry Gold"
    },
    "Potions Dungeon": {
      bgImage: "/potions_dungeon.jpg",
      accentColor: "border-emerald-500 text-emerald-300",
      glowColor: "shadow-[0_0_25px_rgba(16,185,129,0.15)]",
      label: "Cavern Emerald"
    },
    "Forbidden Forest": {
      bgImage: "/forbidden_forest.jpg",
      accentColor: "border-blue-600 text-blue-300",
      glowColor: "shadow-[0_0_25px_rgba(101,163,13,0.15)]",
      label: "Forbidden Blue"
    },
    "Restricted Library": {
      bgImage: "/library.jpg",
      accentColor: "border-purple-500 text-purple-300",
      glowColor: "shadow-[0_0_25px_rgba(168,85,247,0.15)]",
      label: "Mystic Purple"
    }
  };

  const currentTheme = roomThemes[currentLocation] || roomThemes["Ministry Atrium"];

  if (loading) {
    return (
      <main className="min-h-screen bg-[#05070a] text-[#d4d4d8] flex flex-col items-center justify-center font-serif">
        <Loader2 className="w-8 h-8 animate-spin text-amber-400 mb-3" />
        <p className="text-xs uppercase tracking-widest font-sans text-amber-300">Assembling Case Files from the Knowledge Graph...</p>
      </main>
    );
  }

  return (
    <main 
      className={`min-h-screen text-[#d4d4d8] flex flex-col items-center p-6 relative overflow-hidden font-serif transition-all duration-700 ${currentTheme.glowColor} ${isGhost && !gameOver ? "grayscale contrast-125 opacity-80 pointer-events-none" : ""}`}
      style={{
        backgroundImage: `linear-gradient(to bottom, rgba(5, 7, 10, 0.4), rgba(10, 14, 23, 0.6)), url(${currentTheme.bgImage})`,
        backgroundSize: "cover",
        backgroundPosition: "center"
      }}
    >
      <div className="absolute inset-0 bg-black/20 pointer-events-none z-0" />

      {/* Header */}
      <header className="max-w-5xl w-full bg-[#0a0e17]/85 border border-amber-500/35 backdrop-blur-md px-8 py-5 rounded-2xl relative z-10 shadow-2xl flex items-center justify-between mb-6">
        <div className="flex items-center space-x-4">
          <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-xl text-amber-400">
            <Scroll className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-widest text-[#f4f4f5] font-serif">CASE FILE #409: THE WIZENGAMOT INCIDENT</h1>
            <p className="text-xs text-amber-300/80 uppercase tracking-widest font-sans mt-0.5">Investigator: <span className="text-slate-100 font-bold">{playerName}</span></p>
          </div>
        </div>
        <div className="flex items-center space-x-3 bg-[#131926] px-4 py-2 rounded-xl border border-slate-700 text-sm font-sans">
          <span className="text-slate-400">Assigned Role:</span>
          <span className="text-amber-400 font-bold uppercase">{playerRole}</span>
        </div>
      </header>

      {errorMsg && (
        <div className="max-w-4xl w-full mb-4 p-3 bg-red-950/40 border border-red-500/50 rounded text-xs text-red-300 font-sans relative z-10">
          {errorMsg}
        </div>
      )}

      {/* MAGICAL TOP NOTIFICATION BANNER */}
      {notification && (
        <div className="fixed top-6 inset-x-0 z-[300] flex justify-center pointer-events-none px-4">
          <div className={`max-w-xl w-full p-4 rounded-2xl shadow-[0_10px_30px_rgba(0,0,0,0.8)] border-2 backdrop-blur-xl flex items-center space-x-3 animate-bounce font-serif ${
            notification.type === "success" 
              ? "bg-[#112217]/95 border-amber-500 text-amber-200 shadow-[0_0_30px_rgba(245,158,11,0.4)]" 
              : "bg-[#2b0d0d]/95 border-red-600 text-red-200 shadow-[0_0_30px_rgba(239,68,68,0.4)]"
          }`}>
            <span className="text-2xl">{notification.type === "success" ? "✨" : "⚠️"}</span>
            <p className="text-xs font-bold uppercase tracking-widest font-sans leading-relaxed">
              {notification.message}
            </p>
          </div>
        </div>
      )}

      {/* Expansive Main Layout Container */}
      <div className="max-w-6xl w-full flex flex-col space-y-6 relative z-10 my-auto">
        
        {/* Horizontal Navigation Bar */}
        <nav className="grid grid-cols-4 gap-4 font-sans">
          <button 
            onClick={() => setActiveTab("workstation")} 
            className={`flex items-center justify-center space-x-2 px-6 py-4 rounded-xl text-xs font-bold tracking-widest uppercase transition-all duration-300 backdrop-blur-md ${
              activeTab === "workstation" 
                ? "bg-amber-600/30 border-2 border-amber-500 text-amber-200 shadow-[0_0_20px_rgba(245,158,11,0.2)] scale-[1.02]" 
                : "bg-[#0a0e17]/80 border border-slate-800/80 text-slate-400 hover:bg-[#131926]/90 hover:text-slate-200"
            }`}
          >
            <Scroll className="w-5 h-5 text-amber-400" />
            <span>Workstation</span>
          </button>

          <button 
            onClick={() => setActiveTab("vault")} 
            className={`flex items-center justify-center space-x-2 px-6 py-4 rounded-xl text-xs font-bold tracking-widest uppercase transition-all duration-300 backdrop-blur-md ${
              activeTab === "vault" 
                ? "bg-amber-600/30 border-2 border-amber-500 text-amber-200 shadow-[0_0_20px_rgba(245,158,11,0.2)] scale-[1.02]" 
                : "bg-[#0a0e17]/80 border border-slate-800/80 text-slate-400 hover:bg-[#131926]/90 hover:text-slate-200"
            }`}
          >
            <BookOpen className="w-5 h-5 text-amber-400" />
            <span>Knowledge Vault</span>
          </button>

          <button 
            onClick={() => setActiveTab("dossier")} 
            className={`flex items-center justify-center space-x-2 px-6 py-4 rounded-xl text-xs font-bold tracking-widest uppercase transition-all duration-300 backdrop-blur-md ${
              activeTab === "dossier" 
                ? "bg-amber-600/30 border-2 border-amber-500 text-amber-200 shadow-[0_0_20px_rgba(245,158,11,0.2)] scale-[1.02]" 
                : "bg-[#0a0e17]/80 border border-slate-800/80 text-slate-400 hover:bg-[#131926]/90 hover:text-slate-200"
            }`}
          >
            <UserCheck className="w-5 h-5 text-amber-400" />
            <span>Private Dossier</span>
          </button>
        </nav>

        {/* Central Content Card */}
        <motion.div 
          key={activeTab} 
          initial={{ opacity: 0, y: 15 }} 
          animate={{ opacity: 1, y: 0 }} 
          transition={{ duration: 0.4 }} 
          className="w-full bg-[#05070a]/50 border-2 border-amber-500/40 backdrop-blur-md p-8 rounded-2xl shadow-[0_10px_40px_rgba(0,0,0,0.6)] min-h-[580px]"
        >
 
          {/* TAB 1: WORKSTATION */}
          {activeTab === "workstation" && (
            <div className="space-y-6 font-sans">
              <div className="border-b border-amber-500/20 pb-3 flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-bold tracking-widest text-amber-400 uppercase">Investigator Workstation</h2>
                  <p className="text-xs text-slate-400 mt-1">Your discovered clues and team investigation updates.</p>
                </div>
                <button
                  onClick={async () => {
                    try {
                      const res = await fetch(`http://localhost:8000/api/game/${cleanSessionId}/reveal-alibi`, {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ player_name: playerName })
                      });
                      const data = await res.json();
                      if (!res.ok) throw new Error(data.detail || "Failed to reveal alibi.");
                      showNotification("Your alibi has been successfully broadcasted to the group!", "success");
                    } catch (err: any) {
                      showNotification(err.message || "Restriction: Cannot reveal alibi during Round 1.", "error");
                    }
                  }}
                  className="bg-amber-600/20 hover:bg-amber-600/40 text-amber-400 border border-amber-500/40 text-xs px-3 py-1.5 rounded transition"
                >
                  Reveal Alibi to Group (Round 2+)
                </button>
              </div>

              <div className="space-y-6">
                {/* 1. Primary Evidence Script */}
                <div className="bg-[#131926] border border-amber-500/40 p-6 rounded-xl shadow-inner space-y-3">
                  <span className="text-xs uppercase tracking-widest text-amber-400 bg-amber-500/10 px-3 py-1 rounded border border-amber-500/30 font-bold">Primary Evidence Script</span>
                  <p className="text-base text-slate-200 italic font-serif leading-relaxed">
                    &ldquo;Darkness seeps into the castle&apos;s ancient stones, its echoes awakening a malevolent presence.&rdquo;
                  </p>
                </div>

                {/* TIER 1 CLUES (ROUND 1 - BLUE) */}
                <div className="space-y-4">
                  <span className="text-xs uppercase tracking-wider text-blue-400 font-mono font-bold block border-b border-blue-900/40 pb-2">Tier I: </span>
                  {Object.entries(tierClues[1] || {}).length > 0 ? (
                    Object.entries(tierClues[1]).map(([room, clueText], idx) => (
                      <div key={idx} className="bg-[#131926] border border-blue-500/40 p-6 rounded-xl shadow-inner space-y-3 animate-fade-in">
                        <span className="text-[10px] uppercase tracking-widest text-blue-400 bg-blue-500/10 px-2 py-0.5 rounded border border-blue-500/30">
                          Tier I Clue from {room}
                        </span>
                        <p className="text-xs text-blue-100 italic font-serif leading-relaxed">&ldquo;{clueText}&rdquo;</p>
                      </div>
                    ))
                  ) : (
                    <div className="bg-[#131926]/30 border border-slate-800/60 p-4 rounded-lg text-center">
                      <p className="text-[11px] text-slate-500 italic font-serif">No Tier I clues unearthed yet.</p>
                    </div>
                  )}
                </div>

                {/* TIER 2 CLUES (ROUND 2 - GREEN) */}
                <div className="space-y-4">
                  <span className="text-xs uppercase tracking-wider text-emerald-400 font-mono font-bold block border-b border-emerald-900/40 pb-2">Tier II: </span>
                  {Object.entries(tierClues[2] || {}).length > 0 ? (
                    Object.entries(tierClues[2]).map(([room, clueText], idx) => (
                      <div key={idx} className="bg-[#131926] border border-emerald-500/40 p-6 rounded-xl shadow-inner space-y-3 animate-fade-in">
                        <span className="text-[10px] uppercase tracking-widest text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/30">
                          Tier II Clue from {room}
                        </span>
                        <p className="text-xs text-emerald-100 italic font-serif leading-relaxed">&ldquo;{clueText}&rdquo;</p>
                      </div>
                    ))
                  ) : (
                    <div className="bg-[#131926]/30 border border-slate-800/60 p-4 rounded-lg text-center">
                      <p className="text-[11px] text-slate-500 italic font-serif">Waiting for Round 2 progression...</p>
                    </div>
                  )}
                </div>

                {/* TIER 3 CLUES (ROUND 3 - PURPLE) */}
                <div className="space-y-4">
                  <span className="text-xs uppercase tracking-wider text-purple-400 font-mono font-bold block border-b border-purple-900/40 pb-2">Tier III: </span>
                  {Object.entries(tierClues[3] || {}).length > 0 ? (
                    Object.entries(tierClues[3]).map(([room, clueText], idx) => (
                      <div key={idx} className="bg-[#131926] border border-purple-500/40 p-6 rounded-xl shadow-inner space-y-3 animate-fade-in">
                        <span className="text-[10px] uppercase tracking-widest text-purple-400 bg-purple-500/10 px-2 py-0.5 rounded border border-purple-500/30">
                          Tier III Clue from {room}
                        </span>
                        <p className="text-xs text-purple-100 italic font-serif leading-relaxed">&ldquo;{clueText}&rdquo;</p>
                      </div>
                    ))
                  ) : (
                    <div className="bg-[#131926]/30 border border-slate-800/60 p-4 rounded-lg text-center">
                      <p className="text-[11px] text-slate-500 italic font-serif">Waiting for Round 3 progression...</p>
                    </div>
                  )}
                </div>
              </div>

              {/* Team Alibis Archive */}
              <div className="bg-[#131926] border border-amber-500/30 p-6 rounded-xl space-y-4 shadow-inner">
                <span className="text-xs uppercase tracking-widest text-amber-400 bg-amber-500/10 px-3 py-1 rounded border border-amber-500/30 font-bold">Team Alibis Archive</span>
                
                {Object.keys(revealedAlibis).length > 0 ? (
                  <div className="space-y-3 pt-2">
                    {Object.entries(revealedAlibis).map(([name, alibiText], idx) => (
                      <div key={idx} className="bg-[#0a0e17] border border-amber-500/20 p-4 rounded-lg space-y-1">
                        <span className="text-xs font-bold text-amber-300 uppercase tracking-wider font-mono">Investigator {name}&apos;s Broadcasted Alibi:</span>
                        <p className="text-sm text-slate-200 italic font-serif leading-relaxed">&ldquo;{alibiText}&rdquo;</p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-slate-400 italic font-serif pt-1">No peer alibis have been broadcasted to the team archives yet. (Unlocks from Round 2 onward)</p>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: KNOWLEDGE VAULT */}
          {activeTab === "vault" && (
            <div className="space-y-6 font-sans">
              <div className="border-b border-amber-500/20 pb-3 flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-bold tracking-widest text-amber-400 uppercase">Knowledge Vault</h2>
                  <p className="text-xs text-slate-400 mt-1">Ministry Public Archives & Departmental Expert Ledgers.</p>
                </div>
                <div className="flex space-x-2 bg-[#070a10] p-1 rounded-lg border border-slate-800 text-xs">
                  <button
                    onClick={() => setVaultSubTab("public")}
                    className={`px-3 py-1.5 rounded font-bold uppercase tracking-wider transition ${
                      vaultSubTab === "public"
                        ? "bg-amber-600/30 border border-amber-500/50 text-amber-300 shadow"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    Public Records
                  </button>
                  <button
                    onClick={() => setVaultSubTab("expert")}
                    className={`px-3 py-1.5 rounded font-bold uppercase tracking-wider transition ${
                      vaultSubTab === "expert"
                        ? "bg-emerald-600/30 border border-emerald-500/50 text-emerald-300 shadow"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    Expert Ledger
                  </button>
                </div>
              </div>

              {vaultSubTab === "public" && (
                <div className="space-y-4">
                  <div className="flex space-x-1 border-b border-slate-800 pb-2">
                    {(["spells", "potions", "creatures", "entities"] as const).map((cat) => (
                      <button
                        key={cat}
                        onClick={() => setPublicCategoryTab(cat)}
                        className={`px-4 py-1.5 rounded-t-lg text-xs font-bold uppercase tracking-wider border-t border-x transition ${
                          publicCategoryTab === cat
                            ? "bg-[#131926] border-amber-500/50 text-amber-400 shadow-inner"
                            : "bg-[#070a10]/50 border-slate-800 text-slate-400 hover:bg-[#131926]/40"
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>

                  <div className="bg-[#131926] border border-amber-500/30 p-5 rounded-lg space-y-3 shadow-inner">
                    <div className="space-y-3 pt-1 max-h-[320px] overflow-y-auto pr-2 custom-scrollbar">
                      {Object.keys(publicFiles).length > 0 ? (
                        Object.entries(publicFiles)
                          .filter(([_, rawData]: [string, any]) => {
                            const cat = (rawData?.category || "").toLowerCase();
                            if (publicCategoryTab === "spells") return cat.includes("spell") || cat.includes("charm");
                            if (publicCategoryTab === "potions") return cat.includes("potion");
                            if (publicCategoryTab === "creatures") return cat.includes("creature") || cat.includes("beast");
                            return cat.includes("entity") || cat.includes("artifact") || cat.includes("ingredient") || cat.includes("plant") || cat.includes("location");
                          })
                          .map(([name, rawData], idx) => {
                            const data = rawData as any;
                            return (
                              <div key={idx} className="bg-[#0a0e17] border border-slate-800 p-3.5 rounded-lg space-y-1.5">
                                <div className="flex items-center justify-between">
                                  <span className="text-xs text-amber-400 font-bold uppercase tracking-wider">{name}</span>
                                  <span className="text-[9px] text-slate-400 font-mono bg-slate-900 px-2 py-0.5 rounded border border-slate-800 uppercase">{data?.category || "Archive"}</span>
                                </div>
                                <p className="text-xs text-slate-300 italic font-serif leading-relaxed">&ldquo;{typeof data === 'string' ? data : (data?.overview || "No details provided.")}&rdquo;</p>
                              </div>
                            );
                          })
                      ) : (
                        <p className="text-xs text-slate-500 italic">No public records found for this session.</p>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {vaultSubTab === "expert" && (
                <div>
                  {expertHandbook && expertHandbook.length > 0 ? (
                    <div className="space-y-4 max-h-[340px] overflow-y-auto pr-2 custom-scrollbar">
                      {expertHandbook.map((handbook: any, idx: number) => (
                        <div key={idx} className="bg-[#101622] border border-emerald-500/40 p-5 rounded-lg space-y-4 shadow-inner">
                          <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                            <span className="text-xs text-emerald-400 font-bold uppercase tracking-wider">Confidential Expert Ledger ({playerRole})</span>
                            <span className="text-[10px] text-slate-400 font-mono bg-[#070a10] px-2 py-0.5 rounded border border-slate-800">Target: {handbook.entity_name}</span>
                          </div>

                          <div className="grid grid-cols-2 gap-3 text-xs">
                            <div className="bg-[#070a10] p-3 rounded border border-slate-800 space-y-1">
                              <span className="text-[10px] uppercase tracking-wider text-amber-400 font-bold block">Forensics & Analysis:</span>
                              <ul className="list-disc list-inside text-slate-300 space-y-1 font-mono text-[11px]">
                                {handbook.expert_handbook?.forensics?.map((f: string, i: number) => (
                                  <li key={i}>{f}</li>
                                )) || <li>Standard parameters apply.</li>}
                              </ul>
                            </div>

                            <div className="bg-[#070a10] p-3 rounded border border-slate-800 space-y-1">
                              <span className="text-[10px] uppercase tracking-wider text-amber-400 font-bold block">Investigator Notes:</span>
                              <ul className="list-disc list-inside text-slate-300 space-y-1 font-serif italic text-[11px]">
                                {handbook.expert_handbook?.investigator_notes?.map((n: string, i: number) => (
                                  <li key={i}>{n}</li>
                                )) || <li>No expert notes recorded.</li>}
                              </ul>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="p-8 bg-[#131926]/50 border border-slate-800 rounded-lg text-center space-y-2">
                      <p className="text-xs text-amber-400 font-bold uppercase tracking-wider">🔒 Restricted Departmental Access</p>
                      <p className="text-xs text-slate-400 italic">
                        Your assigned role does not hold confidential expert findings here.
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: PRIVATE DOSSIER */}
          {activeTab === "dossier" && (
            <div className="space-y-6 font-sans">
              <div className={`border-b pb-3 flex items-center justify-between ${currentTheme.accentColor.split(" ")[0]}`}>
                <div>
                  <h2 className="text-sm font-bold tracking-widest uppercase">Private Investigator Dossier</h2>
                  <p className="text-xs text-slate-400 mt-1">Your strictly confidential records and personal alibi clearance.</p>
                </div>
              </div>

              <div className="bg-[#131926] border border-amber-500/30 p-5 rounded-lg space-y-2 shadow-inner">
                <span className="text-[10px] uppercase tracking-widest text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/30">Your Personal Alibi</span>
                <p className="text-sm text-slate-200 italic font-serif leading-relaxed">
                  &ldquo;{typeof privateAlibi === 'object' && privateAlibi !== null 
                    ? (privateAlibi as any).alibi || JSON.stringify(privateAlibi) 
                    : (privateAlibi || "No alibi registered.")}&rdquo;
                </p>
              </div>

              <div className="bg-[#131926] border border-red-500/30 p-5 rounded-lg space-y-2 shadow-inner">
                <span className="text-[10px] uppercase tracking-widest text-red-400 bg-red-500/10 px-2 py-0.5 rounded border border-red-500/30">Secret Directive / Secondary Objective</span>
                <p className="text-xs text-slate-300 font-mono leading-relaxed">
                  {typeof secretWhisper === 'object' && secretWhisper !== null 
                    ? (secretWhisper as any).whisper || (secretWhisper as any).secondary_objective || JSON.stringify(secretWhisper) 
                    : (secretWhisper || "Cooperate with fellow investigators to deduce the culprit.")}
                </p>
              </div>
            </div>
          )}

        </motion.div>
      </div>

      {/* HORIZONTAL RED BANNER FOR INCORRECT ANSWERS */}
      {triviaErrorBanner && (
        <div className="fixed inset-x-0 top-1/3 z-[100] bg-red-950/95 border-y-4 border-red-500 py-6 px-8 text-center shadow-[0_0_50px_rgba(239,68,68,0.8)] animate-pulse pointer-events-none">
          <p className="text-sm font-bold uppercase tracking-widest text-red-200 font-sans">
            ⚠️ Security Ward Rejected: {triviaErrorBanner}
          </p>
        </div>
      )}

      {/* MAGICAL SECURITY WARD TRIVIA MODAL */}
      {showTriviaModal && triviaData && (
        <div className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex items-center justify-center p-4 font-serif">
          <div className="max-w-md w-full bg-[#1b140f] border-2 border-amber-600 rounded-xl p-6 shadow-2xl space-y-5 text-amber-100">
            <div className="text-center space-y-2 border-b border-amber-800/50 pb-4">
              <span className="text-2xl">⚡</span>
              <h3 className="text-sm font-bold tracking-widest uppercase text-amber-400">Magical Security Ward</h3>
              <p className="text-xs text-amber-300/70 font-sans">
                Difficulty: <span className="uppercase text-amber-400 font-bold">{triviaData.difficulty}</span> — Answer correctly to unlock passage to <span className="text-amber-200 font-bold">{pendingTargetLocation}</span>.
              </p>
            </div>

            <p className="text-sm text-slate-200 italic font-serif text-center py-2">&ldquo;{triviaData.question}&rdquo;</p>

            <div className="space-y-2 font-sans">
              {triviaData && triviaData.options && triviaData.options.map((option, idx) => (
                <button
                  key={idx}
                  onClick={async () => {
                    if (option === triviaData.answer) {
                      setShowTriviaModal(false);
                      const target = pendingTargetLocation;
                      setPendingTargetLocation("");
                      
                      if (isClueTrivia) {
                        try {
                          const clueRes = await fetch(`http://localhost:8000/api/game/${cleanSessionId}/room/solve-clue`, {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ room_name: target, player_name: playerName, player_role: playerRole })
                          });
                          const clueJson = await clueRes.json();
                          if (clueJson.success) {
                            const activeTier = clueJson.tier || 1;
                            setCurrentTier(activeTier);
                            setTierClues(prev => ({
                              ...prev,
                              [activeTier]: { ...(prev[activeTier] || {}), [target]: clueJson.clue }
                            }));
                            setUnlockedTiers(prev => ({
                              ...prev,
                              [activeTier]: [...(prev[activeTier] || []), target]
                            }));
                          }
                        } catch (e) {
                          console.error("Clue sync error:", e);
                        }
                      } else {
                        await completeRoomTransition(target);
                      }

                    } else {
                      setShowTriviaModal(false);
                      setPendingTargetLocation("");
                      setTriviaErrorBanner("Incorrect answer! The security ward repels you.");
                      setTimeout(() => setTriviaErrorBanner(""), 4000);
                    }
                  }}
                  className="w-full bg-[#271d14] hover:bg-amber-600/30 border border-amber-700/50 text-amber-200 py-2.5 px-4 rounded-lg text-xs font-mono transition text-left cursor-pointer"
                >
                  {option}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* FLOATING MARAUDER'S MAP TRIGGER BUTTON */}
      <button
        onClick={() => setIsMapOpen(true)}
        className="fixed bottom-6 right-6 z-50 bg-[#1f170f] border-2 border-amber-600/60 hover:border-amber-400 text-amber-200 px-5 py-3 rounded-xl shadow-2xl flex items-center space-x-3 transition transform hover:scale-105 font-serif group"
      >
        <span className="text-xl">📜</span>
        <div className="text-left font-serif">
          <p className="text-xs font-bold tracking-widest uppercase text-amber-400 group-hover:text-amber-300">Marauder&apos;s Map</p>
          <p className="text-[10px] text-amber-500/80 font-mono">Location: {currentLocation}</p>
        </div>
      </button>

      {/* FLOATING COUNCIL VOTE TRIGGER */}
      {!isGhost && (
        <button
          disabled={!votingActive}
          onClick={() => setShowVotingModal(true)}
          className={`fixed top-6 right-6 z-50 border-2 px-4 py-2.5 rounded-xl shadow-2xl flex items-center space-x-2.5 transition transform font-serif group ${
            !votingActive 
              ? "bg-zinc-900/60 border-zinc-700/50 text-zinc-500 cursor-not-allowed opacity-60" 
              : "bg-[#1f0f0f] border-red-800/80 hover:border-red-500 text-red-200 hover:scale-105"
          }`}
        >
          <span className="text-lg">🗳️</span>
          <div className="text-left font-serif">
            <p className={`text-[11px] font-bold tracking-widest uppercase ${!votingActive ? "text-zinc-500" : "text-red-400 group-hover:text-red-300"}`}>
              Council Vote {!votingActive && "(Locked)"}
            </p>
            <p className={`text-[9px] font-mono ${!votingActive ? "text-zinc-600" : "text-red-400/70"}`}>
              {votingActive ? "Cast Suspect Out" : "Awaiting Round End"}
            </p>
          </div>
        </button>
      )}

      {/* TIER-BASED CLUE DISCOVERY BUBBLE */}
      {currentLocation && !(unlockedTiers[currentTier] || []).includes(currentLocation) && (
        <div className="fixed left-6 top-1/2 -translate-y-1/2 z-40 max-w-xs transition-all duration-500">
          <div className={`backdrop-blur-md p-5 rounded-2xl shadow-2xl space-y-3 font-serif ${
            currentTier === 1 ? "bg-blue-950/90 border-2 border-blue-500/80 text-blue-100 shadow-[0_0_30px_rgba(59,130,246,0.3)]" :
            currentTier === 2 ? "bg-emerald-950/90 border-2 border-emerald-500/80 text-emerald-100 shadow-[0_0_30px_rgba(16,185,129,0.3)]" :
            "bg-purple-950/90 border-2 border-purple-500/80 text-purple-100 shadow-[0_0_30px_rgba(168,85,247,0.3)]"
          }`}>
            <div className={`flex items-center space-x-2 border-b pb-2 ${
              currentTier === 1 ? "border-blue-800/60 text-blue-400" :
              currentTier === 2 ? "border-emerald-800/60 text-emerald-400" :
              "border-purple-800/60 text-purple-400"
            }`}>
              <span className="text-xl">🔍</span>
              <h3 className="text-xs font-bold uppercase tracking-widest">Archival Anomaly (Tier {currentTier})</h3>
            </div>
            <p className="text-xs opacity-90 font-sans leading-relaxed">
              Unexplored traces found in the <strong className="text-white">{currentLocation}</strong> for Round {currentTier}.
            </p>
            <button
              onClick={async () => {
                try {
                  const triviaRes = await fetch(`http://localhost:8000/api/game/${cleanSessionId}/trivia/hard`);
                  const triviaJson = await triviaRes.json();
                  setTriviaData(triviaJson);
                  setPendingTargetLocation(currentLocation);
                  setIsClueTrivia(true);
                  setShowTriviaModal(true);
                } catch (err) {
                  console.error("Failed to load hard trivia");
                }
              }}
              className={`w-full font-bold py-2.5 rounded-xl text-xs uppercase tracking-widest shadow-lg transition font-sans cursor-pointer ${
                currentTier === 1 ? "bg-gradient-to-r from-blue-600 to-blue-800 text-white border border-blue-400/40" :
                currentTier === 2 ? "bg-gradient-to-r from-emerald-600 to-emerald-800 text-white border border-emerald-400/40" :
                "bg-gradient-to-r from-purple-600 to-purple-800 text-white border border-purple-400/40"
              }`}
            >
              Investigate & Uncover Clue
            </button>
          </div>
        </div>
      )}

      {/* GOLDEN PINNED NOTIFICATION */}
      {currentLocation && (unlockedTiers[currentTier] || []).includes(currentLocation) && (
        <div className="fixed left-6 top-1/2 -translate-y-1/2 z-40 max-w-xs">
          <div className="bg-amber-950/90 border-2 border-amber-500 backdrop-blur-md p-5 rounded-2xl shadow-[0_0_30px_rgba(245,158,11,0.4)] space-y-2 text-amber-100 font-serif text-center">
            <span className="text-2xl">✨</span>
            <h3 className="text-xs font-bold uppercase tracking-widest text-amber-400">Clue Secured (Tier {currentTier})</h3>
            <p className="text-xs text-amber-200/90 font-sans">
              Pinned the tier {currentTier} clue to your workstation!
            </p>
          </div>
        </div>
      )}

      {/* COUNCIL VOTING BALLOT MODAL */}
      {showVotingModal && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-lg flex items-center justify-center p-6 font-serif">
          <div className="max-w-2xl w-full bg-[#130d09]/95 border-4 border-red-700/80 rounded-2xl p-8 shadow-[0_0_50px_rgba(220,38,38,0.4)] space-y-6 text-amber-100">
            <div className="text-center space-y-2 border-b border-red-900/60 pb-5">
              <span className="text-3xl">⚖️</span>
              <h3 className="text-base font-bold tracking-widest uppercase text-red-400">Wizengamot Council Tribunal</h3>
              <p className="text-xs text-amber-200/80 font-sans">Select a suspect. Click again to deselect. Click Finish Voting when ready.</p>
            </div>

            {!voteSubmitted ? (
              <div className="space-y-5 font-sans">
                <div className="space-y-2.5 max-h-60 overflow-y-auto pr-2">
                  {sessionPlayers
                    .filter((pName) => {
                      if (!pName || !playerRole) return false;
                      if (pName.trim().toLowerCase() === playerName.trim().toLowerCase()) return false;
                      if (pName.trim().toLowerCase() === playerRole.trim().toLowerCase()) return false;
                      return true;
                    })
                    .map((roleName, idx) => {
                      const isSelected = votedTarget === roleName;
                      return (
                        <button
                          key={idx}
                          onClick={() => {
                            const newTarget = isSelected ? "" : roleName;
                            setVotedTarget(newTarget);
                            fetch(`http://localhost:8000/api/game/${cleanSessionId}/vote/cast`, {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({ voter_name: playerName, target_vote: newTarget })
                            });
                          }}
                          className={`w-full py-3 px-5 rounded-xl text-xs font-mono transition text-left border flex items-center justify-between ${
                            isSelected
                              ? "bg-red-950/70 border-red-500 text-red-200 shadow-[0_0_15px_rgba(239,68,68,0.3)]"
                              : "bg-[#1f170f]/90 border-amber-900/50 text-amber-200 hover:bg-amber-600/20"
                          }`}
                        >
                          <span>Suspect Role: <strong className="text-amber-100">{roleName}</strong></span>
                          <span className="text-[10px] uppercase tracking-widest text-red-400 font-bold">
                            {isSelected ? "Selected 🎯" : "Click to Vote"}
                          </span>
                        </button>
                      );
                    })}

                  <button
                    onClick={() => {
                      const newTarget = votedTarget === "SKIP" ? "" : "SKIP";
                      setVotedTarget(newTarget);
                      fetch(`http://localhost:8000/api/game/${cleanSessionId}/vote/cast`, {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ voter_name: playerName, target_vote: newTarget })
                      });
                    }}
                    className={`w-full py-3 px-5 rounded-xl text-xs font-mono transition text-left border ${
                      votedTarget === "SKIP"
                        ? "bg-amber-700/50 border-amber-400 text-amber-100"
                        : "bg-[#1f170f]/90 border-amber-900/50 text-amber-300 hover:bg-amber-600/20"
                    }`}
                  >
                    ⏭ {votedTarget === "SKIP" ? "Abstaining Selected" : "Skip Elimination (Abstain Vote)"}
                  </button>
                </div>

                <button
                  onClick={async () => {
                    try {
                      const res = await fetch(`http://localhost:8000/api/game/${cleanSessionId}/vote/finish`, {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ voter_name: playerName })
                      });
                      const data = await res.json();
                      if (res.ok) {
                        setVoteSubmitted(true);
                        setVoteResultMsg(data.message);
                        if (data.eliminated) {
                          setVoteResultMsg(`Tribunal Verdict: ${data.eliminated} has been banished!`);
                          if (data.eliminated === playerName) setIsGhost(true);
                        }
                      }
                    } catch (err) {
                      alert("Error submitting finish vote.");
                    }
                  }}
                  className="w-full bg-gradient-to-r from-red-800 to-red-950 hover:from-red-700 text-red-100 font-bold py-3.5 rounded-xl text-xs uppercase tracking-widest border border-red-500/50 shadow-xl transition"
                >
                  Finish Voting & Tally Results
                </button>
              </div>
            ) : (
              <div className="space-y-5 text-center font-sans py-4">
                <div className="p-4 bg-red-950/40 border border-red-500/40 rounded-xl space-y-2">
                  <p className="text-xs text-amber-200 font-bold">{voteResultMsg}</p>
                  <p className="text-[11px] text-slate-400 italic">Votes locked. Waiting for all investigators to conclude the tribunal...</p>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* FULL-SCREEN GAME OVER / VERDICT CINEMATIC OVERLAY */}
      {gameOver && (
        <div className="fixed inset-0 z-[200] bg-black/95 backdrop-blur-2xl flex items-center justify-center p-8 font-serif text-center pointer-events-auto">
          <div className={`max-w-3xl w-full p-10 rounded-3xl border-4 shadow-[0_0_100px_rgba(0,0,0,0.9)] space-y-5 animate-fade-in ${
            winnerSide === "AURORS" 
              ? "bg-[#0b1f13] border-emerald-500 text-emerald-100 shadow-[0_0_80px_rgba(16,185,129,0.4)]" 
              : "bg-[#260a0a] border-red-600 text-red-100 shadow-[0_0_80px_rgba(239,68,68,0.4)]"
          }`}>
            <span className="text-5xl block">{winnerSide === "AURORS" ? "🏆" : "⚡"}</span>
            <h1 className="text-2xl font-extrabold tracking-widest uppercase font-serif">
              {winnerSide === "AURORS" ? "VICTORY: THE TRUE AURORS PREVAIL" : "DEFEATED: THE DARK FORCES ESCAPED"}
            </h1>
            <p className="text-xs opacity-90 font-sans leading-relaxed max-w-lg mx-auto">
              {winnerSide === "AURORS"
                ? "The Ministry has been purged of corruption. The true culprit and their traitorous accomplices were successfully cast out into the shadows!"
                : "Justice has failed. The dark forces maintained control of the remaining chambers, plunging the Wizarding World into darkness."}
            </p>

            {caseRevealData && (
              <div className="bg-[#05070a]/80 border border-amber-500/40 p-4 rounded-xl text-left space-y-1 font-mono text-xs max-w-md mx-auto text-amber-200">
                <p className="text-amber-400 font-bold uppercase tracking-wider mb-2">Case File Official Reveal:</p>
                <p><strong>True Culprit:</strong> {caseRevealData.true_culprit}</p>
                <p><strong>Method Used:</strong> {caseRevealData.true_method}</p>
                <p><strong>Target Location:</strong> {caseRevealData.target_location}</p>
                <p><strong>Traitor / Accomplice:</strong> <span className="text-red-400 font-bold">{caseRevealData.true_traitor}</span></p>
              </div>
            )}

            <div className="pt-4">
              <button
                onClick={() => router.push("/")}
                className={`px-8 py-3.5 rounded-xl text-xs font-bold uppercase tracking-widest shadow-2xl transition transform hover:scale-105 font-sans cursor-pointer ${
                  winnerSide === "AURORS" 
                    ? "bg-emerald-600 hover:bg-emerald-500 text-white border border-emerald-400" 
                    : "bg-red-700 hover:bg-red-600 text-white border border-red-500"
                }`}
              >
                Return to Ministry Lobby
              </button>
            </div>
          </div>
        </div>
      )}

      {/* IMMERSIVE MARAUDER'S MAP MODAL */}
      {isMapOpen && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4">
          <div className="max-w-5xl w-full bg-[#dcc9a5] border-4 border-[#5c3a21] rounded-lg shadow-2xl overflow-hidden relative font-serif text-[#3b220d]">
            <div className="absolute inset-0 bg-[radial-gradient(#c8b087_1px,transparent_1px)] [background-size:16px_16px] opacity-40 pointer-events-none"></div>
            
            <div className="relative z-10 bg-[#cbb58f]/90 border-b-2 border-[#5c3a21]/40 px-6 py-4 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold tracking-widest text-[#3b220d] uppercase font-serif">The Marauder&apos;s Map</h2>
                <p className="text-[11px] text-[#5c3a21] italic mt-0.5">I solemnly swear that I am up to no good.</p>
              </div>
              <button
                onClick={() => setIsMapOpen(false)}
                className="bg-[#5c3a21] hover:bg-[#3b220d] text-[#f4e8c1] border border-[#3b220d] px-3 py-1 rounded text-xs font-sans transition shadow"
              >
                ✕ Mischief Managed
              </button>
            </div>

            <div className="relative z-10 p-6 grid grid-cols-2 gap-6 max-h-[60vh] overflow-y-auto">
              {[
                { name: "Ministry Atrium", blueprint: "[Central Atrium & Fountain Core Layout]" },
                { name: "Potions Dungeon", blueprint: "[Sub-Level Caverns & Storage Labyrinth]" },
                { name: "Forbidden Forest", blueprint: "[Perimeter Trails & Canopy Maze Layout]" },
                { name: "Restricted Library", blueprint: "[Tome Corridors & Archive Grid]" }
              ].map((room) => {
                const isHere = currentLocation === room.name;
                return (
                  <button
                    key={room.name}
                    onClick={() => handleRoomTravelRequest(room.name)}
                    disabled={isTraveling}
                    className={`p-5 rounded border-2 text-left transition space-y-3 relative bg-[#e8dbbf]/80 ${
                      isHere
                        ? "border-[#8b0000] ring-2 ring-[#8b0000]/50 shadow-lg bg-[#f0e4cc]"
                        : "border-[#5c3a21]/40 hover:border-[#5c3a21]"
                    }`}
                  >
                    <div className="flex items-center justify-between border-b border-[#5c3a21]/20 pb-2">
                      <span className="text-xs font-bold uppercase tracking-wider text-[#2c1808]">{room.name}</span>
                      {isHere && <span className="text-[10px] bg-[#8b0000] text-[#f4e8c1] px-2 py-0.5 rounded font-mono font-bold shadow">📍 You Are Here</span>}
                    </div>
                    <div className="text-[11px] text-[#5c3a21] font-mono tracking-tighter opacity-80 bg-[#d8c49c]/50 p-2 rounded border border-[#5c3a21]/20">
                      {room.blueprint}
                    </div>
                    {isHere && roommates.length > 0 && (
                      <div className="text-[10px] font-mono text-[#8b0000] font-bold flex items-center space-x-1 pt-1">
                        <span>👣 {roommates.length} investigator(s) sharing this room with you</span>
                      </div>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="relative z-10 bg-[#cbb58f]/90 border-t-2 border-[#5c3a21]/40 p-5 space-y-3">
              <div className="flex items-center justify-between text-xs font-bold text-[#3b220d] uppercase tracking-wider">
                <span>Active Location: {currentLocation}</span>
                <span className="text-[10px] font-mono text-[#5c3a21]">Footprint Tracker Active</span>
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                {roommates.length > 0 ? (
                  roommates.map((mate, idx) => (
                    <span key={idx} className="bg-[#e8dbbf] border border-[#5c3a21]/60 text-[#5c3a21] px-3 py-1 rounded text-xs font-mono shadow-sm flex items-center space-x-1">
                      <span>👣</span>
                      <span className="font-bold">{mate}</span>
                    </span>
                  ))
                ) : (
                  <span className="text-xs text-[#5c3a21]/70 italic">No wandering footsteps detected nearby in this room.</span>
                )}
              </div>
            </div>

          </div>
        </div>
      )}

    </main>
  );
}

export default function InvestigationPage() {
  return (
    <Suspense 
      fallback={
        <main className="min-h-screen bg-[#05070a] text-[#d4d4d8] flex flex-col items-center justify-center font-serif">
          <Loader2 className="w-8 h-8 animate-spin text-amber-400 mb-3" />
          <p className="text-xs uppercase tracking-widest font-sans text-amber-300">Assembling Case Files from the Knowledge Graph...</p>
        </main>
      }
    >
      <InvestigationContent />
    </Suspense>
  );
}