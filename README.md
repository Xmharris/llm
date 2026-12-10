# Lexicon Atlas — Semantic Word Search & Knowledge Graph Studio

**Lexicon Atlas** is an advanced, production-grade LLM-powered semantic word search studio with visual cluster mapping, interactive knowledge graphs, dynamic category filtering, cluster focus isolation, and 2D concept vector arithmetic ("Word Math").

---

## Key Architecture & Features

### 1. High-Performance Semantic Cartography & 360° Exploration
- **Real Gemini Embeddings (`gemini-embedding-2`)**: Projects high-dimensional semantic spaces into 2D cluster coordinates using centered Power-Iteration PCA.
- **Dynamic Vocabulary Scaling**: Supports exploring from 10 to 1,000 concept nodes per search query with streaming NDJSON progress.
- **360° Orbital Pan & Zoom**: Fluid spring physics camera supporting unrestricted 360° panning, scroll zoom, double-click focus, and minimap navigation.
- **Overall Scale Slider**: Instantly increase or decrease overall spatial separation and node size spread.

### 2. Interactive Cluster Mapping & Knowledge Graphs
- **Convex Hull Territories**: Organic boundaries representing semantic category domains with dual-theme styling (Cobalt, Emerald, Amber, Rose, Violet, Teal, Coral, Indigo).
- **Clickable Cluster Nodes**: Every single concept word on the canvas is fully selectable, bringing up detailed definitions, part-of-speech tags, and direct neighbor inspection.
- **Live Concept Expansion**: Expand 8 closely related child concepts on demand around any node in the graph.
- **Knowledge Graph Bridges**: Discover cross-cluster semantic bridges computed via cosine similarity of real embeddings.

### 3. Dynamic Filtering & Cluster Focus Mode
- **Category Checkbox Sidebar**: Toggle specific semantic color categories on and off with bulk `All`, `None`, and `Invert` controls.
- **Cluster Focus Mode**: Isolate one or multiple selected clusters with smooth opacity, scale, and camera framing transitions (supporting both **Full Isolate** and **Ghost Context** views).
- **Relevance Threshold Filter**: Dynamically slide the minimum relevance filter (0% to 85%) to isolate core foundational concepts.

### 4. Vector Word Math Studio
- **Vector Arithmetic**: Evaluate conceptual equations such as `King − Man + Woman` or `Paris − France + Japan` using real embedding vector arithmetic and Gemini candidate discovery.
- **Trajectory Visualizer**: Explore steps, cumulative sums, resultant vector reticles, and cosine-similarity ranked result candidates.

---

## Technology Stack
- **Frontend**: React 19, TypeScript, Tailwind CSS v4, HTML5 Canvas (HiDPI 60fps), Motion.
- **Backend**: Node.js, Express, `@google/genai` SDK (`gemini-4-hydrogen`, `gemini-embedding-2`).
