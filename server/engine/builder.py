import random
from server.models.schemas import Location, Method, Culprit, MysteryEventNode, CausalChain
from server.engine.generator import generate_clue_for_node

# The matrix that prevents logical contradictions
RESTRICTIONS = {
    Method.PORTKEY: {
        "forbidden_locations": [Location.HEADMASTERS_OFFICE, Location.POTIONS_DUNGEON]
    },
    Culprit.RIVAL_STUDENT: {
        "forbidden_methods": [Method.IMPERIUS]
    }
}

def is_valid_combination(culprit: Culprit, method: Method, location: Location) -> bool:
    if method in RESTRICTIONS and "forbidden_locations" in RESTRICTIONS[method]:
        if location in RESTRICTIONS[method]["forbidden_locations"]:
            return False
            
    if culprit in RESTRICTIONS and "forbidden_methods" in RESTRICTIONS[culprit]:
        if method in RESTRICTIONS[culprit]["forbidden_methods"]:
            return False
            
    return True

class ArtifactTheftTemplate:
    def __init__(self):
        self.template_id = "ARTIFACT_THEFT"
        
    def generate(self) -> CausalChain:
        culprit = random.choice(list(Culprit))
        method = random.choice(list(Method))
        location = random.choice(list(Location))
        
        attempts = 0
        while not is_valid_combination(culprit, method, location):
            culprit = random.choice(list(Culprit))
            method = random.choice(list(Method))
            location = random.choice(list(Location))
            attempts += 1
            if attempts > 100:
                raise Exception("Failed to find a valid combination.")

        # 3. Build the Full 7-Step Causal Chain
        nodes = [
            MysteryEventNode(
                step_order=1,
                event_type="MOTIVE_FORMED",
                actor=culprit.value,
                action="Developed a grudge or need for power",
                location="Unknown",
                derived_clues=[]
            ),
            MysteryEventNode(
                step_order=2,
                event_type="MEANS_ACQUIRED",
                actor=culprit.value,
                action=f"Secretly acquired the {method.value}",
                location="Unknown",
                derived_clues=[]
            ),
            MysteryEventNode(
                step_order=3,
                event_type="TRAVEL",
                actor=culprit.value,
                action="Traveled stealthily to the target area",
                location=location.value,
                derived_clues=[]
            ),
            MysteryEventNode(
                step_order=4,
                event_type="EXECUTION",
                actor=culprit.value,
                action=f"Stole the artifact using the {method.value}",
                location=location.value,
                derived_clues=[]
            ),
            MysteryEventNode(
                step_order=5,
                event_type="EVIDENCE_LEFT",
                actor=culprit.value,
                action="Carelessly left behind a trace of the method",
                location=location.value,
                derived_clues=[]
            ),
            MysteryEventNode(
                step_order=6,
                event_type="COVER_UP",
                actor=culprit.value,
                action="Attempted to cast a concealment charm over the area",
                location=location.value,
                derived_clues=[]
            ),
            MysteryEventNode(
                step_order=7,
                event_type="WITNESS",
                actor="Unknown Bystander",
                action="Heard or saw a fleeting detail of the escape",
                location="Nearby Hallway",
                derived_clues=[]
            )
        ]

        return CausalChain(
            template_id=self.template_id,
            culprit=culprit,
            method=method,
            location=location,
            nodes=nodes,
            is_solvable=True
        )

if __name__ == "__main__":
    from server.engine.data_loader import KnowledgeGraph
    from server.engine.generator import generate_clue_for_node
    
    # 1. Boot up the Knowledge Graph
    graph = KnowledgeGraph()
    graph.initialize_graph(data_directory="data") 
    
    # 2. Generate the mystery
    builder = ArtifactTheftTemplate()
    mystery = builder.generate()
    
    print("\n=== THE AUROR FILES: CASE TIMELINE ===")
    print(f"Target: Artifact Theft at the {mystery.location.value}")
    print(f"True Culprit: {mystery.culprit.value}")
    print(f"True Method: {mystery.method.value}")
    print("======================================\n")
    
    print("--- SECRET TIMELINE OF EVENTS ---")
    for node in mystery.nodes:
        print(f"Step {node.step_order} [{node.event_type}]: {node.actor} -> {node.action} at {node.location}")
    
    # 3. Map the generated method to our JSON IDs
    method_to_id = {
        "Polyjuice Potion": "pot_polyjuice",
        "Invisibility Cloak": "creature_demiguise", 
        "Mind Control Curse": "spell_imperius",
        "Unauthorized Portkey": "spell_portkey"
    }
    
    # 4. Fetch the hard facts for whichever method was randomly chosen
    entity_id = method_to_id.get(mystery.method.value)
    entity_node = graph.get_entity(entity_id) if entity_id else None
    
    if entity_node:
        properties_dict = entity_node.observable_properties.model_dump(exclude_none=True)
        specific_evidence = ", ".join([f"{k}: {v}" for k, v in properties_dict.items()])
    else:
        specific_evidence = "a strange magical residue"

    print("\n--- GENERATING SAMPLE CLUES FOR THE TEAM ---")
    
    # Create our Banned Words list to prevent explicit spoilers
    banned_terms = [
        mystery.culprit.value, 
        mystery.method.value,
        "Polyjuice", "Portkey", "Imperius", "Invisibility", "Cloak",
        "Professor", "Ministry Official", "Student"
    ]
    
    # Generate Auror Clue (Investigating Motive) - Tier 1 (Vague early game)
    motive_node = next(n for n in mystery.nodes if n.event_type == "MOTIVE_FORMED")
    auror_clue = generate_clue_for_node(
        node=motive_node, 
        player_role="Auror", 
        tier=1, 
        banned_words=banned_terms
    )
    
    # Generate Wand Expert Clue (Investigating Execution) - Tier 2 (Moderate)
    execution_node = next(n for n in mystery.nodes if n.event_type == "EXECUTION")
    wand_clue = generate_clue_for_node(
        node=execution_node, 
        player_role="Wand Expert", 
        tier=2, 
        banned_words=banned_terms
    )
    
    # Generate Potioneer Clue (Investigating Evidence) - Tier 3 (Specific Late Game)
    evidence_node = next(n for n in mystery.nodes if n.event_type == "EVIDENCE_LEFT")
    potioneer_clue = generate_clue_for_node(
        node=evidence_node, 
        player_role="Potioneer",
        specific_evidence=specific_evidence,
        tier=3, 
        banned_words=banned_terms
    )

    print(f"[Tier 1 - Auror]: {auror_clue}")
    print(f"[Tier 2 - Wand Expert]: {wand_clue}")
    print(f"[Tier 3 - Potioneer (w/ Facts)]: {potioneer_clue}")
    print("--------------------------------\n")