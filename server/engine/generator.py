import os
from dotenv import load_dotenv
from groq import Groq
from server.models.schemas import MysteryEventNode

# Load the API key from the .env file
load_dotenv()

# Initialize the Groq client
client = Groq(api_key=os.environ.get("GROQ_API_KEY"))

# Mapping roles to their specialized expert categories
ROLE_TO_CATEGORY_MAP = {
    "Potioneer": ["potion"],
    "Wand Expert": ["spell"],
    "Magizoologist": ["creature"],
    # Aurors handle a wide variety of tactical categories (artifacts, locations, plants, items)
    "Auror": ["artifact", "location", "plant", "ingredient"]
}

def generate_clue_for_node(node, player_role, specific_evidence=None, tier=1, banned_words=None):
    if banned_words is None:
        banned_words = []

    # 1. Define how each role views a crime scene
    ROLE_GUIDES = {
        "Auror": "Focus on criminal psychology, signs of struggle, dark magic traces, and hidden motives. Sound like a gritty, observant detective.",
        "Wand Expert": "Focus on magical resonance, spell damage, residual enchantments, and the mechanics of magic. Sound like a technical forensic analyst.",
        "Potioneer": "Focus on chemical reactions, unusual stains, lingering smells, and physical residues. Sound like a meticulous chemist.",
        "Magizoologist": "Focus on animal tracks, displaced flora, ecological disturbances, shedding, or reactions of nearby wildlife. Sound like a wildlife tracker."
    }
    role_lens = ROLE_GUIDES.get(player_role, "Focus on general magical anomalies.")

    # 2. Define the Clue Tiers (Specificity)
    TIER_GUIDES = {
        1: "TIER 1 (VAGUE): Focus entirely on atmosphere, distant echoes, and vague impressions. Do not describe the exact action. Leave it highly mysterious.",
        2: "TIER 2 (MODERATE): Focus on distinct physical or magical traces. Describe the evidence clearly, but let the player deduce what it means.",
        3: "TIER 3 (SPECIFIC): Be highly analytical. Describe the exact mechanics of what happened, making the method or motive obvious without naming it directly."
    }
    tier_instructions = TIER_GUIDES.get(tier, TIER_GUIDES[1])
    
    # Format the banned words for the prompt
    banned_str = ", ".join(banned_words) if banned_words else "None"

    system_prompt = (
        "You are a narrative designer for a magical deduction game. "
        f"Write a clue specifically from the perspective of a {player_role}.\n"
        f"YOUR LENS: {role_lens}\n"
        f"SPECIFICITY LEVEL: {tier_instructions}\n\n"
        "IMPORTANT RULES:\n"
        f"1. BANNED WORDS: You must NEVER output these exact words or phrases: [{banned_str}].\n"
        "2. DO NOT invent physical evidence. If specific evidence is not provided, describe only the atmosphere.\n"
        "3. PROSE RULE: Do not start your clue with 'A faint...' or 'In the...'. Vary your sentence structure. Be direct and analytical.\n"
        "4. Keep it to 1-2 sentences.\n"
        "5. Output ONLY the clue text. No quotation marks."
    )
    
    user_prompt = (
        f"Event details:\n"
        f"- Action: {node.action}\n"
        f"- Location: {node.location}\n"
    )

    if specific_evidence:
        user_prompt += f"- Required Evidence to describe: {specific_evidence}\n"
        
    user_prompt += "\nGenerate the clue:"
    
    response = client.chat.completions.create(
        messages=[
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt}
        ],
        model="llama-3.1-8b-instant",
        temperature=0.7,
    )
    
    return response.choices[0].message.content.strip()

def generate_dynamic_alibis(mystery, roles: list[str]) -> dict[str, str]:
    """Uses LLaMA 3.1 via Groq to generate unique, subtle alibis for each role."""
    
    true_culprit = mystery.culprit.value
    true_method = mystery.method.value
    true_location = mystery.location.value
    
    system_prompt = (
        "You are a narrative designer for a magical deduction game. "
        "You are writing psychological background alibis for players in a social deduction mystery."
    )
    
    user_prompt = f"""
    Case Context:
    - True Culprit: {true_culprit}
    - Method Used: {true_method}
    - Crime Location: {true_location}
    
    Roles to generate alibis for: {', '.join(roles)}
    
    Instructions:
    1. For every role EXCEPT the true culprit, write a completely mundane, innocent everyday activity or school chore (1-2 sentences) that happens to subtly brush against ordinary objects or locations.
    2. For the role that matches the true culprit ({true_culprit}), write an alibi that sounds completely ordinary to them, but subtly embeds a tiny, subconscious trace matching the method '{true_method}' or location '{true_location}'. They should be totally unaware they did it.
    
    Return the response strictly as a JSON dictionary mapping each role name to its alibi string. Do not include markdown code blocks or extra text, just raw JSON.
    """
    
    try:
        response = client.chat.completions.create(
            model="llama-3.1-8b-instant",
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt}
            ],
            response_format={"type": "json_object"}
        )
        import json
        return json.loads(response.choices[0].message.content)
    except Exception as e:
        return {role: "You spent a quiet evening working in your quarters." for role in roles}

def get_entity_intel_for_player(graph, entity_id: str, player_role: str) -> dict:
    """
    Retrieves an entity and returns the public regular facts, 
    plus injects the secret 'expert' handbook data if the player's role matches.
    """
    entity = graph.get_entity(entity_id)
    if not entity:
        return {"error": "Entity not found in Knowledge Graph."}
    
    # Handle dictionary or object conversion safely depending on how your loader saves it
    entity_data = entity.dict() if hasattr(entity, 'dict') else entity
    
    category = entity_data.get("category", "").lower()
    allowed_categories = ROLE_TO_CATEGORY_MAP.get(player_role, [])
    
    # Base public response available to everyone
    response_payload = {
        "id": entity_data.get("id"),
        "name": entity_data.get("name"),
        "category": category,
        "identification": entity_data.get("identification", {}),
        "regular": entity_data.get("regular", {})
    }
    
    # Check if the player's role matches this entity's category permissions
    if category in allowed_categories:
        # Inject confidential expert handbook data for their specific role!
        response_payload["expert_handbook"] = entity_data.get("expert", {})
        response_payload["engine_metadata"] = entity_data.get("engine", {})
        response_payload["clearance_level"] = "EXPERT_UNLOCKED"
    else:
        response_payload["clearance_level"] = "PUBLIC_ONLY"
        
    return response_payload

if __name__ == "__main__":
    from server.engine.data_loader import KnowledgeGraph
    
    # 1. Load our strict facts
    graph = KnowledgeGraph()
    graph.initialize_graph()
    
    # 2. Get the specific observable properties for Polyjuice
    polyjuice = graph.get_entity("pot_polyjuice")
    polyjuice_smell = polyjuice.observable_properties.smell
    
    # 3. Create a test node
    test_node = MysteryEventNode(
        step_order=5,
        event_type="EVIDENCE_LEFT",
        actor="Corrupt Ministry Official",
        action="Fled the scene after their Polyjuice Potion wore off",
        location="Headmaster's Office",
        derived_clues=[]
    )
    
    # 4. Generate with injected context
    print("\n--- GENERATING GROUNDED CLUE ---")
    clue = generate_clue_for_node(
        node=test_node, 
        player_role="Potioneer", 
        specific_evidence=f"The area smells like: {polyjuice_smell}"
    )
    print(clue)
    print("--------------------------------\n")