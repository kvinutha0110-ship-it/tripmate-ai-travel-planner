export const PYTHON_FOLDER_STRUCTURE = `tripmate-ai/
├── app/
│   ├── __init__.py
│   ├── main.py                    # FastAPI app, routes, validation & error handling
│   ├── config.py                  # Loads .env keys safely (pydantic-settings)
│   ├── schemas.py                 # Pydantic models for requests & responses
│   ├── database.py                # PostgreSQL session store (SQLAlchemy + fallback JSON)
│   ├── graph/
│   │   ├── __init__.py
│   │   ├── state.py               # Shared LangGraph TypedDict workflow state
│   │   └── workflow.py            # StateGraph connecting all 7 agent nodes
│   ├── agents/
│   │   ├── __init__.py
│   │   ├── request_agent.py       # Agent 1: Global request extraction & geocoding
│   │   ├── destination_agent.py   # Agent 2: Global attractions & coordinate research
│   │   ├── flight_agent.py        # Agent 3: AviationStack API + ground alternatives
│   │   ├── hotel_agent.py         # Agent 4: Tavily hotel search + budget targeting
│   │   ├── itinerary_agent.py     # Agent 5: Zone-grouped budget-aware itinerary
│   │   ├── budget_agent.py        # Agent 6: Hard-max budget optimizer (7 categories)
│   │   └── final_agent.py         # Agent 7: Budget-validated final synthesis
│   ├── services/
│   │   ├── llm.py                 # Groq LLM initialization via langchain-groq
│   │   ├── geo_client.py          # REST Countries + CountriesNow + Nominatim
│   │   ├── aviationstack.py       # Safe wrapper for AviationStack REST calls
│   │   └── tavily_client.py       # Safe wrapper for Tavily Search API
│   ├── templates/
│   │   └── index.html             # Jinja2 responsive travel dashboard + Leaflet map
│   └── static/
│       ├── style.css
│       └── app.js
├── tests/
│   ├── test_agents.py
│   └── test_api.py
├── Dockerfile
├── docker-compose.yml             # FastAPI + PostgreSQL services
├── requirements.txt
├── .env.example
├── .gitignore
└── README.md`;

export const REQUIREMENTS_TXT = `fastapi==0.115.6
uvicorn[standard]==0.34.0
jinja2==3.1.5
pydantic==2.10.4
pydantic-settings==2.7.0
python-dotenv==1.0.1
httpx==0.28.1
langchain==0.3.14
langchain-core==0.3.29
langchain-groq==0.2.3
langgraph==0.2.64
tavily-python==0.5.0
sqlalchemy==2.0.37
psycopg2-binary==2.9.10
pytest==8.3.4`;

export const ENV_EXAMPLE_PYTHON = `# LLM Provider (Groq)
GROQ_API_KEY=your_groq_api_key_here
GROQ_MODEL=llama-3.3-70b-versatile

# External Travel APIs (leave blank to trigger clearly labelled fallback)
AVIATIONSTACK_API_KEY=your_aviationstack_key_here
TAVILY_API_KEY=your_tavily_api_key_here

# Database (PostgreSQL) — falls back to local SQLite if unset
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/tripmate

# Server
APP_ENV=development
PORT=8000`;

export const LANGGRAPH_WORKFLOW_CODE = `from typing import TypedDict, List, Dict, Any
from langgraph.graph import StateGraph, START, END

from app.agents.request_agent import travel_request_node
from app.agents.destination_agent import destination_research_node
from app.agents.flight_agent import flight_research_node
from app.agents.hotel_agent import hotel_research_node
from app.agents.itinerary_agent import itinerary_planning_node
from app.agents.budget_agent import budget_optimizer_node
from app.agents.final_agent import final_recommendation_node

class TravelState(TypedDict, total=False):
    raw_prompt: str
    form_data: Dict[str, Any]
    parsed_request: Dict[str, Any]
    allocation_targets: Dict[str, float]
    destination_research: Dict[str, Any]
    flights: Dict[str, Any]
    hotels: Dict[str, Any]
    itinerary: Dict[str, Any]
    budget: Dict[str, Any]
    final_plan: Dict[str, Any]
    errors: List[str]

def build_workflow():
    graph = StateGraph(TravelState)

    graph.add_node("request_agent", travel_request_node)
    graph.add_node("destination_agent", destination_research_node)
    graph.add_node("flight_agent", flight_research_node)
    graph.add_node("hotel_agent", hotel_research_node)
    graph.add_node("itinerary_agent", itinerary_planning_node)
    graph.add_node("budget_agent", budget_optimizer_node)
    graph.add_node("final_agent", final_recommendation_node)

    # Pre-budget allocation -> parallel global research -> itinerary -> hard-cap optimizer -> synthesis
    graph.add_edge(START, "request_agent")
    graph.add_edge("request_agent", "destination_agent")
    graph.add_edge("request_agent", "flight_agent")
    graph.add_edge("request_agent", "hotel_agent")
    graph.add_edge("destination_agent", "itinerary_agent")
    graph.add_edge("hotel_agent", "itinerary_agent")
    graph.add_edge("flight_agent", "budget_agent")
    graph.add_edge("itinerary_agent", "budget_agent")
    graph.add_edge("budget_agent", "final_agent")
    graph.add_edge("final_agent", END)

    return graph.compile()`;

export const FASTAPI_MAIN_CODE = `from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import HTMLResponse
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from app.schemas import TravelPlanRequest
from app.graph.workflow import build_workflow

app = FastAPI(title="TripMate AI", version="1.0.0")
app.mount("/static", StaticFiles(directory="app/static"), name="static")
templates = Jinja2Templates(directory="app/templates")

workflow = build_workflow()

@app.get("/", response_class=HTMLResponse)
async def home(request: Request):
    return templates.TemplateResponse("index.html", {"request": request})

@app.post("/api/plan")
async def generate_plan(payload: TravelPlanRequest):
    try:
        initial_state = {
            "raw_prompt": payload.prompt,
            "form_data": payload.model_dump(),
            "errors": [],
        }
        result = await workflow.ainvoke(initial_state)
        return result["final_plan"]
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Workflow failed: {exc}")`;

export interface DayPlanPhase {
  day: string;
  title: string;
  goal: string;
  tasks: Array<{ owner: string; task: string; deliverable: string }>;
  commands: string[];
}

export const FOUR_DAY_PLAN: DayPlanPhase[] = [
  {
    day: 'Day 1',
    title: 'Setup, Architecture & Groq Hello World',
    goal: 'Create a shared folder structure, install Python packages, protect API keys in .env, and confirm one Groq LLM call works.',
    tasks: [
      { owner: 'Member 1 (Lead)', task: 'Initialize Git repo, virtual environment, requirements.txt, and .gitignore', deliverable: 'Working repo with venv' },
      { owner: 'Member 2 (AI)', task: 'Create Groq account, configure .env, and test langchain-groq connection', deliverable: 'services/llm.py' },
      { owner: 'Member 3 (Backend)', task: 'Build FastAPI skeleton with /health and /api/plan stub routes', deliverable: 'app/main.py' },
      { owner: 'Member 4 (Frontend)', task: 'Draft Jinja2 input form layout and responsive CSS grid', deliverable: 'templates/index.html' },
      { owner: 'Member 5 (QA / Docs)', task: 'Write .env.example, README setup steps, and architecture diagram', deliverable: 'README.md + diagram' },
    ],
    commands: [
      'mkdir tripmate-ai && cd tripmate-ai',
      'python -m venv .venv && source .venv/bin/activate',
      'pip install -r requirements.txt',
      'uvicorn app.main:app --reload --port 8000',
    ],
  },
  {
    day: 'Day 2',
    title: 'Six Specialized Agents & LangGraph',
    goal: 'Implement each agent as a simple Python function accepting and updating the shared TravelState dictionary.',
    tasks: [
      { owner: 'Member 1 (Lead)', task: 'Define TravelState schema and connect nodes in StateGraph', deliverable: 'graph/workflow.py' },
      { owner: 'Member 2 (AI)', task: 'Write Travel Request Agent & Final Recommendation Agent prompts', deliverable: 'request_agent.py, final_agent.py' },
      { owner: 'Member 3 (APIs)', task: 'Build AviationStack wrapper with clear fallback status labeling', deliverable: 'flight_agent.py' },
      { owner: 'Member 4 (Search)', task: 'Build Tavily search wrapper returning real hotel links', deliverable: 'hotel_agent.py' },
      { owner: 'Member 5 (Logic)', task: 'Write Itinerary Agent & deterministic Python math for Budget Agent', deliverable: 'itinerary_agent.py, budget_agent.py' },
    ],
    commands: [
      'python -c "from app.graph.workflow import build_workflow; print(build_workflow())"',
      'pytest tests/test_agents.py -v',
    ],
  },
  {
    day: 'Day 3',
    title: 'Full-Stack Integration & PostgreSQL',
    goal: 'Wire the HTML/JS form to FastAPI, render every section of the results dashboard, and store trip sessions in PostgreSQL.',
    tasks: [
      { owner: 'Member 1 (Lead)', task: 'Connect FastAPI POST /api/plan to compiled LangGraph workflow', deliverable: 'End-to-end JSON API' },
      { owner: 'Member 2 (DB)', task: 'Create PostgreSQL TripSession table with SQLAlchemy + JSON fallback', deliverable: 'app/database.py' },
      { owner: 'Member 3 (Frontend)', task: 'Render flight, hotel, itinerary, attraction, and budget views', deliverable: 'static/app.js' },
      { owner: 'Member 4 (UX)', task: 'Add loading indicator, empty state, and clear live vs fallback labels', deliverable: 'Polished Jinja2 UI' },
      { owner: 'Member 5 (Docker)', task: 'Write Dockerfile and docker-compose.yml for FastAPI + Postgres', deliverable: 'docker-compose.yml' },
    ],
    commands: [
      'docker compose up --build',
      'curl -X POST http://localhost:8000/api/plan -H "Content-Type: application/json" -d \'{"prompt":"5-day family trip to Goa from Hyderabad under ₹30,000"}\'',
    ],
  },
  {
    day: 'Day 4',
    title: 'Testing, Documentation & Presentation',
    goal: 'Verify all 6 test scenarios, fix edge cases (missing API keys, tight budgets), finalize report, and rehearse the live demo.',
    tasks: [
      { owner: 'Member 1 (Lead)', task: 'Run full end-to-end test suite across 3 different cities & budgets', deliverable: 'Test results log' },
      { owner: 'Member 2 (AI)', task: 'Verify itinerary length strictly matches requested days', deliverable: 'Verified prompts' },
      { owner: 'Member 3 (Safety)', task: 'Confirm .env is ignored by Git and keys never appear in JS', deliverable: 'Security check pass' },
      { owner: 'Member 4 (Docs)', task: 'Assemble final project report and demo screenshots', deliverable: 'Project Report PDF' },
      { owner: 'Member 5 (Demo)', task: 'Build 10-slide presentation covering problem, agents, demo & future scope', deliverable: 'Presentation deck' },
    ],
    commands: [
      'pytest -v',
      'git status  # verify .env is NOT staged',
    ],
  },
];

export const TEST_CASES = [
  {
    id: 'TC-01',
    scenario: 'Hyderabad → Goa Family Trip (Prompt Example)',
    input: '5-day family trip to Goa from Hyderabad with a budget of ₹30,000',
    checks: 'Extracts HYD/GOI, 5 days, ₹30,000 budget; flags flights vs budget realism; generates 5 exact itinerary days.',
  },
  {
    id: 'TC-02',
    scenario: 'Missing Optional API Keys',
    input: 'AVIATIONSTACK_API_KEY and TAVILY_API_KEY unset in .env',
    checks: 'App stays online without crashing and labels flight/hotel cards as estimated fallback rather than live data.',
  },
  {
    id: 'TC-03',
    scenario: 'Short Weekend City Break',
    input: '2-day solo food and heritage trip to Jaipur from Delhi under ₹12,000',
    checks: 'Generates exactly 2 itinerary days, prioritizes local dining & heritage sites, computes total deterministically.',
  },
  {
    id: 'TC-04',
    scenario: 'Invalid / Empty Form Submission',
    input: 'Blank prompt and empty destination',
    checks: 'Returns clean HTTP 400 validation message before invoking any LLM or external API.',
  },
  {
    id: 'TC-05',
    scenario: 'International Trip Budget Scaling',
    input: '4-day couple trip to Bali from Mumbai, $1,500 USD',
    checks: 'Detects USD currency symbol, calculates per-person and total expenses accurately with 8% contingency.',
  },
];
