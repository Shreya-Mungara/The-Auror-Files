# The Auror Files: A Magical Deduction & Mystery Game

**The Auror Files** is a real-time, multiplayer deduction and social-inference game set in a wizarding universe. Players take on specific Ministry roles, navigate historical chambers, unearth AI-generated clues through a RAG-powered knowledge graph, debate alibis, and participate in a council tribunal to root out the hidden culprit and their traitorous accomplice before time runs out.

---

## Tech Stack

* **Frontend:** Next.js (App Router), React, Tailwind CSS, Framer Motion, Lucide Icons
* **Backend:** Python, FastAPI, Uvicorn
* **AI & Engine:** Groq API (LLaMA), Retrieval-Augmented Generation (RAG) Knowledge Graph, Custom Room/Role Event Engine

---

## Key Features

* **Multi-Role Assignment:** Play as one of 8 distinct roles (Auror, Potioneer, Wand Expert, Magizoologist, etc.), each equipped with secret expert handbooks and private alibis.
* **Knowledge Graph & RAG Clue Generation:** Investigate rooms across multiple tiers (`ROUND_1` to `ROUND_3`) to uncover dynamic, context-aware clues powered by LLaMA.
* **Marauder's Map & Room Navigation:** Move between chambers (Ministry Atrium, Potions Dungeon, Restricted Library, Forbidden Forest), track live peer footsteps, and pass Security Ward trivia challenges to unlock clues.
* **Secret Alibis & Traitor Directives:** Keep your alibi hidden during Round 1, then broadcast it to the team archives from Round 2 onward to catch inconsistencies.
* **Council Voting Tribunal:** A pure voting-driven end game where living investigators cast ballots (with ghosts dynamically filtered out). Eliminating the true culprit wins the game for the Aurors.
* **Cinematic End-Game Debriefing:** Features an immersive full-screen verdict overlay displaying official case file reveals (True Culprit, Traitor, Method, Location, and Crime Summary).

---

## Getting Started Locally

### Prerequisites
* Node.js (v18+)
* Python (v3.10+)

### 1. Run the Backend Server
```bash
# Navigate to your backend/server directory
cd server

# Install Python dependencies
pip install -r requirements.txt

# Start the FastAPI server
uvicorn server.main:app --reload --port 8000

### 2. Run the Frontend Development Server

```bash
# Open a new terminal window in your root project folder
npm install

# Run the Next.js development server
npm run dev

### Open http://localhost:3000 in your browser to enter the Ministry lobby.