import random
from server.engine.generator import generate_clue_for_node
from server.models.schemas import Method
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from server.engine.game_manager import game_manager
from server.engine.data_loader import KnowledgeGraph
from fastapi.middleware.cors import CORSMiddleware
import json
from pathlib import Path
import os


# Map roles to their specific timeline nodes
role_to_event = {
    "Auror": "MOTIVE_FORMED",
    "Wand Expert": "EXECUTION",
    "Potioneer": "EVIDENCE_LEFT",
    "Magizoologist": "WITNESS",
    "Caretaker": "EXECUTION",
    "Librarian": "MOTIVE_FORMED",
    "Castle Ghost": "WITNESS",
    "Nosy Portrait": "EVIDENCE_LEFT"
}

app = FastAPI(title="The Auror Files API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Allows requests from your Next.js frontend (localhost:3000)
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Boot up the Knowledge Graph when the server starts
graph = KnowledgeGraph()
graph.initialize_graph(data_directory="data")

# --- API Models ---
class JoinRequest(BaseModel):
    player_name: str

class MoveRequest(BaseModel):
    player_name: str
    target_location: str

class EntityNode:
    def __init__(self, raw_data: dict):
        self.id = raw_data.get("id")
        self.name = raw_data.get("name")
        self.category = raw_data.get("category")
        self.identification = raw_data.get("identification", {})
        self.regular = raw_data.get("regular", {})
        self.expert = raw_data.get("expert", {})
        self.engine = raw_data.get("engine", {})


# --- Endpoints ---
@app.get("/api/dictionary/all")
def get_dictionary():
    """Returns all loaded entities from the KnowledgeGraph with regular/expert fields."""
    all_entities = []
    for entity_id, entity in graph.entities.items():
        all_entities.append(entity.dict() if hasattr(entity, 'dict') else entity)
    return {"entities": all_entities}

from fastapi import Request
import re

@app.middleware("http")
async def normalize_session_id_middleware(request: Request, call_next):
    path = request.url.path
    # This regex matches "/api/game/{session_id}/..." in the URL path
    match = re.match(r"^(/api/game/)([^/]+)(/.*)?$", path)
    if match:
        prefix, session_id, suffix = match.groups()
        # Rebuild the path with the session_id converted to lowercase
        lower_session_id = session_id.lower()
        if session_id != lower_session_id:
            # Mutate the scope path so FastAPI routes it to the lowercase version
            new_path = f"{prefix}{lower_session_id}{suffix or ''}"
            request.scope["path"] = new_path
            
    response = await call_next(request)
    return response

@app.on_event("startup")
def startup_event():
    # Initialize the Knowledge Graph memory on server boot
    graph.initialize_graph()

@app.post("/api/game/create")
def create_game():
    """Creates a new game lobby and returns the room code."""
    session_id = game_manager.create_game()
    return {"session_id": session_id, "message": "Game created successfully!"}

@app.post("/api/game/{session_id}/join")
def join_game(session_id: str, request: JoinRequest):
    """Allows a player to join a lobby and assigns them a random role."""
    result = game_manager.join_game(session_id, request.player_name)
    
    if result.startswith("ERROR"):
        raise HTTPException(status_code=400, detail=result)
        
    return {
        "message": f"{request.player_name} joined the investigation!", 
        "assigned_role": result
    }

@app.get("/api/game/{session_id}/status")
def get_status(session_id: str):
    normalized_id = session_id.strip().lower()
    session = game_manager.active_games.get(normalized_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")
    
    players_data = {}
    for role, p in session.players.items():
        is_this_host = (p.name.strip().lower() == getattr(session, "host_name", "").strip().lower()) or getattr(p, "is_host", False)
        
        players_data[role] = {
            "name": p.name,
            "role": p.role,
            "is_ready": getattr(p, "is_ready", False),
            "is_host": is_this_host,
            "is_eliminated": p.name in getattr(session, "eliminated_players", set())
        }

    voting_is_active = getattr(session, "voting_active", False)
    game_over = getattr(session, "game_over", False)
    
    case_reveal = None
    if game_over and session.mystery:
        truth = session.mystery
        true_culprit_player = next((p.name for p in session.players.values() if getattr(p, "is_obliviated", False)), truth.culprit.value)
        traitor_players = [p.name for p in session.players.values() if getattr(p, "is_traitor", False)]
        traitor_name = ", ".join(traitor_players) if traitor_players else "None / Undetected"
        case_reveal = {
            "true_culprit": true_culprit_player,
            "true_method": truth.method.value,
            "target_location": truth.location.value,
            "true_traitor": traitor_name
        }

    return {
        "session_id": session.session_id,
        "status": session.status,
        "players": players_data,
        "host_name": getattr(session, "host_name", ""),
        "voting_active": voting_is_active,
        "game_over": game_over,
        "winner_side": getattr(session, "winner_side", None),
        "case_reveal": case_reveal,
        "revealed_alibis": getattr(session, "revealed_alibis_map", {})
    }

@app.post("/api/game/{session_id}/ready/{player_name}")
def set_ready(session_id: str, player_name: str):
    """Flips a player's status to ready."""
    normalized_id = session_id.strip().lower()
    result = game_manager.set_player_ready(normalized_id, player_name)
    if result.startswith("ERROR"):
        raise HTTPException(status_code=400, detail=result)
        
    return {"message": f"{player_name} is ready!"}

@app.post("/api/game/{session_id}/start")
def start_game(session_id: str, payload: dict = None):
    """Moves the game from LOBBY to ROUND_1, restricted to host, requires min 3 players."""
    normalized_id = session_id.strip().lower()
    session = game_manager.active_games.get(normalized_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")
    
    # Enforce minimum player limit of 3 (max capacity boundary can also be checked here if needed)
    if len(session.players) < 3:
        raise HTTPException(status_code=400, detail="Cannot launch: At least 3 investigators are required to begin.")
    
    # Optional host check if player_name is passed
    if payload and "player_name" in payload:
        p_name = payload.get("player_name")
        player = next((p for p in session.players.values() if p.name.strip().lower() == p_name.strip().lower()), None)
        if player and not getattr(player, "is_host", False):
            raise HTTPException(status_code=403, detail="Only the room host can launch the investigation.")
    
    if session.status != "LOBBY":
        return {"message": "Game has already started!"}
        
    if not game_manager.check_all_ready(normalized_id):
        raise HTTPException(
            status_code=400, 
            detail="Cannot start the game yet. Not all players are ready!"
        )
        
    game_manager.advance_round(normalized_id)
    return {"status": session.status, "message": "The investigation has begun!"}

@app.get("/api/game/{session_id}/public-files")
def get_public_files(session_id: str):
    """Returns structured public records and regular dictionary overviews from loaded JSON entities."""
    session = game_manager.active_games.get(session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")
        
    if session.status == "LOBBY":
        return {"message": "The game hasn't started yet. Public files are sealed."}

    tier_map = {"ROUND_1": 1, "ROUND_2": 2, "ROUND_3": 3}
    current_tier = tier_map.get(session.status, 1)
    
    public_records = {}
    
    # Loop through loaded entities in graph.nodes and aggregate public dictionary overviews
    for entity_id, entity_data in graph.nodes.items():
        name = entity_data.get("name", entity_id)
        category = entity_data.get("category", "archive")
        regular_data = entity_data.get("regular", {})
        
        overview_list = regular_data.get("overview", [])
        overview_text = " ".join(overview_list) if overview_list else "Ministry archival record unclassified."
        
        observable_signs = regular_data.get("observable_signs", [])
        
        public_records[name] = {
            "category": category,
            "overview": overview_text,
            "observable_signs": observable_signs,
            "identification": entity_data.get("identification", {})
        }

    return {
        "round": session.status,
        "tier": current_tier,
        "public_case_files": public_records
    }

# 2. Player Private Info Endpoint (Alibis & Secret Whispers)
@app.get("/api/game/{session_id}/player/{player_name}")
def get_player_private_info(session_id: str, player_name: str):
    session = game_manager.active_games.get(session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")
        
    player = next((p for p in session.players.values() if p.name.strip().lower() == player_name.strip().lower()), None)
    if not player:
        raise HTTPException(status_code=404, detail="Player not found in this session")
        
    is_traitor = getattr(player, 'is_traitor', False)
    directive = getattr(player, 'secret_whisper', None)
    
    if is_traitor and not directive and session.mystery:
        directive = (
            f"CONFIDENTIAL ACCOMPLICE DIRECTIVE: The method used was "
            f"{session.mystery.method.value} near {session.mystery.location.value}. "
            f"Find your obliviated partner and protect their secret."
        )
    elif not is_traitor or not directive:
        directive = "Your mind is clear. No illicit directives intercepted."

    alibi_text = player.alibi if isinstance(player.alibi, str) else str(player.alibi.get("alibi", "No alibi registered."))

    return {
        "player_name": player.name,
        "role": player.role,
        "alibi": alibi_text,
        "private_alibi": alibi_text,
        "is_alibi_revealed": getattr(player, 'alibi_revealed', False),
        "is_traitor": is_traitor,
        "secret_whisper": directive,
        "current_location": getattr(player, 'current_location', "Ministry Atrium")
    }

@app.post("/api/game/{session_id}/move")
def move_player(session_id: str, request: MoveRequest):
    normalized_id = session_id.strip().lower()
    session = game_manager.active_games.get(normalized_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")
        
    player_name = request.player_name
    target_location = request.target_location
    
    player = next((p for p in session.players.values() if p.name.strip().lower() == player_name.strip().lower()), None)
    if not player:
        raise HTTPException(status_code=404, detail=f"Player '{player_name}' not found.")
    
    current_loc = getattr(player, 'current_location', "Ministry Atrium")
    
    # If the request comes with a header or bypass flag, or if we want to ensure any movement changes location:
    # Let's update the location immediately so backend persistence tracks it correctly
    player.current_location = target_location
    if not hasattr(session, "player_locations"):
        session.player_locations = {}
    session.player_locations[player.name] = target_location

    roommates = [
        p.name for p in session.players.values() 
        if getattr(p, 'current_location', 'Ministry Atrium').strip().lower() == target_location.strip().lower() 
        and p.name.strip().lower() != player_name.strip().lower()
    ]

    return {
        "requires_trivia": False,
        "player": player_name,
        "current_location": target_location,
        "investigators_present": roommates
    }

@app.get("/api/game/{session_id}/vault/{player_name}")
def get_room_filtered_vault(session_id: str, player_name: str):
    normalized_id = session_id.strip().lower()
    session = game_manager.active_games.get(normalized_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")
        
    player = next((p for p in session.players.values() if p.name.strip().lower() == player_name.strip().lower()), None)
    if not player:
        raise HTTPException(status_code=404, detail="Player not found")
        
    loc = getattr(player, 'current_location', "Ministry Atrium")
    
    # STRICT ROOM-BASED KNOWLEDGE VAULT FILTERING RULES:
    # - Potions Dungeon -> potions, ingredients
    # - Restricted Library -> spells, artifacts
    # - Forbidden Forest -> creatures, plants
    # - Ministry Atrium -> artifacts, locations
    room_category_filters = {
        "Ministry Atrium": ["artifact", "location"],
        "Potions Dungeon": ["potion", "ingredient"],
        "Restricted Library": ["spell", "artifact"],
        "Forbidden Forest": ["creature", "plant"]
    }
    
    allowed_cats = room_category_filters.get(loc, [])
    
    filtered_entities = {}
    for entity_id, entity_data in graph.nodes.items():
        cat = str(entity_data.get("category", "")).strip().lower()
        # Only include entity if its category matches the current room's strict filter
        if any(c in cat for c in allowed_cats):
            name = entity_data.get("name", entity_id)
            regular_data = entity_data.get("regular", {})
            overview_list = regular_data.get("overview", [])
            filtered_entities[name] = {
                "category": entity_data.get("category"),
                "overview": " ".join(overview_list) if overview_list else "Archival record unclassified.",
                "observable_signs": regular_data.get("observable_signs", []),
                "identification": entity_data.get("identification", {})
            }
            
    return {
        "current_location": loc,
        "active_category_filter": allowed_cats,
        "public_case_files": filtered_entities, # Matches frontend expectation
        "entities": filtered_entities
    }

@app.get("/api/game/{session_id}/trivia/random")
def get_round_trivia(session_id: str):
    session = game_manager.active_games.get(session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")
        
    # Map game rounds to trivia difficulty levels
    round_to_difficulty = {
        "ROUND_1": "easy",
        "ROUND_2": "medium",
        "ROUND_3": "medium-hard"
    }
    
    target_difficulty = round_to_difficulty.get(session.status, "easy")
    
    trivia_path = Path("data/trivia.json")
    if not trivia_path.exists():
        raise HTTPException(status_code=404, detail="trivia.json file not found in data directory.")
        
    with open(trivia_path, "r", encoding="utf-8") as f:
        data = json.load(f)
        
    questions = data.get("questions", [])
    
    # Filter questions matching the current round's difficulty
    filtered_questions = [q for q in questions if q.get("difficulty", "easy").lower() == target_difficulty.lower()]
    
    # Fallback if no exact match is found in that difficulty bracket
    if not filtered_questions:
        filtered_questions = questions
        
    if not filtered_questions:
        raise HTTPException(status_code=404, detail="No questions found in trivia.json.")
        
    selected = random.choice(filtered_questions)
    return selected

class AlibiRevealRequest(BaseModel):
    player_name: str

class AlibiRevealRequest(BaseModel):
    player_name: str

@app.post("/api/game/{session_id}/reveal-alibi")
def reveal_alibi(session_id: str, request: AlibiRevealRequest):
    normalized_id = session_id.strip().lower()
    session = game_manager.active_games.get(normalized_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")
        
    if session.status == "ROUND_1":
        raise HTTPException(status_code=400, detail="Alibis are strictly classified and cannot be revealed during Round 1.")
        
    p_name = request.player_name.strip().lower()
    player = next((p for p in session.players.values() if p.name.strip().lower() == p_name.lower()), None)
    
    if not player:
        raise HTTPException(status_code=404, detail="Player not found in this session")
        
    player.alibi_revealed = True
    
    # Store shared alibis globally in the session
    if not hasattr(session, "revealed_alibis_map"):
        session.revealed_alibis_map = {}
        
    alibi_text = player.alibi if isinstance(player.alibi, str) else str(player.alibi.get("alibi", "No alibi registered."))
    session.revealed_alibis_map[player.name] = alibi_text

    return {
        "status": "success", 
        "message": f"{player.name}'s alibi has been broadcasted to the investigation archives.",
        "revealed_alibis": session.revealed_alibis_map
    }

class VoteCastRequest(BaseModel):
    voter_name: str
    target_vote: str # Player name, "SKIP", or "" to deselect

@app.get("/api/game/{session_id}/trivia/hard")
def get_hard_trivia(session_id: str):
    # Path resolution to find trivia.json in your data directory
    possible_paths = ["server/data/trivia.json", "data/trivia.json", "../server/data/trivia.json"]
    trivia_path = next((p for p in possible_paths if os.path.exists(p)), "data/trivia.json")
    
    if os.path.exists(trivia_path):
        with open(trivia_path, 'r', encoding='utf-8') as f:
            trivia_data = json.load(f)
            items = trivia_data if isinstance(trivia_data, list) else trivia_data.get("questions", [])
            
            # Filter for hard or expert questions
            hard_questions = [q for q in items if str(q.get("difficulty", "")).lower() in ["hard", "expert"]]
            
            if hard_questions:
                selected = random.choice(hard_questions)
                return {
                    "id": selected.get("id", 1),
                    "difficulty": selected.get("difficulty", "hard"),
                    "question": selected.get("question"),
                    "options": selected.get("options", []),
                    "answer": selected.get("answer")
                }
                
    # Fallback if file isn't found
    return {
        "id": 99,
        "difficulty": "hard",
        "question": "What rare ingredient is the primary component in the Veritaserum potion?",
        "options": ["Bicorn horn powder", "Sopophorous bean juice", "Diricawl feathers", "Acromantula venom"],
        "answer": "Sopophorous bean juice"
    }

@app.post("/api/game/{session_id}/room/solve-clue")
def solve_room_clue(session_id: str, request: dict):
    normalized_id = session_id.strip().lower()
    session = game_manager.active_games.get(normalized_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")
        
    room_name = request.get("room_name")
    player_role = request.get("player_role", "Auror")
    
    tier_map = {"ROUND_1": 1, "ROUND_2": 2, "ROUND_3": 3}
    current_tier = tier_map.get(session.status, 1)
    
    # Initialize round-specific clue cache if it doesn't exist
    if not hasattr(session, "round_room_clues"):
        session.round_room_clues = {}
    
    round_key = f"{session.status}_{room_name}"
    
    # If this room's clue for this exact round/tier already exists, reuse it for all players!
    if round_key in session.round_room_clues:
        generated_clue = session.round_room_clues[round_key]
    else:
        # Match a node from the mystery timeline for this room
        matching_node = next((n for n in session.mystery.nodes if room_name.lower() in n.location.lower() or n.location.lower() in room_name.lower()), session.mystery.nodes[0])
        
        banned_terms = [session.mystery.culprit.value, session.mystery.method.value]
        generated_clue = generate_clue_for_node(node=matching_node, player_role=player_role, tier=current_tier, banned_words=banned_terms)
        session.round_room_clues[round_key] = generated_clue

    if not hasattr(session, "discovered_clues_current_round"):
        session.discovered_clues_current_round = set()
        
    already_unlocked = room_name in session.discovered_clues_current_round
    if not already_unlocked:
        session.discovered_clues_current_round.add(room_name)
        if hasattr(session, "clue_history"):
            session.clue_history.append({
                "round": session.status,
                "source": f"Room Investigation ({room_name})",
                "tier": current_tier,
                "clue": generated_clue
            })
        
    if len(session.discovered_clues_current_round) >= 4:
        session.voting_active = True
        
    return {
        "success": True,
        "clue": generated_clue,
        "tier": current_tier,
        "already_unlocked": already_unlocked,
        "voting_unlocked": session.voting_active,
        "clues_count": len(session.discovered_clues_current_round)
    }

class VoteCastRequest(BaseModel):
    voter_name: str
    target_vote: str # Player name, "SKIP", or "" to deselect

@app.post("/api/game/{session_id}/vote/cast")
def cast_vote(session_id: str, request: VoteCastRequest):
    normalized_id = session_id.strip().lower()
    session = game_manager.active_games.get(normalized_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")
        
    voter = request.voter_name.strip()
    target = request.target_vote.strip()

    eliminated = getattr(session, "eliminated_players", set())
    if target and target != "SKIP" and target in eliminated:
        raise HTTPException(status_code=400, detail="Ministry decree blocks voting for eliminated players.")
    
    # Find the voter's actual assigned role to prevent them from voting for it
    voter_player = next((p for p in session.players.values() if p.name.strip().lower() == voter.lower()), None)
    voter_role = voter_player.role if voter_player else ""
    
    if target and voter_role.lower() == target.lower():
        raise HTTPException(status_code=400, detail="Ministry decree strictly blocks voting for your own assigned role.")
        
    if not hasattr(session, "votes"):
        session.votes = {}
        
    if target == "":
        session.votes.pop(voter, None)
    else:
        session.votes[voter] = target
        
    return {"status": "success", "votes": session.votes}

class VoteFinishRequest(BaseModel):
    voter_name: str

@app.post("/api/game/{session_id}/vote/finish")
def finish_voting(session_id: str, request: VoteFinishRequest):
    normalized_id = session_id.strip().lower()
    session = game_manager.active_games.get(normalized_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")
        
    if not hasattr(session, "voting_finished"):
        session.voting_finished = []
    if not hasattr(session, "votes"):
        session.votes = {}
    if not hasattr(session, "eliminated_players"):
        session.eliminated_players = set()
    if not hasattr(session, "game_over"):
        session.game_over = False
    if not hasattr(session, "winner_side"):
        session.winner_side = None
        
    voter = request.voter_name.strip()
    if voter not in session.voting_finished:
        session.voting_finished.append(voter)
        
    living_players = [p.name for p in session.players.values() if p.name not in session.eliminated_players]
    all_finished = len(session.voting_finished) >= len(living_players)
    
    eliminated = None
    if all_finished:
        tally = {}
        for v, t in session.votes.items():
            if t and t != "SKIP":
                tally[t] = tally.get(t, 0) + 1
        
        if tally:
            max_votes = max(tally.values())
            top_suspects = [name for name, count in tally.items() if count == max_votes]
            if len(top_suspects) == 1:
                target_role = top_suspects[0]
                matched_player_name = target_role
                for player_obj in session.players.values():
                    if player_obj and player_obj.role.strip().lower() == target_role.strip().lower():
                        matched_player_name = player_obj.name
                        break
                eliminated = matched_player_name
                session.eliminated_players.add(eliminated)

        # --- NEW WIN/LOSS VISION CHECK ---
        truth = session.mystery
        true_culprit_player = next((p.name for p in session.players.values() if getattr(p, "is_obliviated", False)), truth.culprit.value)
        traitors = [p.name for p in session.players.values() if getattr(p, "is_traitor", False)]
        
        # 1. If the Culprit gets eliminated anytime, Good people win immediately!
        culprit_eliminated = eliminated and eliminated.strip().lower() == true_culprit_player.strip().lower()
        
        current_living = [p for p in session.players.values() if p.name not in session.eliminated_players]
        
        if culprit_eliminated:
            session.game_over = True
            session.winner_side = "AURORS"
        elif len(current_living) <= 2 or session.status == "ROUND_3":
            # 2. If 2 people remain or Round 3 ends, check who is left
            evil_remaining = [p for p in current_living if p.name == true_culprit_player or p.name in traitors]
            if len(evil_remaining) > 0:
                session.game_over = True
                session.winner_side = "CULPRITS"
            else:
                session.game_over = True
                session.winner_side = "AURORS"
        else:
            game_manager.advance_round(normalized_id)

        session.voting_active = False
        session.voting_finished = []
        session.votes = {}
        session.discovered_clues_current_round = set()

    return {
        "all_finished": all_finished,
        "eliminated": eliminated,
        "game_over": session.game_over,
        "winner_side": session.winner_side,
        "message": f"Vote registered. {len(session.voting_finished)}/{len(living_players)} investigators finished."
    }


@app.get("/api/game/{session_id}/spectator/{player_name}")
def get_spectator_feed(session_id: str, player_name: str):
    session = game_manager.active_games.get(session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")
        
    is_eliminated = player_name in session.eliminated_players
    if not is_eliminated:
        return {"is_ghost": False}
        
    # Find true culprit player to mirror their view
    true_culprit_actor = session.mystery.culprit.value
    culprit_player = next((p for p in session.players.values() if p.role.lower() in true_culprit_actor.lower() or true_culprit_actor.lower() in p.role.lower()), None)
    
    return {
        "is_ghost": True,
        "ghost_message": "You have been cast out. You now wander the castle as a silent spectator bound to the true culprit's perspective.",
        "true_culprit_perspective": {
            "name": culprit_player.name if culprit_player else "Unknown",
            "role": culprit_player.role if culprit_player else "Unknown",
            "secret_whisper": culprit_player.secret_whisper if culprit_player else "No data."
        }
    }

@app.get("/api/game/{session_id}/clue/{player_name}")
def get_clue(session_id: str, player_name: str):
    """Generates and returns the specific clue and secret expert handbook data for a player based on their role."""
    session = game_manager.active_games.get(session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")
        
    # Find the player's role and private state
    player = next((p for p in session.players.values() if p.name == player_name), None)
    if not player:
        raise HTTPException(status_code=404, detail="Player not found in this session")

    # Map the current game status to a Clue Tier
    tier_map = {"ROUND_1": 1, "ROUND_2": 2, "ROUND_3": 3}
    current_tier = tier_map.get(session.status)
    
    if not current_tier:
        return {"message": "No clues available right now."}

    # Banned words to prevent the LLM from spoiling the game
    banned_terms = [
        session.mystery.culprit.value, 
        session.mystery.method.value,
        "Polyjuice", "Portkey", "Imperius", "Invisibility", "Cloak"
    ]
    
    target_event = role_to_event.get(player.role)
    target_node = next((n for n in session.mystery.nodes if n.event_type == target_event), None)

    # --- 4-ROLE KNOWLEDGE GRAPH & EXPERT HANDBOOK INJECTION ---
    specific_evidence = None
    role_expert_handbook = None
    expert_handbooks_list = []
        # Map roles to their entity categories matching your JSON schemas
    ROLE_TO_CATEGORY = {
        "Potioneer": "potion",
        "Wand Expert": "spell",
        "Magizoologist": "creature",
        "Auror": ["artifact", "location", "plant", "ingredient"]
    }
        
    raw_cats = ROLE_TO_CATEGORY.get(player.role, [])
    allowed_cats = [raw_cats.lower()] if isinstance(raw_cats, str) else [c.lower() for c in raw_cats]
    
    for entity_id, entity_data in graph.nodes.items():
        cat = str(entity_data.get("category", "")).lower()
        if any(allowed in cat for allowed in allowed_cats):
            expert_handbooks_list.append({
                "entity_name": entity_data.get("name"),
                "category": entity_data.get("category"),
                "identification": entity_data.get("identification", {}),
                "expert_handbook": entity_data.get("expert", {}),
                "engine_metadata": entity_data.get("engine", {})
            })

    # --- SECURE TRAITOR CHECK (Fixed for player names) ---
    is_traitor = getattr(player, 'is_traitor', False)

    if is_traitor:
        secret_whisper = getattr(
            player, 
            'secret_whisper', 
            f"CONFIDENTIAL ACCOMPLICE DIRECTIVE: The method used was {session.mystery.method.value}. Protect your secret."
        )
    else:
        secret_whisper = "🔒 Clear. No illicit directives or accomplice whispers intercepted on your channel."

    # Generate the narrative clue via LLaMA
    clue_text = generate_clue_for_node(
        node=target_node,
        player_role=player.role,
        specific_evidence=specific_evidence,
        tier=current_tier,
        banned_words=banned_terms
    )
    
    # Save this player's clue to session history
    if hasattr(session, "clue_history"):
        session.clue_history.append({
            "round": session.status,
            "source": f"Player Clue ({player.name} - {player.role})",
            "tier": current_tier,
            "clue": clue_text
        })
    
    # RETURN WITH THE SCROLLABLE EXPERT HANDBOOKS LIST & FIXED TRAITOR STATUS
    return {
        "round": session.status,
        "tier": current_tier,
        "role": player.role,
        "private_alibi": player.alibi,
        "is_alibi_revealed": getattr(player, 'alibi_revealed', False),
        "secret_whisper": secret_whisper,
        "clue": clue_text,
        "expert_handbook": expert_handbooks_list[0] if expert_handbooks_list else None, # Fallback single item
        "expert_handbooks": expert_handbooks_list # Full scrollable dictionary list for your domain
    }