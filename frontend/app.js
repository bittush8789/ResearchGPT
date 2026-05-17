/**
 * ResearchGPT - Client Application Controller
 * High-fidelity chat engine with persistent local storage, citation trackers,
 * thinking sequence simulators, and markdown integrations.
 */

const API_URL = 'http://127.0.0.1:8000';

// Global Application State
let conversations = [];
let activeConversationId = null;

// DOM Selectors
const sidebar = document.getElementById('sidebar');
const btnSidebarToggle = document.getElementById('btnSidebarToggle');
const btnSidebarClose = document.getElementById('btnSidebarClose');
const btnNewChat = document.getElementById('btnNewChat');
const recentSearchesList = document.getElementById('recentSearchesList');
const apiStatus = document.getElementById('apiStatus');
const chatViewport = document.getElementById('chatViewport');
const welcomePane = document.getElementById('welcomePane');
const chatFeedPane = document.getElementById('chatFeedPane');
const chatBubblesContainer = document.getElementById('chatBubblesContainer');
const searchForm = document.getElementById('searchForm');
const searchInput = document.getElementById('searchInput');

// Initialize Application
document.addEventListener('DOMContentLoaded', () => {
    // 1. Initialize Vector Icons
    lucide.createIcons();

    // 2. Perform Backend Health Check
    checkBackendHealth();
    setInterval(checkBackendHealth, 15000); // Poll health every 15s

    // 3. Load Saved Conversations from Local Storage
    loadConversations();

    // 4. Setup Global Event Listeners
    setupEventListeners();
});

// Setup Event Handlers
function setupEventListeners() {
    // Sidebar Mobile Toggles
    if (btnSidebarToggle) {
        btnSidebarToggle.addEventListener('click', () => {
            sidebar.classList.add('active');
        });
    }

    if (btnSidebarClose) {
        btnSidebarClose.addEventListener('click', () => {
            sidebar.classList.remove('active');
        });
    }

    // New Chat Button Click
    if (btnNewChat) {
        btnNewChat.addEventListener('click', () => {
            resetToWelcomeScreen();
            if (window.innerWidth <= 900) {
                sidebar.classList.remove('active');
            }
        });
    }

    // Search Query Submission
    if (searchForm) {
        searchForm.addEventListener('submit', (e) => {
            e.preventDefault();
            const query = searchInput.value.trim();
            if (query) {
                submitQuery(query);
            }
        });
    }

    // Handle Enter key for search input
    if (searchInput) {
        searchInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                searchForm.dispatchEvent(new Event('submit'));
            }
        });
    }
}

// Check Backend Server Health
async function checkBackendHealth() {
    try {
        const response = await fetch(`${API_URL}/health`);
        if (response.ok) {
            const data = await response.json();
            apiStatus.classList.remove('disconnected');
            apiStatus.classList.add('connected');
            apiStatus.querySelector('.status-text').textContent = 'Backend Online';
            
            // Dynamically update model in sidebar footer if online
            if (data.model_configured) {
                const footerModel = document.querySelector('.model-name');
                if (footerModel) {
                    footerModel.textContent = data.model_configured;
                }
            }
        } else {
            setBackendOffline();
        }
    } catch (error) {
        console.warn('Backend connection health check failed:', error);
        setBackendOffline();
    }
}

function setBackendOffline() {
    apiStatus.classList.remove('connected');
    apiStatus.classList.add('disconnected');
    apiStatus.querySelector('.status-text').textContent = 'Backend Offline';
}

// Reset UI state to Landing/Welcome view
function resetToWelcomeScreen() {
    activeConversationId = null;
    welcomePane.classList.remove('hidden');
    chatFeedPane.classList.add('hidden');
    chatBubblesContainer.innerHTML = '';
    searchInput.value = '';
    
    // Clear active states in sidebar list
    document.querySelectorAll('.nav-link-item').forEach(el => el.classList.remove('active'));
}

// Populate search input from prompt suggestions
window.setQuery = function(text) {
    if (searchInput) {
        searchInput.value = text;
        searchInput.focus();
        // Auto-submit when clicking suggested cards
        submitQuery(text);
    }
};

// Local Storage Manager: Load Conversations
function loadConversations() {
    const saved = localStorage.getItem('researchgpt_chats');
    if (saved) {
        try {
            conversations = JSON.parse(saved);
        } catch (e) {
            console.error('Failed to parse conversations storage', e);
            conversations = [];
        }
    }
    renderSidebarHistory();
}

// Local Storage Manager: Save Conversations
function saveConversations() {
    localStorage.setItem('researchgpt_chats', JSON.stringify(conversations));
}

// Populate Sidebar "Recent Searches" history list
function renderSidebarHistory() {
    if (!recentSearchesList) return;
    
    if (conversations.length === 0) {
        recentSearchesList.innerHTML = '<div class="empty-state-text">No recent searches</div>';
        return;
    }

    recentSearchesList.innerHTML = '';
    conversations.forEach(conv => {
        const item = document.createElement('a');
        item.href = '#';
        item.className = `nav-link-item ${conv.id === activeConversationId ? 'active' : ''}`;
        item.innerHTML = `
            <i data-lucide="message-square" style="width:14px;height:14px;flex-shrink:0;"></i>
            <span class="link-label" style="flex:1;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(conv.title)}</span>
            <i data-lucide="trash-2" class="delete-chat-icon" style="width:12px;height:12px;opacity:0;transition:opacity 0.2s;" title="Delete Chat"></i>
        `;
        
        // Load selected conversation
        item.addEventListener('click', (e) => {
            if (e.target.closest('.delete-chat-icon')) {
                e.stopPropagation();
                e.preventDefault();
                deleteConversation(conv.id);
                return;
            }
            e.preventDefault();
            loadConversation(conv.id);
            if (window.innerWidth <= 900) {
                sidebar.classList.remove('active');
            }
        });

        // Toggle trash icon visibility on hover
        item.addEventListener('mouseenter', () => {
            const icon = item.querySelector('.delete-chat-icon');
            if (icon) icon.style.opacity = '0.6';
        });
        item.addEventListener('mouseleave', () => {
            const icon = item.querySelector('.delete-chat-icon');
            if (icon) icon.style.opacity = '0';
        });

        recentSearchesList.appendChild(item);
    });
    
    lucide.createIcons();
}

// Load a specific historical conversation session
function loadConversation(convId) {
    const conv = conversations.find(c => c.id === convId);
    if (!conv) return;

    activeConversationId = convId;
    welcomePane.classList.add('hidden');
    chatFeedPane.classList.remove('hidden');
    
    // Highlight sidebar active item
    renderSidebarHistory();
    
    // Render bubbles
    renderConversationBubbles(conv);
}

// Delete a conversation session
function deleteConversation(convId) {
    conversations = conversations.filter(c => c.id !== convId);
    saveConversations();
    
    if (activeConversationId === convId) {
        resetToWelcomeScreen();
    } else {
        renderSidebarHistory();
    }
}

// Render message bubbles in chat list container
function renderConversationBubbles(conv) {
    chatBubblesContainer.innerHTML = '';
    
    conv.messages.forEach((msg, idx) => {
        const row = document.createElement('div');
        row.className = `message-row ${msg.sender}`;
        
        const avatar = document.createElement('div');
        avatar.className = 'message-avatar';
        avatar.innerHTML = msg.sender === 'user' ? '<i data-lucide="user"></i>' : '<i data-lucide="bot"></i>';
        
        const bubbleWrapper = document.createElement('div');
        bubbleWrapper.className = 'message-bubble-wrapper';
        
        const bubble = document.createElement('div');
        bubble.className = 'message-bubble markdown-body';
        
        if (msg.sender === 'user') {
            bubble.textContent = msg.text;
        } else {
            // Check if this was a failing request card
            if (msg.success === false) {
                bubble.classList.add('error-bubble-container');
                bubble.innerHTML = `
                    <div class="error-card">
                        <div class="error-card-header">
                            <i data-lucide="alert-triangle"></i>
                            <span>Unable to fetch research papers right now</span>
                        </div>
                        <div class="error-card-body">
                            The research assistant encountered a service interruption. Please click below to try again in a few seconds.
                        </div>
                        <button class="btn-error-retry" id="btnRetry_${idx}">
                            <i data-lucide="rotate-ccw" style="width:13px;height:13px;flex-shrink:0;"></i>
                            <span>Retry Search</span>
                        </button>
                    </div>
                `;
                
                // Add event listener to retry button
                setTimeout(() => {
                    const btnRetry = document.getElementById(`btnRetry_${idx}`);
                    if (btnRetry) {
                        btnRetry.addEventListener('click', () => {
                            // Find the last user query
                            let lastUserQuery = "";
                            for (let i = idx - 1; i >= 0; i--) {
                                if (conv.messages[i].sender === 'user') {
                                    lastUserQuery = conv.messages[i].text;
                                    break;
                                }
                            }
                            if (lastUserQuery) {
                                // Remove this error message from history to keep it clean
                                conv.messages.splice(idx, 1);
                                saveConversations();
                                submitQuery(lastUserQuery, true);
                            }
                        });
                    }
                }, 50);
            } else {
                bubble.innerHTML = marked.parse(msg.text);
                
                // Render citations from structured array if present, else fallback to regex
                const papers = msg.papers || [];
                if (papers.length > 0) {
                    const citBox = document.createElement('div');
                    citBox.className = 'citations-box';
                    citBox.innerHTML = `
                        <div class="citations-title"><i data-lucide="book-marked"></i> Source Publications</div>
                        <div class="citations-list"></div>
                    `;
                    const list = citBox.querySelector('.citations-list');
                    papers.forEach(paper => {
                        const card = document.createElement('div');
                        card.className = 'citation-card';
                        
                        // Extract year from published date
                        const year = paper.published ? paper.published.split('-')[0] : 'N/A';
                        const authorsStr = Array.isArray(paper.authors) ? paper.authors.join(', ') : (paper.authors || 'Unknown');
                        
                        card.innerHTML = `
                            <div class="citation-card-title" title="${escapeHtml(paper.title)}">${escapeHtml(paper.title)}</div>
                            <div class="citation-card-authors" title="${escapeHtml(authorsStr)}">${escapeHtml(authorsStr)}</div>
                            <div class="citation-card-meta">
                                <span>arXiv • ${year}</span>
                                <a href="${paper.pdf_url}" target="_blank" class="btn-citation-pdf">
                                    <i data-lucide="file-text" style="width:11px;height:11px;"></i>
                                    <span>Open PDF</span>
                                </a>
                            </div>
                        `;
                        list.appendChild(card);
                    });
                    bubble.appendChild(citBox);
                } else {
                    // Fallback to old regex format for older saved conversations
                    const citations = extractCitations(msg.text);
                    if (citations.length > 0) {
                        const citBox = document.createElement('div');
                        citBox.className = 'citations-box';
                        citBox.innerHTML = `
                            <div class="citations-title"><i data-lucide="book-marked"></i> Citations & Sources</div>
                            <div class="citations-list"></div>
                        `;
                        const list = citBox.querySelector('.citations-list');
                        citations.forEach(cit => {
                            const chip = document.createElement('a');
                            chip.href = cit.url;
                            chip.target = '_blank';
                            chip.className = 'citation-chip';
                            chip.innerHTML = `
                                <span>${escapeHtml(cit.label)}</span>
                                <i data-lucide="external-link"></i>
                            `;
                            list.appendChild(chip);
                        });
                        bubble.appendChild(citBox);
                    }
                }
            }
        }
        
        bubbleWrapper.appendChild(bubble);
        
        // Add action toolbar at bottom of assistant bubbles
        if (msg.sender === 'assistant' && msg.success !== false) {
            const actions = document.createElement('div');
            actions.className = 'bubble-actions';
            
            // Copy Markdown Button
            const btnCopy = document.createElement('button');
            btnCopy.className = 'btn-bubble-action';
            btnCopy.innerHTML = '<i data-lucide="clipboard"></i><span>Copy</span>';
            btnCopy.addEventListener('click', () => {
                navigator.clipboard.writeText(msg.text).then(() => {
                    btnCopy.className = 'btn-bubble-action copied';
                    btnCopy.innerHTML = '<i data-lucide="check"></i><span>Copied!</span>';
                    setTimeout(() => {
                        btnCopy.className = 'btn-bubble-action';
                        btnCopy.innerHTML = '<i data-lucide="clipboard"></i><span>Copy</span>';
                        lucide.createIcons();
                    }, 2000);
                });
            });
            
            // Regenerate Button
            const btnRegen = document.createElement('button');
            btnRegen.className = 'btn-bubble-action';
            btnRegen.innerHTML = '<i data-lucide="rotate-ccw"></i><span>Regenerate</span>';
            btnRegen.addEventListener('click', () => {
                // Find last user message query leading to this
                let userQuery = '';
                for (let i = idx - 1; i >= 0; i--) {
                    if (conv.messages[i].sender === 'user') {
                        userQuery = conv.messages[i].text;
                        break;
                    }
                }
                if (userQuery) {
                    submitQuery(userQuery, true); // force re-evaluation
                }
            });
            
            actions.appendChild(btnCopy);
            actions.appendChild(btnRegen);
            bubbleWrapper.appendChild(actions);
        }
        
        row.appendChild(avatar);
        row.appendChild(bubbleWrapper);
        chatBubblesContainer.appendChild(row);
    });
    
    // Refresh Icons inside newly injected bubbles
    lucide.createIcons();
    scrollToBottom();
}

// Submit a search query to the FastAPI Phidata research endpoint
let isSearching = false; // Prevent duplicate API triggers

async function submitQuery(queryText, isRegen = false) {
    if (!queryText || !queryText.trim()) return;
    if (isSearching) {
        console.info("Search currently in progress. Ignoring duplicate trigger.");
        return;
    }

    isSearching = true;

    // Toggle viewport visibility immediately
    welcomePane.classList.add('hidden');
    chatFeedPane.classList.remove('hidden');
    
    // Clear prompt inputs
    searchInput.value = '';

    // 1. Manage Conversation Session Context
    let currentConv = conversations.find(c => c.id === activeConversationId);
    
    if (!currentConv || (isRegen === false && activeConversationId === null)) {
        const newId = Date.now().toString();
        currentConv = {
            id: newId,
            title: queryText.length > 32 ? queryText.substring(0, 32) + '...' : queryText,
            messages: []
        };
        conversations.unshift(currentConv);
        activeConversationId = newId;
        saveConversations();
        renderSidebarHistory();
    }

    // Append User message (if not doing regeneration of active bubble)
    if (!isRegen) {
        currentConv.messages.push({ sender: 'user', text: queryText });
        saveConversations();
        renderConversationBubbles(currentConv);
    }

    // 2. Append Dynamic "Thinking" Agent Step Bubble to chat container
    const thinkingRow = document.createElement('div');
    thinkingRow.className = 'message-row assistant';
    thinkingRow.id = 'thinkingBubble';
    thinkingRow.innerHTML = `
        <div class="message-avatar"><i data-lucide="bot"></i></div>
        <div class="message-bubble-wrapper">
            <div class="message-bubble">
                <div class="thinking-card">
                    <div class="thinking-header">
                        <div class="pulse-spinner"><div class="pulse-circle"></div></div>
                        <span class="thinking-title" id="thinkingTitle">Initiating Research Agent...</span>
                    </div>
                    <div style="font-size:0.8rem;color:var(--text-secondary);line-height:1.4;" id="thinkingDesc">
                        Connecting to Groq Llama 3.3 Versatile and preparing academic search vectors.
                    </div>
                </div>
            </div>
        </div>
    `;
    chatBubblesContainer.appendChild(thinkingRow);
    lucide.createIcons();
    scrollToBottom();

    // Start multi-step loading tracker text updates
    let stepCount = 0;
    const thinkingTitles = [
        "Invoking arXiv Public Feed API...",
        "Evaluating Metadata & Target Registries...",
        "Compiling Innovations & Synthesizing Report..."
    ];
    const thinkingDescs = [
        "Scanning over 2.4 million scholarly publications for optimal document matching.",
        "Parsing abstract parameters, author links, publication years, and downloadable PDFs.",
        "Generating executive summaries, innovation summaries, beginner explanations, and trend logs."
    ];
    
    const stepInterval = setInterval(() => {
        if (stepCount < thinkingTitles.length) {
            const titleEl = document.getElementById('thinkingTitle');
            const descEl = document.getElementById('thinkingDesc');
            if (titleEl && descEl) {
                titleEl.textContent = thinkingTitles[stepCount];
                descEl.textContent = thinkingDescs[stepCount];
            }
            stepCount++;
        }
    }, 2500);

    // 3. Dispatch Server REST call
    try {
        const response = await fetch(`${API_URL}/research`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ query: queryText })
        });

        clearInterval(stepInterval);
        
        // Remove thinking bubble
        const thinkingEl = document.getElementById('thinkingBubble');
        if (thinkingEl) thinkingEl.remove();

        if (response.ok) {
            const data = await response.json();
            
            if (data.success) {
                // Append assistant response to memory with papers list
                currentConv.messages.push({ 
                    sender: 'assistant', 
                    text: data.response,
                    success: true,
                    papers: data.papers || []
                });
            } else {
                appendErrorBubble(currentConv, data.error || 'The research assistant failed to retrieve papers.');
            }
            saveConversations();
            renderConversationBubbles(currentConv);
        } else {
            const errText = await response.text().catch(() => 'Unknown HTTP error.');
            appendErrorBubble(currentConv, `Server returned HTTP ${response.status}: ${errText}`);
        }

    } catch (err) {
        clearInterval(stepInterval);
        const thinkingEl = document.getElementById('thinkingBubble');
        if (thinkingEl) thinkingEl.remove();
        
        appendErrorBubble(currentConv, `Network connection failed. Make sure the FastAPI server is running locally on port 8000. Error details: ${err.message}`);
    } finally {
        isSearching = false; // Reset lock
    }
}

// Append a beautiful error card bubble in case of failures
function appendErrorBubble(conv, errorMessage) {
    conv.messages.push({ 
        sender: 'assistant', 
        text: 'Unable to fetch research papers right now. Please try again in a few seconds.', 
        success: false, 
        error: errorMessage 
    });
    saveConversations();
    renderConversationBubbles(conv);
}

// Citations Regex Parser helper: scans text for markdown links to pdfs or abstracts
function extractCitations(text) {
    const citations = [];
    const seenUrls = new Set();
    
    // Matches patterns like [Title](http://arxiv.org/abs/...) or [PDF](http://arxiv.org/pdf/...)
    const regex = /\[([^\]]+)\]\((https?:\/\/(?:export\.)?arxiv\.org\/(?:abs|pdf)\/([^\)]+))\)/gi;
    let match;
    
    while ((match = regex.exec(text)) !== null) {
        const label = match[1].trim();
        const url = match[2];
        const paperId = match[3].replace(/\.pdf$/i, ''); // clean PDF extension
        
        if (!seenUrls.has(url)) {
            seenUrls.add(url);
            
            // Format nice label
            let niceLabel = `arXiv Paper: ${paperId}`;
            if (label.toLowerCase() === 'pdf') {
                niceLabel = `Direct Download (PDF): ${paperId}`;
            } else if (label.toLowerCase() === 'abstract' || label.toLowerCase() === 'paper') {
                niceLabel = `ArXiv Abstract: ${paperId}`;
            } else if (label.length > 6 && label.length < 35) {
                niceLabel = `${label} (${paperId})`;
            }
            
            citations.push({
                label: niceLabel,
                url: url
            });
        }
    }
    
    return citations;
}

// Smooth scroll to bottom of chat feed
function scrollToBottom() {
    chatViewport.scrollTop = chatViewport.scrollHeight;
}

// HTML Escaper utility
function escapeHtml(str) {
    if (!str) return '';
    return str.replace(/&/g, '&amp;')
              .replace(/</g, '&lt;')
              .replace(/>/g, '&gt;')
              .replace(/"/g, '&quot;')
              .replace(/'/g, '&#039;');
}

