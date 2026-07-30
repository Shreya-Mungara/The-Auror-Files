import random
import uuid
from typing import Dict, List
from pydantic import BaseModel
from server.engine.builder import ArtifactTheftTemplate
from server.models.schemas import CausalChain
from server.engine.generator import generate_dynamic_alibis
from typing import Optional

# The expanded list of 8 roles
ALL_ROLES = [
    "Auror", "Wand Expert", "Potioneer", "Magizoologist", "Caretaker", "Librarian", "Castle Ghost", "Nosy Portrait"
]

class Player(BaseModel):
    name: str
    role: str
    is_ready: bool = False
    alibi: str = ""
    alibi_revealed: bool = False
    is_traitor: bool = False
    is_obliviated: bool = False
    secret_whisper: Optional[str] = None
    current_location: str = "Ministry Atrium"

class GameSession:
    def __init__(self, session_id: str):
        self.session_id = session_id
        self.status = "LOBBY"
        self.players = {}
        self.public_roles = []
        self.host_name = None
        self.traitor_name = None
        self.mystery = None
        self.clue_history = []
        self.round_votes = {} # {voter_name: target_name_or_skip}
        self.eliminated_players = set()
        self.voting_active = False
        self.discovered_clues_current_round = set() # Stores rooms cleared in this round, e.g., {"Potions Dungeon", "Restricted Library"}
        
        # Base location sub-tiers (neutral and spoiler-free)
        self.location_tiers = {
            "Ministry Atrium": {
                "tier_1": "Fountain of Magical Brethren (Public Hub)",
                "tier_2": "Security Checkpoint & Visitor Logs",
                "tier_3": "Restricted Administrative Archives"
            },
            "Potions Dungeon": {
                "tier_1": "Common Brewing Room & Cauldrons",
                "tier_2": "Private Ingredient Stores & Locked Cabinets",
                "tier_3": "Confidential Apothecary Ledger Room"
            },
            "Forbidden Forest": {
                "tier_1": "Outer Clearing & Path Trails",
                "tier_2": "Acromantula Nest Border & Disturbed Foliage",
                "tier_3": "Deep Canopy Ancient Shrine"
            },
            "Restricted Library": {
                "tier_1": "Main Reading Desks & Archives",
                "tier_2": "Locked Tome Section & Paged-Out Records",
                "tier_3": "The Forbidden Section Restricted Altar"
            }
        }

    def configure_mystery_location(self):
        """Dynamically marks the true mystery location's Tier 3 as the actual crime scene epicenter."""
        if self.mystery and hasattr(self.mystery, "location"):
            true_loc = self.mystery.location.value
            # If the generated location matches one of our map rooms, tag its tier_3 as the crime scene
            for loc_name in self.location_tiers:
                if loc_name.lower() in true_loc.lower() or true_loc.lower() in loc_name.lower():
                    self.location_tiers[loc_name]["tier_3"] = f"⚡ CRIME SCENE EPICENTER: {true_loc}"

class GameManager:
    def __init__(self):
        self.active_games: Dict[str, GameSession] = {}

    def create_game(self) -> str:
        """Creates a new game lobby and generates the mystery."""
        session_id = str(uuid.uuid4())[:8].lower() # Store uniformly as lowercase
        
        builder = ArtifactTheftTemplate()
        mystery = builder.generate()
        
        session = GameSession(session_id=session_id)
        session.mystery = mystery
        session.host_name = None # Track host name explicitly
        self.active_games[session_id] = session
        
        return session_id

    def join_game(self, session_id: str, player_name: str) -> str:
        """Adds a player to a lobby and assigns a random available role."""
        normalized_id = session_id.strip().lower()
        
        actual_session_id = next((s for s in self.active_games.keys() if s.lower() == normalized_id), None)
        
        if not actual_session_id:
            return "ERROR: Session not found"
            
        session = self.active_games[actual_session_id]
        if session.status != "LOBBY":
            return "ERROR: Game already started"
        
        taken_roles = [p.role for p in session.players.values()]
        available_roles = [r for r in ALL_ROLES if r not in taken_roles]
        
        if not available_roles:
            return "ERROR: Lobby is full"
        
        assigned_role = random.choice(available_roles)
        
        # The FIRST player to join the lobby becomes the host!
        is_first_player = len(session.players) == 0
        if is_first_player and not session.host_name:
            session.host_name = player_name.strip().lower()
        
        session.players[assigned_role] = Player(
            name=player_name, 
            role=assigned_role, 
            is_host=is_first_player or (player_name.strip().lower() == getattr(session, "host_name", ""))
        )
        
        return assigned_role

    def advance_round(self, session_id: str) -> str:
        session = self.active_games.get(session_id)
        if not session:
            return "ERROR: Session not found"

        if session.status == "LOBBY":
            session.status = "ROUND_1"
            session.voting_active = False
            session.configure_mystery_location()

            from server.main import graph # or import your global graph instance
            if hasattr(graph, 'nodes') and graph.nodes:
                session.public_case_files = graph.nodes
            
            players_list = list(session.players.values())
            if players_list:
                active_assigned_roles = [p.role for p in players_list]
                session.public_roles = [r for r in ALL_ROLES if r not in active_assigned_roles]
                
                # 1. Assign the Obliviated Culprit (matching the mystery's true culprit role/actor)
                true_culprit_actor = session.mystery.culprit.value
                for player in players_list:
                    if player.role.lower() in true_culprit_actor.lower() or true_culprit_actor.lower() in player.role.lower():
                        player.is_obliviated = True
                
                # Fallback if no direct name match: pick a random player to be obliviated
                if not any(p.is_obliviated for p in players_list):
                    random.choice(players_list).is_obliviated = True

                # 2. Assign one Traitor (Accomplice) from the remaining non-obliviated players if possible
                non_obliviated = [p for p in players_list if not p.is_obliviated]
                traitor_pool = non_obliviated if non_obliviated else players_list
                chosen_traitor = random.choice(traitor_pool)
                chosen_traitor.is_traitor = True
                session.traitor_name = chosen_traitor.name

                # 3. Generate dynamic alibis via generator.py
                # 3. Generate dynamic alibis for EVERY active role via generator.py
                active_roles_list = [p.role for p in players_list]
                generated_alibis = generate_dynamic_alibis(session.mystery, active_roles_list)

                # Collect a pool of valid generated alibis to borrow from if needed
                alibi_pool = list(generated_alibis.values())

                # 4. Distribute alibis dynamically without any hardcoded defaults
                for idx, player in enumerate(players_list):
                    # If the generator missed this specific role, dynamically pull from the generated pool using modulo index
                    player.alibi = generated_alibis.get(player.role, alibi_pool[idx % len(alibi_pool)] if alibi_pool else "No alibi recorded in archives.")
                    player.current_location = "Ministry Atrium" # Default starting location for all players
                    
                    if player.is_traitor:
                        player.secret_whisper = (
                            f"CONFIDENTIAL ACCOMPLICE DIRECTIVE: The method used was "
                            f"{session.mystery.method.value} near {session.mystery.location.value}. "
                            f"Find your obliviated partner and protect their secret."
                        )

            return session.status

        status_progression = {
            "ROUND_1": "ROUND_2",
            "ROUND_2": "ROUND_3",
            "ROUND_3": "RESOLUTION"
        }
        session.status = status_progression.get(session.status, "RESOLUTION")

        session.voting_active = False

        return session.status

    def cast_round_vote(self, session_id: str, voter_name: str, target_vote: str) -> dict:
        session = self.active_games.get(session_id)
        if not session:
            return {"error": "Session not found"}
            
        session.round_votes[voter_name] = target_vote # target_vote can be a player name or "SKIP"
        
        active_players = [p for p in session.players.values() if p.name not in session.eliminated_players]
        
        # Check if everyone active has voted
        if len(session.round_votes) >= len(active_players):
            # Tally votes
            vote_counts = {}
            skip_count = 0
            for v in session.round_votes.values():
                if v == "SKIP":
                    skip_count += 1
                else:
                    vote_counts[v] = vote_counts.get(v, 0) + 1
            
            session.round_votes = {} # Reset for next round
            
            # Check for max votes
            if not vote_counts:
                return {"status": "resolved", "eliminated": None, "message": "The council chose to skip elimination this round."}
                
            max_votes = max(vote_counts.values())
            top_candidates = [name for name, count in vote_counts.items() if count == max_votes]
            
            # Tie rule: if there's a tie, nobody gets eliminated
            if len(top_candidates) > 1 or skip_count >= max_votes:
                return {"status": "resolved", "eliminated": None, "message": "The votes were tied or skipped. No one was cast out."}
                
            eliminated = top_candidates[0]
            session.eliminated_players.add(eliminated)
            
            # Check if true culprit was caught
            true_culprit_actor = session.mystery.culprit.value
            is_true_culprit = eliminated.lower() in true_culprit_actor.lower() or true_culprit_actor.lower() in eliminated.lower()
            
            return {
                "status": "resolved",
                "eliminated": eliminated,
                "is_true_culprit": is_true_culprit,
                "message": f"{eliminated} has been cast out by majority vote!"
            }
            
        return {"status": "waiting", "message": "Vote recorded. Waiting for remaining investigators..."}

    def set_player_ready(self, session_id: str, player_name: str) -> str:
        """Marks a specific player as ready to start."""
        if session_id not in self.active_games:
            return "ERROR: Session not found"
            
        session = self.active_games[session_id]
        
        # Search for the player by name and flip their status
        for player in session.players.values():
            if player.name == player_name:
                player.is_ready = True
                return "Ready"
                
        return "ERROR: Player not found in this lobby"

    def check_all_ready(self, session_id: str) -> bool:
        """Returns True only if the lobby has players and ALL of them are ready."""
        session = self.active_games.get(session_id)
        if not session or not session.players:
            return False
            
        # Check if every single player object has is_ready == True
        return all(player.is_ready for player in session.players.values())
    
# Create a global instance to hold our games in memory
game_manager = GameManager()