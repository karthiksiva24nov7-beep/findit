# FindIt AI — Campus Lost & Found Intelligent Agent

A beginner-friendly, **100% offline** (zero external AI APIs, zero CDN assets) **Fundamentals of AI** college project built with **HTML, CSS, Vanilla JavaScript, Node.js, Express, MongoDB (Mongoose), bcrypt, and MongoDB-backed session authentication**.

Every AI technique lives in its own plain-JavaScript file inside `/ai` with simple English comments so you can read and explain every single line during your viva.

> **Synthetic Data Notice:** The 24 sample items created by `npm run seed`, the 4 demo student accounts, and the Naive Bayes training (`28` examples) and held-out test (`20` examples) sets inside `ai/syntheticData.js` are clearly labeled **SYNTHETIC** (created solely for academic demonstration, not real campus records).

---

## Table of Contents
1. [Exact Setup Steps (Fresh Install)](#1-exact-setup-steps-fresh-install)
2. [Architecture Diagram](#2-architecture-diagram)
3. [Module I–IX Mapping Table](#3-module-iix-mapping-table)
4. [Separate Login Portals & Role Protection](#4-separate-login-portals--role-protection)
5. [Seed Data & Demo Accounts](#5-seed-data--demo-accounts)
6. [Test Cases (Including Invalid Input)](#6-test-cases-including-invalid-input)
7. [Known Limitations](#7-known-limitations)
8. [Acknowledgements (Libraries, Tools & AI Assistance)](#8-acknowledgements-libraries-tools--ai-assistance)
9. [5-Minute Live Demo Script](#9-5-minute-live-demo-script)
10. [Viva Questions & Answers](#10-viva-questions--answers)

---

## 1. Exact Setup Steps (Fresh Install)

### Prerequisites
- **Node.js 18+** and **npm** (`node -v`, `npm -v`)
- **MongoDB** — either a free [MongoDB Atlas](https://www.mongodb.com/cloud/atlas) cluster **or** local MongoDB Community Server

### Step-by-Step Installation
```bash
# 1. Install all dependencies
npm install

# 2. Copy environment template to backend/.env
cp backend/.env.example backend/.env
# (Windows PowerShell: Copy-Item backend\.env.example backend\.env)

# 3. Generate a strong random SESSION_SECRET
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Edit `backend/.env` and set real values:
```env
PORT=5000
NODE_ENV=development
MONGODB_URI=mongodb+srv://<user>:<pass>@<cluster>.mongodb.net/findit-ai
SESSION_SECRET=<paste_generated_secret_here>

# Demo admin created ONLY by `npm run seed` (never public registration)
ADMIN_NAME=FindIt Administrator
ADMIN_USERNAME=admin
ADMIN_EMAIL=admin@campus.edu
ADMIN_PASSWORD=<strong_password_min_8_chars>

# Password for synthetic demo student accounts
SEED_USER_PASSWORD=Student@1234
FRONTEND_ORIGIN=http://localhost:5000
```

```bash
# 4. Seed demo admin (from .env), 4 synthetic students, 24 synthetic items,
#    initial Naive Bayes counts, and compute initial AI matches
npm run seed

# 5. Run the automated test suite (runs against mongodb-memory-server)
npm test

# 6. Start the server
npm run dev
```

Open in your browser:
- Landing Page: **http://localhost:5000/**
- Student Login: **http://localhost:5000/login**
- Student Registration: **http://localhost:5000/register**
- Admin Login: **http://localhost:5000/admin/login**
- Knowledge Base & UCS/A* Visualizer: **http://localhost:5000/kb**

> Note: Express refuses to start if `MONGODB_URI` or `SESSION_SECRET` is missing or if MongoDB is unreachable.

---

## 2. Architecture Diagram

```mermaid
flowchart TD
    subgraph UI["Frontend (100% Offline, No CDN)"]
      L["/login (Student Login)"]
      AL["/admin/login (Admin Login)"]
      SD["/dashboard (Student Portal)"]
      AD["/admin (Admin Panel)"]
      KB["/kb (Knowledge Base & UCS/A* Map)"]
    end

    subgraph BE["Express Server (backend/)"]
      SESS["express-session + connect-mongo\nRole Guards + CSRF + Validation"]
      API["REST API (/api/auth, /api/items,\n/api/users, /api/agent, /api/admin)"]
      MS["matchingService.js & modelService.js"]
    end

    subgraph AI["Plain-JS AI Engine (/ai)"]
      A1["agent.js (PEAS & Ethics)"]
      A2["knowledgeBase.js (Frames, Synonyms, Hierarchy)"]
      A3["campusGraph.js + ucs.js + astar.js"]
      A4["forwardChaining.js (IF-THEN Rules)"]
      A5["naiveBayes.js + syntheticData.js"]
      A6["csp.js (Backtracking Assignment)"]
      A7["planner.js (STRIPS State-Space Plan)"]
      ME["matchEngine.js ('Why This Match?')"]
    end

    DB[("MongoDB\nusers, lostitems, founditems,\nmatches, claims, notifications,\nmodelstates, sessions, activities")]

    L --> SESS
    AL --> SESS
    SD --> SESS
    AD --> SESS
    KB --> API
    SESS --> API
    API --> MS
    MS --> ME
    ME --> A1 & A2 & A3 & A4 & A5 & A6 & A7
    API --> DB
    MS --> DB
```

---

## 3. Module I–IX Mapping Table

| AI Requirement / Module | Technique | File(s) | Visible in UI |
| :--- | :--- | :--- | :--- |
| **Module I** — Intelligent Agent | PEAS (Goal, Environment, Inputs, Actions, Outputs, Performance Measures) + Ethics (Privacy, False Claims, Bias) | `ai/agent.js` | `/kb` → PEAS & Ethics section; Landing page |
| **Module II** — Uninformed Search | Uniform Cost Search (UCS) on weighted campus graph to Collection Desk | `ai/campusGraph.js`, `ai/ucs.js` | `/kb` interactive SVG route map; "Why This Match?" modal |
| **Module II** — Informed Search | A* Search with admissible Euclidean heuristic + nodes-expanded comparison vs UCS | `ai/campusGraph.js`, `ai/astar.js` | `/kb` interactive map & comparison cards; "Why This Match?" modal |
| **Module III** — CSP | Constraint Satisfaction Problem with Backtracking & branch-and-bound pruning (All-Different, max total score) | `ai/csp.js` | `/admin` → CSP Assignment tab |
| **Module III** — Logical Reasoning | Forward Chaining IF-THEN rule engine (`R1–R23`) with pass-by-pass trace | `ai/forwardChaining.js` | "Why This Match?" modal; `/kb` rules table |
| **Module IV** — Knowledge Representation | Item frames (slots & defaults), colour synonyms, Campus → Zone → Building hierarchy | `ai/knowledgeBase.js` | `/kb` frames, synonyms, hierarchy cards |
| **Module V** — Planning | State-space planning (`report → match → verify → notify → handover`) with preconditions & effects | `ai/planner.js` | "Why This Match?" 5-step timeline; handover gate check |
| **Module VI** — Uncertainty | Naive Bayes match probability with Laplace smoothing & safe missing-field skipping | `ai/naiveBayes.js`, `ai/syntheticData.js` | "Why This Match?" probability & skipped-field notice |
| **Module VII** — Learning | Online count updates from Admin Confirm/Reject decisions persisted in MongoDB; before/after test-set accuracy | `ai/naiveBayes.js`, `backend/services/modelService.js`, `backend/models/ModelState.js` | `/admin` → Overview & Naive Bayes Learning tab |
| **Module VIII** — Privacy & Security | `privateDetail` hidden from other students, bcrypt hashing, MongoDB session login, CSRF, server role guards | `backend/middleware/authMiddleware.js`, `backend/controllers/itemController.js`, `backend/controllers/agentController.js` | Separate `/login` & `/admin/login`; hidden proof check in Verify Claims |
| **Module IX** — Integration & Explainability | Combined matcher, "Why This Match?" panel, claims, notifications, handover | `ai/matchEngine.js`, `backend/services/matchingService.js`, `frontend/js/api.js` | Student `/dashboard` & Admin `/admin` |

---

## 4. Separate Login Portals & Role Protection
- **`/login`** — Student Login (links to `/register` and `/admin/login`). Admin accounts are rejected here (`403`) and directed to `/admin/login`.
- **`/admin/login`** — Admin Login (links back to `/login`). No public registration exists for admins; students are rejected here (`403`).
- **Server-side HTML Guards**: Direct browser requests to `/dashboard` without a student session redirect (`302`) to `/login`. Direct requests to `/admin` without an admin session redirect (`302`) to `/admin/login` (or `/dashboard` if signed in as a student).
- **Session Store**: `express-session` with `connect-mongo` persists sessions in MongoDB using an `HttpOnly`, `SameSite=Lax` cookie (`findit.sid`). Double-submit CSRF tokens protect every state-changing request.

---

## 5. Seed Data & Demo Accounts
All seeded accounts and items are **SYNTHETIC** (clearly flagged with `isSynthetic: true` and `(Synthetic)` labels):

| Role | Username | Email | Password |
| :--- | :--- | :--- | :--- |
| Admin | *(from `ADMIN_USERNAME`)* | *(from `ADMIN_EMAIL`)* | *(from `ADMIN_PASSWORD` in `.env`)* |
| Student | `aarav` | `aarav@campus.edu` | `Student@1234` *(or `SEED_USER_PASSWORD`)* |
| Student | `priya` | `priya@campus.edu` | `Student@1234` |
| Student | `rohan` | `rohan@campus.edu` | `Student@1234` |
| Student | `meera` | `meera@campus.edu` | `Student@1234` |

`npm run seed` adds **24 synthetic items** (12 lost + 12 found), including:
- Synonym pairs (*Black Wallet ↔ Leather Billfold*, *Blue Water Bottle ↔ Water Flask*, *Wireless Earbuds ↔ AirPods*, *Laptop Charger ↔ Power Adapter*).
- Two similar black wallets found in different buildings to showcase **CSP All-Different assignment**.
- One *Denim Jacket* with a **blank colour** to demonstrate **Naive Bayes missing-field handling**.
- Hidden `privateDetail` strings on every item for claim verification testing.

---

## 6. Test Cases (Including Invalid Input)

Run all automated tests with:
```bash
npm test
```

| Suite | Test Case | Expected Result |
| :--- | :--- | :--- |
| `aiModules.test.js` | PEAS & ethics completeness | Covers goal, inputs, actions, outputs, measures, privacy, false claims, bias |
| `aiModules.test.js` | Knowledge Base frames, synonyms, hierarchy | `Charcoal → black`, `Reading Room ↔ Central Library → same_building`, `"" → missing` |
| `aiModules.test.js` | Campus heuristic admissibility | Every edge satisfies `cost >= euclidean` and `|h(u)-h(v)| <= cost` |
| `aiModules.test.js` | UCS vs A* optimality & node expansion | Same optimal cost; `A*.nodesExpanded <= UCS.nodesExpanded`; invalid node returns `found: false` |
| `aiModules.test.js` | CSP backtracking beats greedy | Picks `(L1→F2: 85, L2→F1: 89) = 174` over greedy `90`; zero duplicate found items |
| `aiModules.test.js` | Forward Chaining multi-pass trace | Fires base rules on Pass 1, chained `R19` on Pass 2; flags conflicts on mismatch |
| `aiModules.test.js` | Naive Bayes missing fields + online learning | Skips missing fields without `NaN`; admin feedback shifts probability & evaluates held-out 20-item test set |
| `aiModules.test.js` | State-Space Planner preconditions | Generates `report → match → verify → notify → handover` from empty state |
| `auth.test.js` | Unauthenticated `/dashboard` & `/admin` | Server redirects `302` to `/login` / `/admin/login` |
| `auth.test.js` | Public registration role escalation attempt | Forces `role: 'user'`, hashes password with bcrypt, sets `HttpOnly` session cookie |
| `auth.test.js` | Invalid/duplicate registration input | Duplicate returns `409`; weak password returns `400` |
| `auth.test.js` | Cross-portal login & CSRF check | Student rejected from `/admin/login` (`403`); Admin rejected from `/login` (`403`); mutation without CSRF rejected (`403`) |
| `items.test.js` | Invalid item input (future date, fake category, bad ID) | All rejected cleanly with `400` |
| `items.test.js` | Spoofed non-image upload | Rejected by magic-byte signature validation (`400`) |
| `items.test.js` | Cross-student ownership check | Student B gets `403` trying to view/edit/delete Student A's report |
| `agent.test.js` | Invalid graph node `/api/agent/route?from=FAKE_NODE` | Rejected with `400` |
| `agent.test.js` | `privateDetail` secrecy check | Owner sees own `privateDetail`; other student sees `undefined`; admin sees both |
| `agent.test.js` | Early handover before confirmation | Rejected (`400`) by planner precondition check |
| `agent.test.js` | Full Lost → Match → Claim → Confirm → NB Update → Handover | Updates `adminUpdates` count, evaluates 20-item synthetic test set, sends 4+ real notifications |

---

## 7. Known Limitations
1. **Synthetic Data**: Seed items and Naive Bayes training/test sets are synthetic for college project evaluation; accuracy numbers reflect synthetic patterns, not real-world campus precision.
2. **Single-Campus Graph**: Campus coordinates and walking distances in `ai/campusGraph.js` represent a simplified 11-node campus map.
3. **Rule-Based Matching (No Vision/LLM)**: Uploaded photos are securely stored for human inspection; no image-recognition or neural network matching is performed (keeping the project 100% free and offline).
4. **Local Development Cookies**: Cookies omit the `Secure` flag in `development` for `http://localhost:5000`; set `NODE_ENV=production` behind HTTPS for real deployment.
5. **Legacy Files**: An earlier version of `backend/services/ai-agent/` and `backend/utils/createAdmin.js` remains untouched in the repo (unused by the new `/ai` engine) because destructive deletions are only performed upon explicit request.

---

## 8. Acknowledgements (Libraries, Tools & AI Assistance)
- **Runtime & Backend**: Node.js, Express (`express`, `express-session`, `connect-mongo`, `cookie-parser`, `cors`, `helmet`, `express-rate-limit`, `express-validator`, `dotenv`, `multer`)
- **Database**: MongoDB & Mongoose ODM
- **Security**: `bcrypt` password hashing
- **Testing**: Jest, Supertest, `mongodb-memory-server`
- **Frontend**: Vanilla HTML5, CSS3, ES6 JavaScript, inline SVG (zero external CDN frameworks or fonts)
- **AI Assistance**: An AI coding assistant (Antigravity / Gemini) was used to help scaffold code, write unit/integration tests, and draft documentation. Every algorithm in `/ai` is plain JavaScript written to be read, modified, and explained directly.

---

## 9. 5-Minute Live Demo Script
1. **0:00–0:45 — Knowledge Base & Search (`/kb`)**: Open `/kb`, show the PEAS & Ethics cards, colour synonyms, item frames, and run **Main Gate → Collection Desk** to show UCS and A* finding the exact same optimal cost while A* expands fewer nodes.
2. **0:45–1:45 — Student Report (`/login` → `/dashboard`)**: Log in as `aarav` / `Student@1234`. Submit a lost item with a **private identifying detail** (e.g., `"Card ending 4821"`). Show `My Reports` where only Aarav sees his private detail.
3. **1:45–2:30 — "Why This Match?" & Claim**: Open **Suggested Matches**, show Priya's `privateDetail` is **hidden**, click **Why This Match?** to inspect fired IF-THEN rules, Naive Bayes probability, UCS vs A* route, and the 5-step planner. Click **Claim This Item** and enter proof.
4. **2:30–4:00 — Admin Verification, Learning & CSP (`/admin/login` → `/admin`)**: Log in via `/admin/login`. Check **Verify Claims** (admin sees student proof vs both `privateDetail` fields side-by-side) and click **Approve**. Go to **Matches & Handover** and click **Confirm (Train NB +)** — point out the toast showing Naive Bayes test-set accuracy before → after! Open **Naive Bayes Learning** and **CSP Assignment** to show the backtracking solver ensuring no found item is assigned twice.
5. **4:00–5:00 — Handover & Notification**: Return to **Matches & Handover**, click **Record Handover**. Re-open **Why This Match?** to show all 5 planner steps completed. Briefly log back into `aarav` → **Notifications** to confirm the real handover alert arrived.

---

## 10. Viva Questions & Answers

1. **Q: Why is FindIt AI called a "goal-based, learning, knowledge-based agent"?**
   *A:* It has a clear goal (safe, accurate reunions), uses stored knowledge (frames, synonyms, location hierarchy, IF-THEN rules), acts rationally across sequential steps, and learns by updating Naive Bayes counts whenever an admin confirms or rejects a match.

2. **Q: What makes the heuristic in A* Search "admissible"?**
   *A:* A heuristic `h(n)` is admissible if it **never overestimates** the true shortest cost from node `n` to the goal. In `ai/campusGraph.js`, every walking edge weight is greater than or equal to the straight-line Euclidean distance between its endpoints, so `h(n)` (straight-line distance) is guaranteed admissible — meaning A* always finds the exact same cheapest route as UCS.

3. **Q: Why use CSP Backtracking instead of just picking the highest score greedily?**
   *A:* Greedy matching can assign a single found item to the first lost report and leave another report with no valid option, lowering total match quality. CSP with backtracking checks the **All-Different** constraint across all variables and picks the global assignment with the **highest total score** (as proven in `aiModules.test.js`, scoring `174` vs greedy `90`).

4. **Q: How does Forward Chaining work in `ai/forwardChaining.js`?**
   *A:* It starts with initial facts extracted from the item pair (e.g., `name_synonym`, `colour_synonym`, `location_same_building`), loops over rules `R1–R23`, fires rules whose IF conditions are met, adds THEN facts to working memory, and repeats until no new facts are added (fixpoint). Chained rules like `R19` fire on a second pass using facts deduced in the first pass.

5. **Q: How does Naive Bayes handle missing fields and unseen values?**
   *A:* For **unseen values**, it uses **Laplace (add-1) smoothing** so probabilities never collapse to `0`. For **missing fields** (like a blank colour), it mathematically skips that feature during the log-probability sum instead of crashing or penalizing the item.

6. **Q: How does the agent learn from admin decisions without retraining a neural network?**
   *A:* Whenever an admin clicks **Confirm** or **Reject** on a match, `updateFromDecision()` increments the stored Naive Bayes `classCounts` and `featureCounts` inside MongoDB (`ModelState`), then re-evaluates accuracy on the **separate 20-item held-out synthetic test set** so we see honest before-and-after metrics.

7. **Q: What is the difference between `preconditions` and `effects` in `ai/planner.js`?**
   *A:* Preconditions must already be true before an action can run (for example, `handover` requires both `ownership_verified` and `parties_notified`). Effects become true after the action runs. Even the backend API enforces this — trying to record handover before confirming a match returns HTTP `400`.

8. **Q: How do you protect student privacy and prevent false claims?**
   *A:* Every item has a `privateDetail` field marked `select: false` in Mongoose. Our server strips `privateDetail` whenever returning a match to a student who doesn't own that report. Only the report owner and authenticated admins (via server-verified sessions) can view it, and the agent never hands over an item automatically.

9. **Q: Why can't a student open `/admin` by typing the URL directly?**
   *A:* In `backend/app.js`, the `/admin` HTML route is wrapped in `requirePageAuth('admin')`, which reads the user's MongoDB-backed session and checks `user.role === 'admin'` on the **server** before sending any HTML. Every `/api/admin/*` route also checks `protect` + `requireAdmin`.

10. **Q: Why did you label your seed items and training/test datasets as synthetic?**
    *A:* For academic honesty and transparency. Hand-crafted data helps demonstrate all AI techniques deterministically, while clearly distinguishing demonstration accuracy from real-world campus performance.
