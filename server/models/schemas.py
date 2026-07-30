from typing import List, Dict, Optional
from pydantic import BaseModel

# --- 1. THE OBSERVATION LAYER (What players perceive) ---
class ObservableProperties(BaseModel):
    appearance: Optional[str] = None
    color: Optional[str] = None
    texture: Optional[str] = None
    smell: Optional[str] = None
    sound: Optional[str] = None
    magical_signature: Optional[str] = None
    environmental_effects: Optional[str] = None

# --- 2. THE UNIVERSAL ENTITY (The base of the Knowledge Graph) ---
class BaseEntity(BaseModel):
    id: str  # e.g., "ing_boomslang_skin"
    name: str
    category: str
    aliases: List[str] = []
    short_description: str
    
    observable_properties: ObservableProperties
    engine_only_relationships: Dict[str, List[str]] = {}
    
    rarity: str = "Common"
    danger_level: int = 1
    tags: List[str] = []
    roles_likely_to_identify: List[str] = []

# --- 3. CATEGORY EXTENSIONS (Specific object types) ---
class PotionEntity(BaseEntity):
    category: str = "Potion"
    brew_time_days: int = 0
    required_equipment: List[str] = []

class CreatureEntity(BaseEntity):
    category: str = "Creature"
    habitat: List[str] = []
    diet: str = "Unknown"
    tracks_description: str = ""
    defensive_behavior: str = ""

class SpellEntity(BaseEntity):
    category: str = "Spell"
    incantation: str = ""
    wand_movement: str = ""
    counter_spell_id: Optional[str] = None

from enum import Enum

class Location(str, Enum):
    ASTRONOMY_TOWER = "Astronomy Tower"
    POTIONS_DUNGEON = "Potions Dungeon"
    FORBIDDEN_WOODS = "Forbidden Woods"
    HEADMASTERS_OFFICE = "Headmaster's Office"

class Method(str, Enum):
    POLYJUICE = "Polyjuice Potion"
    IMPERIUS = "Mind Control Curse"
    INVISIBILITY = "Invisibility Cloak"
    PORTKEY = "Unauthorized Portkey"

class Culprit(str, Enum):
    RIVAL_STUDENT = "Rival Student"
    DISGRUNTLED_PROFESSOR = "Disgruntled Professor"
    MINISTRY_OFFICIAL = "Corrupt Ministry Official"

class MysteryEventNode(BaseModel):
    step_order: int
    event_type: str
    actor: str
    action: str
    location: str
    derived_clues: List[str]

class CausalChain(BaseModel):
    template_id: str
    culprit: Culprit
    method: Method
    location: Location
    nodes: List[MysteryEventNode]
    is_solvable: bool