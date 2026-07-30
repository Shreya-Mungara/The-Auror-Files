#import pytest
from server.engine.game_manager import game_manager

def test_full_game_lifecycle():
    # 1. Create Game
    session_id = game_manager.create_game()
    session = game_manager.active_games[session_id]
    assert session.status == "LOBBY"
    print(f"✓ Game created with ID: {session_id}")
    print(f"  True Culprit: {session.mystery.culprit.value}")
    print(f"  True Method: {session.mystery.method.value}")

    # 2. Simulate Players Joining (Let's add 3 players)
    players = ["Alice", "Bob", "Charlie"]
    assigned_roles = []
    for p in players:
        role = game_manager.join_game(session_id, p)
        assigned_roles.append((p, role))
        print(f"✓ {p} joined and was assigned role: {role}")

    # 3. Set Ready States
    for p in players:
        game_manager.set_player_ready(session_id, p)
    
    assert game_manager.check_all_ready(session_id) is True
    print("✓ All players ready status confirmed.")

    # 4. Advance to Round 1 (Triggers Dynamic Alibis & Secret Roles)
    status = game_manager.advance_round(session_id)
    assert status == "ROUND_1"
    print(f"✓ Advanced to: {status}")

    # 5. Verify Hidden Roles & Alibis were distributed
    obliviated_count = 0
    traitor_count = 0
    for role, player_obj in session.players.items():
        print(f"  - Player {player_obj.name} ({role}):")
        print(f"    Alibi: {player_obj.alibi[:60]}...")
        if player_obj.is_obliviated:
            obliviated_count += 1
            print(f"    [!] OBLIVIATED CULPRIT")
        if player_obj.is_traitor:
            traitor_count += 1
            print(f"    [!] TRAITOR (Whisper: {player_obj.secret_whisper[:40]}...)")

    assert obliviated_count == 1, "Error: Must have exactly 1 obliviated culprit."
    assert traitor_count == 1, "Error: Must have exactly 1 traitor."
    print("✓ Hidden role distribution verified successfully!")

    # 6. Test Clue History & Advancement
    game_manager.advance_round(session_id) # Move to ROUND_2
    assert session.status == "ROUND_2"
    print(f"✓ Successfully advanced game state to {session.status}")

    print("\n🎉 INTEGRATION TEST PASSED THOROUGHLY!")

if __name__ == "__main__":
    test_full_game_lifecycle()