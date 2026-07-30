import json
import os
from typing import Dict, Any

class KnowledgeGraph:
    def __init__(self):
        # A dictionary to hold all loaded entities by their unique ID
        self.nodes: Dict[str, Any] = {}

    def load_json_file(self, filepath: str, entity_class=None):
        """Loads a JSON file and parses it, mapping alternate keys dynamically."""
        if not os.path.exists(filepath):
            print(f"Warning: Data file {filepath} not found.")
            return

        with open(filepath, 'r', encoding='utf-8') as file:
            data = json.load(file)
            # Support both single object or list of objects in json files
            items = data if isinstance(data, list) else [data]
            for item in items:
                try:
                    if "type" in item and "category" not in item:
                        item["category"] = item["type"].capitalize()
                    
                    entity_id = item.get("id")
                    if entity_id:
                        # Store raw dictionary or parsed model
                        self.nodes[entity_id] = item
                except Exception as e:
                    print(f"Error loading entity {item.get('id', 'Unknown')}: {e}")

    def initialize_graph(self, data_directory: str = None):
        """Loads all JSON files into memory with smart path resolution."""
        print("Initializing Wizarding Knowledge Graph...")
        
        # Determine correct path automatically if not explicitly given
        possible_paths = [
            data_directory,
            "server/data",
            "data",
            "../server/data",
            "../../data"
        ]
        
        target_dir = "data"
        for path in possible_paths:
            if path and os.path.exists(path) and os.path.isdir(path):
                # Verify at least one data file exists here
                if os.path.exists(os.path.join(path, "spells.json")) or os.path.exists(os.path.join(path, "entities.json")):
                    target_dir = path
                    break

        print(f"Loading data from directory: {target_dir}")
        
        self.load_json_file(os.path.join(target_dir, "potions.json"))
        self.load_json_file(os.path.join(target_dir, "creatures.json"))
        self.load_json_file(os.path.join(target_dir, "spells.json"))
        self.load_json_file(os.path.join(target_dir, "entities.json"))
        
        print(f"Successfully loaded {len(self.nodes)} entities into memory.")

    def get_entity(self, entity_id: str) -> dict:
        """Retrieves an entity dictionary by its ID, returning None if not found."""
        return self.nodes.get(entity_id)

if __name__ == "__main__":
    import random
    
    graph = KnowledgeGraph()
    base_dir = "data" if os.path.exists("data") else "../../data"
    
    graph.initialize_graph(data_directory=base_dir)
    
    if graph.nodes:
        random_id = random.choice(list(graph.nodes.keys()))
        test_entity = graph.get_entity(random_id)
        
        print("\n--- RANDOM NODE VERIFICATION PASS ---")
        print(f"ID: {test_entity.get('id')}")
        print(f"Name: {test_entity.get('name')}")
        print(f"Category: {test_entity.get('category')}")
        print(f"Regular Overview: {test_entity.get('regular', {}).get('overview')}")
        print("-------------------------------------\n")
    else:
        print("\nFailed to load any entities. Check your JSON files and paths.\n")