import os
import logging
from typing import List, Optional
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, HTMLResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from dotenv import load_dotenv

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s"
)
logger = logging.getLogger("research_copilot")

# Load environment variables: first relative to this file, then fallback to root CWD
env_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".env")
load_dotenv(env_path)
load_dotenv()

# Verify GROQ API KEY is present on startup
if not os.getenv("GROQ_API_KEY"):
    logger.warning("GROQ_API_KEY is not set in environment or .env file!")

# Initialize FastAPI
app = FastAPI(
    title="AI Research Copilot API",
    description="Backend API for research paper search, summary, and trend analysis utilizing Phidata Agents and Groq",
    version="1.0.0"
)

# Enable CORS for frontend integration
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"], # In development, allow all origins
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Request schema
class ResearchRequest(BaseModel):
    query: str = Field(..., description="The query to search arXiv research papers for", example="Latest RAG papers")

# Sub-schema for individual paper metadata
class PaperMetadata(BaseModel):
    title: str = Field(..., description="Title of the paper")
    summary: str = Field(..., description="Abstract/Summary of findings")
    authors: List[str] = Field(default=[], description="List of author names")
    published: str = Field(..., description="Date published in YYYY-MM-DD")
    pdf_url: str = Field(..., description="Direct link to PDF download")

# Standardized SaaS Response schema
class ResearchResponse(BaseModel):
    success: bool = Field(..., description="Indicates if the search pipeline completed successfully")
    response: Optional[str] = Field(None, description="The markdown-formatted agent synthesis")
    papers: List[PaperMetadata] = Field(default=[], description="List of structured research paper records retrieved")
    error: Optional[str] = Field(None, description="Error message description if success is False")

@app.get("/")
def read_root():
    # Always serve the frontend index.html at the root URL
    frontend_dir = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "frontend")
    index_path = os.path.join(frontend_dir, "index.html")
    if os.path.exists(index_path):
        return FileResponse(index_path)
    return HTMLResponse("<h1>AI Research Copilot Frontend not found</h1>")

@app.get("/health")
def health_check():
    # Dynamically check key so changes inside .env are read instantly
    active_key = os.getenv("GROQ_API_KEY")
    is_configured = bool(active_key) and active_key.strip() != "" and active_key != "your_groq_api_key_here"
    return {
        "status": "healthy",
        "app": "AI Research Copilot API",
        "version": "1.0.0",
        "groq_api_key_configured": is_configured,
        "model_configured": "llama-3.3-70b-versatile"
    }

@app.post("/research", response_model=ResearchResponse)
async def research_endpoint(request: ResearchRequest):
    """
    Processes a research search query, invokes the Phidata agent with Groq
    to search arXiv, analyze the papers, and return a comprehensive summary response.
    """
    query_str = request.query.strip()
    if not query_str:
        return ResearchResponse(
            success=False,
            response=None,
            papers=[],
            error="Query cannot be empty"
        )
        
    try:
        logger.info(f"Received research query: {query_str}")
        
        # Import get_research_agent and search_arxiv
        from backend.agents.research_agent import get_research_agent
        from backend.tools.arxiv_tool import search_arxiv
        
        # 1. Pre-fetch research papers from arXiv registry
        logger.info(f"Pre-fetching arXiv papers for query: '{query_str}'")
        papers_list = search_arxiv(query_str)
        logger.info(f"Successfully retrieved {len(papers_list)} papers from arXiv.")
        
        # 2. Construct high-fidelity context for the synthesis agent
        if papers_list:
            papers_context = "Below are the highly relevant research papers retrieved from the arXiv registry for this search query:\n\n"
            for idx, paper in enumerate(papers_list, 1):
                papers_context += f"Paper {idx}:\n"
                papers_context += f"- Title: {paper['title']}\n"
                papers_context += f"- Authors: {', '.join(paper['authors'])}\n"
                papers_context += f"- Published Date: {paper['published']}\n"
                papers_context += f"- PDF URL: {paper['pdf_url']}\n"
                papers_context += f"- Summary/Abstract: {paper['summary']}\n\n"
            
            prompt = f"User Search Query: {query_str}\n\n{papers_context}\nPlease review these papers and synthesize your response following your standard instructions."
        else:
            prompt = f"User Search Query: {query_str}\n\nNo papers were found in the arXiv registry for this search query. Please proceed using your internal general knowledge about this topic and inform the user at the top of your response that the live search did not find any matching papers."
            
        # 3. Instantiate the synthesis agent
        agent = get_research_agent()
        
        # 4. Run agent query and collect response
        run_response = agent.run(prompt)
        
        # 5. Extract content from response
        content = ""
        if hasattr(run_response, "content") and run_response.content:
            content = run_response.content
        elif hasattr(run_response, "text") and run_response.text:
            content = run_response.text
        elif isinstance(run_response, str):
            content = run_response
        else:
            content = str(run_response)
            
        logger.info(f"Successfully generated research response. Citations count: {len(papers_list)}")
        
        return ResearchResponse(
            success=True,
            response=content,
            papers=papers_list,
            error=None
        )
        
    except Exception as e:
        logger.error(f"Error executing research agent: {str(e)}", exc_info=True)
        # Capture error and return standard JSON error payload rather than crashing HTTP 500 error!
        return ResearchResponse(
            success=False,
            response=None,
            papers=[],
            error=f"Unable to fetch papers: {str(e)}"
        )

# Mount static files (style.css, app.js) so the browser can load them relative to the root path
frontend_dir = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "frontend")
app.mount("/", StaticFiles(directory=frontend_dir, html=True), name="frontend")

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("backend.main:app", host="127.0.0.1", port=8000, reload=True)
