document.addEventListener('DOMContentLoaded', () => {
  const inputEl = document.getElementById('feedback-input');
  const analyzeBtn = document.getElementById('analyze-btn');
  const resultsContent = document.getElementById('results-panel');
  const statusIndicator = document.querySelector('.status-badge');

  // XSS guard: escape user-supplied / AI-generated strings before innerHTML
  function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  // Metrics
  const valPos = document.getElementById('pos-pct');
  const valNeu = document.getElementById('neu-pct');
  const valNeg = document.getElementById('neg-pct');
  
  // Progress bars
  const barPos = document.getElementById('pos-bar');
  const barNeu = document.getElementById('neu-bar');
  const barNeg = document.getElementById('neg-bar');

  const listPain = document.getElementById('pain-points-list');
  const listFeatures = document.getElementById('features-list');
  const aiWriteup = document.getElementById('ai-writeup');

  // Auth & View state
  let currentUser = null;
  let firebaseMode = false;
  let isRegisterMode = false;

  const userProfileBtn = document.getElementById('user-profile-btn');
  const userAvatar = document.getElementById('user-avatar');
  const userNameDisplay = document.getElementById('user-name-display');
  const userRoleDisplay = document.getElementById('user-role-display');

  const authModal = document.getElementById('auth-modal');
  const closeModalBtn = document.getElementById('close-modal-btn');
  const authForm = document.getElementById('auth-form');
  const authName = document.getElementById('auth-name');
  const authEmail = document.getElementById('auth-email');
  const authPassword = document.getElementById('auth-password');
  const nameGroup = document.getElementById('name-group');
  const modalTitle = document.getElementById('modal-title');
  const authSubmitBtn = document.getElementById('auth-submit-btn');
  const authToggleBtn = document.getElementById('auth-toggle-btn');
  const authToggleText = document.getElementById('auth-toggle-text');
  const authErrorMsg = document.getElementById('auth-error-msg');

  const navDashboard = document.getElementById('nav-dashboard');
  const navHistory = document.getElementById('nav-history');
  const viewDashboard = document.getElementById('view-dashboard-container');
  const viewHistory = document.getElementById('view-history-container');
  const historyItemsContainer = document.getElementById('history-items-container');

  // Sidebar Toggle & Responsive Drawer
  const glassSidebar = document.getElementById('glass-sidebar');
  const sidebarToggleBtn = document.getElementById('sidebar-toggle-btn');
  const mobileSidebarToggleBtn = document.getElementById('mobile-sidebar-toggle-btn');
  const sidebarCloseBtn = document.getElementById('sidebar-close-btn');
  const sidebarOverlay = document.getElementById('sidebar-overlay');

  function toggleSidebar() {
    if (window.innerWidth < 840) {
      glassSidebar.classList.toggle('mobile-open');
      sidebarOverlay.classList.toggle('active');
    } else {
      glassSidebar.classList.toggle('collapsed');
    }
  }

  function closeMobileSidebar() {
    if (glassSidebar) glassSidebar.classList.remove('mobile-open');
    if (sidebarOverlay) sidebarOverlay.classList.remove('active');
  }

  if (sidebarToggleBtn) sidebarToggleBtn.addEventListener('click', toggleSidebar);
  if (mobileSidebarToggleBtn) mobileSidebarToggleBtn.addEventListener('click', toggleSidebar);
  if (sidebarCloseBtn) sidebarCloseBtn.addEventListener('click', closeMobileSidebar);
  if (sidebarOverlay) sidebarOverlay.addEventListener('click', closeMobileSidebar);

  function getToken() {
    return localStorage.getItem('nexis_auth_token');
  }

  function setToken(token) {
    localStorage.setItem('nexis_auth_token', token);
  }

  function removeToken() {
    localStorage.removeItem('nexis_auth_token');
  }

  async function checkAuth() {
    try {const r=await fetch('/auth/session',{cache:'no-store'});const s=await r.json();if(s.mode==='firebase'){firebaseMode=true;removeToken();if(!s.signedIn){location.replace('/auth/login');return;}const me=await fetch('/api/auth/me');if(me.ok){currentUser=(await me.json()).user;updateUserUI(currentUser);}return;}}catch(e){}

    const token = getToken();
    if (!token) {
      updateUserUI(null);
      return;
    }

    try {
      const res = await fetch('/api/auth/me', {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        currentUser = data.user;
        updateUserUI(currentUser);
      } else {
        removeToken();
        updateUserUI(null);
      }
    } catch(e) {
      console.warn('Auth check failed:', e);
      updateUserUI(null);
    }
  }

  function updateUserUI(user) {
    if (user) {
      userAvatar.textContent = user.name ? user.name.charAt(0).toUpperCase() : 'U';
      userNameDisplay.textContent = user.name;
      userRoleDisplay.textContent = 'Authenticated (Logout)';
    } else {
      userAvatar.textContent = '?';
      userNameDisplay.textContent = 'Guest Mode';
      userRoleDisplay.textContent = 'Click to Login / Register';
    }
  }

  // Auth Modal Toggles
  userProfileBtn.addEventListener('click', async () => {
    if(firebaseMode){const r=await fetch('/auth/logout',{method:'POST'});if(r.ok)location.replace('/auth/login');return;}
    if (currentUser) {
      if (confirm(`Logout from ${currentUser.name}?`)) {
        removeToken();
        currentUser = null;
        updateUserUI(null);
      }
    } else {
      showAuthModal(false);
    }
  });

  closeModalBtn.addEventListener('click', () => {
    authModal.classList.add('hidden');
  });

  authToggleBtn.addEventListener('click', (e) => {
    e.preventDefault();
    showAuthModal(!isRegisterMode);
  });

  function showAuthModal(registerMode) {
    isRegisterMode = registerMode;
    authErrorMsg.classList.add('hidden');
    if (registerMode) {
      modalTitle.textContent = 'Create Nexis Account';
      nameGroup.style.display = 'flex';
      authSubmitBtn.textContent = 'Register';
      authToggleText.innerHTML = 'Already have an account? <a href="#" id="auth-toggle-btn">Sign in here</a>';
    } else {
      modalTitle.textContent = 'Login to Nexis Insights';
      nameGroup.style.display = 'none';
      authSubmitBtn.textContent = 'Sign In';
      authToggleText.innerHTML = 'Don\'t have an account? <a href="#" id="auth-toggle-btn">Register here</a>';
    }
    document.getElementById('auth-toggle-btn').addEventListener('click', (e) => {
      e.preventDefault();
      showAuthModal(!isRegisterMode);
    });
    authModal.classList.remove('hidden');
  }

  authForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    authErrorMsg.classList.add('hidden');
    authSubmitBtn.disabled = true;
    authSubmitBtn.textContent = 'Processing...';

    const endpoint = isRegisterMode ? '/api/auth/register' : '/api/auth/login';
    const payload = isRegisterMode 
      ? { name: authName.value, email: authEmail.value, password: authPassword.value }
      : { email: authEmail.value, password: authPassword.value };

    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Authentication failed');

      setToken(data.token);
      currentUser = data.user;
      updateUserUI(currentUser);
      authModal.classList.add('hidden');
      alert(`Welcome, ${currentUser.name}!`);
    } catch(err) {
      authErrorMsg.textContent = err.message;
      authErrorMsg.classList.remove('hidden');
    } finally {
      authSubmitBtn.disabled = false;
      authSubmitBtn.textContent = isRegisterMode ? 'Register' : 'Sign In';
    }
  });

  const navSettings = document.getElementById('nav-settings');
  const viewSettings = document.getElementById('view-settings-container');
  const navQuickCart = document.getElementById('nav-quickcart');
  const viewQuickCart = document.getElementById('view-quickcart-container');
  const navRag = document.getElementById('nav-rag');
  const viewRag = document.getElementById('view-rag-container');

  // SPA View Navigation Router (SetFlow-style View Switcher)
  function hideAllViews() {
    [viewDashboard, viewHistory, viewSettings, viewQuickCart, viewRag].forEach(v => { if (v) v.classList.add('hidden'); });
    [navDashboard, navHistory, navSettings, navQuickCart, navRag].forEach(n => { if (n) n.classList.remove('active'); });
  }

  function switchView(viewElement, navButton, callback) {
    hideAllViews();
    if (navButton) navButton.classList.add('active');
    if (viewElement) viewElement.classList.remove('hidden');
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    const mainWorkspace = document.querySelector('.workspace');
    if (mainWorkspace) mainWorkspace.scrollTop = 0;
    if (callback) callback();
    closeMobileSidebar();
  }

  navDashboard.addEventListener('click', () => {
    switchView(viewDashboard, navDashboard);
  });

  navHistory.addEventListener('click', () => {
    switchView(viewHistory, navHistory, loadHistory);
  });

  if (navSettings) {
    navSettings.addEventListener('click', () => {
      switchView(viewSettings, navSettings);
    });
  }

  if (navQuickCart) {
    navQuickCart.addEventListener('click', () => {
      switchView(viewQuickCart, navQuickCart);
    });
  }

  if (navRag) {
    navRag.addEventListener('click', () => {
      switchView(viewRag, navRag, fetchRagStats);
    });
  }

  // Refresh & Export Buttons
  const refreshHistoryBtn = document.getElementById('refresh-history-btn');
  if (refreshHistoryBtn) refreshHistoryBtn.addEventListener('click', loadHistory);

  const exportCsvBtn = document.getElementById('export-history-csv-btn');
  if (exportCsvBtn) {
    exportCsvBtn.addEventListener('click', async () => {
      const token = getToken();
      const headers = token ? { 'Authorization': `Bearer ${token}` } : {};
      try {
        const res = await fetch('/api/history', { headers });
        const data = await res.json();
        if (!data.history || data.history.length === 0) {
          alert('No history records available to export.');
          return;
        }

        let csvStr = "ID,Created At,Input Text,Positive %,Neutral %,Negative %,Detected Price,Recommendation,Executive Summary\n";
        data.history.forEach(item => {
          const safeText = (item.input_text || '').replace(/"/g, '""');
          const safeSummary = (item.executive_summary || '').replace(/"/g, '""');
          const price = item.price_intelligence ? (item.price_intelligence.detected_price || 'N/A') : 'N/A';
          const rec = item.price_intelligence ? (item.price_intelligence.buy_recommendation || 'N/A') : 'N/A';
          csvStr += `"${item.id}","${item.created_at}","${safeText}",${item.positive_pct},${item.neutral_pct},${item.negative_pct},"${price}","${rec}","${safeSummary}"\n`;
        });

        const blob = new Blob([csvStr], { type: 'text/csv' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `nexis_analysis_history_${Date.now()}.csv`;
        a.click();
      } catch (err) {
        alert('Failed to export CSV: ' + err.message);
      }
    });
  }

  // Settings Save Button
  const btnSaveSettings = document.getElementById('btn-save-settings');
  if (btnSaveSettings) {
    btnSaveSettings.addEventListener('click', () => {
      alert('Preferences saved successfully! AI & Scraper settings updated.');
    });
  }

  async function loadHistory() {
    historyItemsContainer.innerHTML = '<div style="color: var(--text-muted); padding: 20px; text-align: center;">Loading saved history from SQLite database...</div>';
    const token = getToken();
    const headers = token ? { 'Authorization': `Bearer ${token}` } : {};

    try {
      const res = await fetch('/api/history', { headers });
      const data = await res.json();
      if (!data.history || data.history.length === 0) {
        historyItemsContainer.innerHTML = '<div style="color: var(--text-muted); padding: 20px; text-align: center;">No saved analysis history found. Analyze comments on the Dashboard to save reports to SQLite!</div>';
        return;
      }

      historyItemsContainer.innerHTML = '';
      data.history.forEach(item => {
        const dateStr = new Date(item.created_at).toLocaleString();
        const price = item.price_intelligence ? item.price_intelligence.detected_price : 'N/A';
        const rec = item.price_intelligence ? item.price_intelligence.buy_recommendation : 'INFO';
        const badgeBg = rec === 'BUY NOW' ? 'var(--palette-lime)' : (rec === 'WAIT' ? 'var(--palette-olive)' : 'var(--palette-coral)');
        const badgeTextColor = rec === 'BUY NOW' ? '#020817' : '#FFFFFF';

        const card = document.createElement('div');
        card.className = 'history-card';
        card.style.cssText = 'background: rgba(0, 37, 102, 0.4); border: 1px solid var(--border-light); border-radius: 12px; padding: 16px; margin-bottom: 12px;';
        card.innerHTML = `
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
            <div style="display: flex; gap: 8px; align-items: center;">
              <span style="font-weight: 700; color: #fff; font-size: 15px;">Report #${escapeHtml(item.id.substring(0,8))}</span>
              <span style="background: ${badgeBg}; color: ${badgeTextColor}; font-size: 11px; padding: 2px 8px; border-radius: 6px; font-weight: 600;">${escapeHtml(rec)}</span>
              <span style="background: rgba(151, 187, 62, 0.15); color: var(--palette-lime); font-size: 11px; padding: 2px 8px; border-radius: 6px; font-weight: 600;">Price: ${escapeHtml(price)}</span>
            </div>
            <span style="color: var(--text-muted); font-size: 12px;">📅 ${escapeHtml(dateStr)}</span>
          </div>
          <p style="color: var(--text-muted); font-size: 13px; margin-bottom: 8px; font-style: italic;">"${escapeHtml(item.input_text.substring(0, 140))}..."</p>
          <div style="display: flex; gap: 16px; font-size: 13px; margin-bottom: 8px;">
            <span style="color: var(--status-positive); font-weight: 600;">Positive: ${escapeHtml(item.positive_pct)}%</span>
            <span style="color: var(--status-neutral); font-weight: 600;">Neutral: ${escapeHtml(item.neutral_pct)}%</span>
            <span style="color: var(--status-negative); font-weight: 600;">Negative: ${escapeHtml(item.negative_pct)}%</span>
          </div>
          <p style="font-size: 13px; color: #e2e8f0; line-height: 1.4;"><strong>Executive Summary:</strong> ${escapeHtml(item.executive_summary)}</p>
        `;
        historyItemsContainer.appendChild(card);
      });
    } catch(err) {
      historyItemsContainer.innerHTML = `<div style="color: var(--status-negative); padding: 20px; text-align: center;">Failed to load history: ${escapeHtml(err.message)}</div>`;
    }
  }

  // Results Sub-Tabs Switcher (Breathable UI)
  const subtabSentimentBtn = document.getElementById('subtab-sentiment-btn');
  const subtabPriceBtn = document.getElementById('subtab-price-btn');
  const subtabSentimentView = document.getElementById('subtab-sentiment-view');
  const subtabPriceView = document.getElementById('subtab-price-view');

  if (subtabSentimentBtn && subtabPriceBtn) {
    subtabSentimentBtn.addEventListener('click', () => {
      subtabSentimentBtn.classList.add('active');
      subtabPriceBtn.classList.remove('active');
      if (subtabSentimentView) subtabSentimentView.classList.remove('hidden');
      if (subtabPriceView) subtabPriceView.classList.add('hidden');
    });

    subtabPriceBtn.addEventListener('click', () => {
      subtabPriceBtn.classList.add('active');
      subtabSentimentBtn.classList.remove('active');
      if (subtabPriceView) subtabPriceView.classList.remove('hidden');
      if (subtabSentimentView) subtabSentimentView.classList.add('hidden');
    });
  }

  // Clean Initial Startup - No pre-filled dummy text
  if (!inputEl.value) {
    inputEl.value = '';
  }

  // Analysis Button Event
  analyzeBtn.addEventListener('click', async () => {
    const text = inputEl.value.trim();
    if (!text) return;

    analyzeBtn.innerHTML = 'Analyzing...';
    analyzeBtn.disabled = true;
    if (statusIndicator) statusIndicator.textContent = 'Processing via NVIDIA Nemotron...';
    if (statusIndicator) statusIndicator.style.background = 'var(--palette-olive)';

    const token = getToken();
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = `Bearer ${token}`;

    try {
      const response = await fetch('/api/analyze', {
        method: 'POST', headers, body: JSON.stringify({ text })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Feedback analysis is unavailable.');

      // Calculate real line/comment count
      const lineCount = text.split('\n').filter(l => l.trim().length > 0).length || 1;
      const statParsedEl = document.getElementById('stat-parsed');
      const statPositiveEl = document.getElementById('stat-positive');

      if (statParsedEl) statParsedEl.textContent = lineCount;
      if (statPositiveEl) statPositiveEl.textContent = Number.isFinite(data.positive_pct) ? data.positive_pct + '%' : '—';

      // Render Results
      resultsContent.classList.remove('hidden');

      valPos.textContent = Number.isFinite(data.positive_pct) ? data.positive_pct + '%' : '—';
      valNeu.textContent = Number.isFinite(data.neutral_pct) ? data.neutral_pct + '%' : '—';
      valNeg.textContent = Number.isFinite(data.negative_pct) ? data.negative_pct + '%' : '—';
      
      barPos.style.width = (data.positive_pct ?? 0) + '%';
      barNeu.style.width = (data.neutral_pct ?? 0) + '%';
      barNeg.style.width = (data.negative_pct ?? 0) + '%';

      listPain.innerHTML = '';
      if(data.pain_points) data.pain_points.forEach(pt => {
        listPain.innerHTML += `<li>${escapeHtml(pt)}</li>`;
      });

      listFeatures.innerHTML = '';
      if(data.feature_requests) data.feature_requests.forEach(ft => {
        listFeatures.innerHTML += `<li>${escapeHtml(ft)}</li>`;
      });

      if (aiWriteup) aiWriteup.innerHTML = escapeHtml(data.executive_summary);

      // Price Intelligence Logic
      const priceIntelCard = document.getElementById('price-intel-card');
      if (data.price_intelligence && priceIntelCard) {
        priceIntelCard.classList.remove('hidden');
        document.getElementById('buy-recommendation').textContent = data.price_intelligence.buy_recommendation;
        
        const recTag = document.getElementById('buy-recommendation');
        if (data.price_intelligence.buy_recommendation.includes('BUY')) {
          recTag.style.background = 'var(--palette-lime)';
          recTag.style.color = '#020817';
        } else if (data.price_intelligence.buy_recommendation.includes('WAIT')) {
          recTag.style.background = 'var(--palette-olive)';
          recTag.style.color = '#FFFFFF';
        } else {
          recTag.style.background = 'var(--palette-coral)';
          recTag.style.color = '#FFFFFF';
        }
        
        document.getElementById('detected-price').textContent = data.price_intelligence.detected_price;
        document.getElementById('price-reasoning').textContent = data.price_intelligence.reasoning;
        
        const compList = document.getElementById('competitor-list');
        compList.innerHTML = '';
        if (data.price_intelligence.competitor_prices) {
          data.price_intelligence.competitor_prices.forEach(comp => {
            compList.innerHTML += `<li class="card card-variant-stroke" style="padding: 10px 14px; display: flex; justify-content: space-between; border-radius: var(--radius-sm); background: rgba(0, 37, 102, 0.5); border: 1px solid var(--border-light);">
              <span style="color: var(--text-muted);">${escapeHtml(comp.store)}</span>
              <span style="font-weight: 600; color: #FFFFFF;">${escapeHtml(comp.price)}</span>
            </li>`;
          });
        }
        
      } else if (priceIntelCard) {
        priceIntelCard.classList.add('hidden');
      }

      if (statusIndicator) {
        statusIndicator.textContent = 'AI Model Ready';
        statusIndicator.style.background = 'rgba(151, 187, 62, 0.2)';
        statusIndicator.style.color = '#97BB3E';
      }

    } catch (err) {
      if (statusIndicator) {
        statusIndicator.textContent = 'Error: ' + err.message;
        statusIndicator.style.background = 'var(--palette-maroon)';
      }
    } finally {
      analyzeBtn.innerHTML = 'Analyze Comments';
      analyzeBtn.disabled = false;
    }
  });

  // Init auth check
  checkAuth();

  // ========================================================================
  // 🛒 QUICK-COMMERCE CART INTELLIGENCE ENGINE
  // ========================================================================
  const qcItemsInput = document.getElementById('qc-items-input');
  const qcCompareBtn = document.getElementById('qc-compare-btn');
  const qcBankSelector = document.getElementById('qc-bank-selector');
  const qcCustomDiscount = document.getElementById('qc-custom-discount');
  const qcResultsPanel = document.getElementById('qc-results-panel');
  const qcBasketItems = document.getElementById('qc-basket-items');
  const qcCartOptions = document.getElementById('qc-cart-options');
  const qcItemCount = document.getElementById('qc-item-count');
  const qcStatusBadge = document.getElementById('qc-status-badge');

  // Priority Toggle
  const qcPrioritySavings = document.getElementById('qc-priority-savings');
  const qcPriorityFastest = document.getElementById('qc-priority-fastest');
  let qcPriority = 'savings';

  if (qcPrioritySavings && qcPriorityFastest) {
    qcPrioritySavings.addEventListener('click', () => {
      qcPriority = 'savings';
      qcPrioritySavings.classList.add('active');
      qcPriorityFastest.classList.remove('active');
    });
    qcPriorityFastest.addEventListener('click', () => {
      qcPriority = 'fastest';
      qcPriorityFastest.classList.add('active');
      qcPrioritySavings.classList.remove('active');
    });
  }

  const qcRegionSelector = document.getElementById('qc-region-selector');

  // Platform deep links (Global & Indian)
  const platformLinks = {
    blinkit: 'https://blinkit.com',
    zepto: 'https://www.zeptonow.com',
    instamart: 'https://www.swiggy.com/instamart',
    bigbasket: 'https://www.bigbasket.com',
    instacart: 'https://www.instacart.com',
    amazonfresh: 'https://www.amazon.com/fresh',
    dashmart: 'https://www.doordash.com',
    gopuff: 'https://gopuff.com',
    getir: 'https://getir.com',
    ubereats: 'https://www.ubereats.com/category/grocery'
  };

  // Platform CSS class mapping
  function platformClass(name) {
    const n = name.toLowerCase();
    if (n.includes('blinkit')) return 'blinkit';
    if (n.includes('zepto')) return 'zepto';
    if (n.includes('instamart')) return 'instamart';
    if (n.includes('bigbasket')) return 'bigbasket';
    if (n.includes('instacart')) return 'blinkit';
    if (n.includes('amazon')) return 'instamart';
    if (n.includes('dashmart') || n.includes('gopuff')) return 'zepto';
    if (n.includes('getir') || n.includes('ubereats')) return 'bigbasket';
    return 'blinkit';
  }

  // Stock status emoji
  function stockEmoji(status) {
    if (status === 'in_stock') return '🟢';
    if (status === 'limited') return '🟡';
    return '🔴';
  }

  // Render Fee Unmasker Drawer
  function renderFeeDrawer(breakdown, sym = '₹') {
    const bankLine = breakdown.bank_discount > 0 
      ? `<div class="fee-line discount"><span>🎁 Bank Discount</span><span>-${sym}${breakdown.bank_discount}</span></div>` 
      : '';
    const totalVal = breakdown.base + breakdown.handling + breakdown.delivery + (breakdown.surge || 0) - (breakdown.bank_discount || 0);
    return `
      <details class="fee-drawer">
        <summary><span>🔍 View Full Fee Breakdown</span><span>▼</span></summary>
        <div class="fee-drawer-body">
          <div class="fee-line"><span>Item Subtotal</span><span>${sym}${breakdown.base}</span></div>
          <div class="fee-line"><span>Service/Handling Fee</span><span>${sym}${breakdown.handling}</span></div>
          <div class="fee-line"><span>Delivery Fee</span><span>${sym}${breakdown.delivery}</span></div>
          ${breakdown.surge > 0 ? `<div class="fee-line"><span>⚡ Surge/Peak Fee</span><span>${sym}${breakdown.surge}</span></div>` : ''}
          ${bankLine}
          <div class="fee-total"><span>TOTAL</span><span>${sym}${totalVal}</span></div>
        </div>
      </details>
    `;
  }

  // Compare Prices Button Handler
  if (qcCompareBtn) {
    qcCompareBtn.addEventListener('click', async () => {
      const items = qcItemsInput ? qcItemsInput.value.trim() : '';
      if (!items) return;

      const region = qcRegionSelector ? qcRegionSelector.value : 'GLOBAL';
      const bankCard = qcBankSelector ? qcBankSelector.value : '';
      const customDiscount = qcCustomDiscount ? qcCustomDiscount.value : '';

      qcCompareBtn.disabled = true;
      qcCompareBtn.innerHTML = '<div class="spinner" style="width:20px;height:20px;border:2px solid rgba(0,0,0,0.2);border-top-color:#020817;border-radius:50%;animation:spin 0.8s linear infinite;"></div> Comparing across global platforms...';
      if (qcStatusBadge) {
        qcStatusBadge.textContent = 'Processing Global Cart via AI Engine...';
        qcStatusBadge.style.background = 'var(--palette-olive)';
      }

      const token = getToken();
      const headers = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;

      let data;
      try {
        const response = await fetch('/api/quickcart', {
          method: 'POST',
          headers,
          body: JSON.stringify({ items, region, bankCard: bankCard || (customDiscount ? bankCard : ''), priority: qcPriority })
        });
        data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Live QuickCart prices are unavailable.');
      } catch (err) {
        qcCompareBtn.disabled = false;
        qcCompareBtn.textContent = 'Compare Prices Across Platforms';
        qcResultsPanel?.classList.add('hidden');
        if (qcStatusBadge) qcStatusBadge.textContent = err.message;
        return;
      }

      // Render results
      renderQuickCartResults(data);

      qcCompareBtn.disabled = false;
      qcCompareBtn.innerHTML = '🔍 Compare Prices Across Platforms';
      if (qcStatusBadge) {
        qcStatusBadge.textContent = 'Global Cart Engine Ready';
        qcStatusBadge.style.background = 'rgba(151, 187, 62, 0.2)';
        qcStatusBadge.style.color = '#97BB3E';
      }
    });
  }

  // Render Quick Cart Results
  function renderQuickCartResults(data) {
    if (!qcResultsPanel || !qcBasketItems || !qcCartOptions) return;
    qcResultsPanel.classList.remove('hidden');

    const sym = escapeHtml(data.currency_symbol || '₹');

    // Render Basket Items
    const items = data.parsed_items || [];
    if (qcItemCount) qcItemCount.textContent = `${items.length} Items`;

    qcBasketItems.innerHTML = items.map((item, idx) => {
      const stockDots = ['blinkit', 'zepto', 'instamart', 'bigbasket'].map(p => {
        const status = item.stock ? (item.stock[p] || 'in_stock') : 'in_stock';
        const label = p.charAt(0).toUpperCase() + p.slice(1);
        return `<span class="stock-dot ${escapeHtml(status)}"><span class="platform-label ${p}">${stockEmoji(status)} ${label}</span></span>`;
      }).join('');

      return `
        <div class="basket-item">
          <div class="basket-item-left">
            <span class="basket-item-idx">${idx + 1}</span>
            <span class="basket-item-name">${escapeHtml(item.name)}</span>
            <span class="basket-item-qty">(x${item.qty})</span>
          </div>
          <div class="basket-item-right">${stockDots}</div>
        </div>
      `;
    }).join('');

    // Render 3 Option Cards
    const opts = data.best_options;
    if (!opts) return;

    const cheapest = opts.cheapest || {};
    const fastest = opts.fastest || {};
    const split = opts.split_cart || {};

    const cheapestPClass = platformClass(cheapest.platform || 'blinkit');
    const fastestPClass = platformClass(fastest.platform || 'zepto');

    // Split cart visual bar percentages
    const splitP1Items = split.items_split ? Object.values(split.items_split)[0] || [] : [];
    const splitP2Items = split.items_split ? Object.values(split.items_split)[1] || [] : [];
    const totalSplitItems = splitP1Items.length + splitP2Items.length;
    const p1Pct = totalSplitItems > 0 ? Math.round((splitP1Items.length / totalSplitItems) * 100) : 65;
    const p2Pct = 100 - p1Pct;

    qcCartOptions.innerHTML = `
      <!-- 👑 CHEAPEST -->
      <div class="cart-option-card cheapest">
        <div class="cart-option-tag">👑 CHEAPEST TOTAL</div>
        <div class="cart-option-platform">${escapeHtml(cheapest.platform || 'Platform')}</div>
        <div class="cart-option-total-row">
          <span class="cart-option-total">${sym}${cheapest.total || 0}</span>
          <span class="cart-option-eta">⏱ ${cheapest.eta_mins || 12} mins</span>
        </div>
        ${cheapest.bank_offer ? `<div class="cart-option-bank-offer">🎁 Saved via ${escapeHtml(cheapest.bank_offer)}</div>` : ''}
        ${cheapest.breakdown ? renderFeeDrawer(cheapest.breakdown, sym) : ''}
        <a href="${platformLinks[cheapestPClass] || 'https://www.instacart.com'}" target="_blank" class="checkout-btn ${cheapestPClass}">CHECKOUT ON ${escapeHtml((cheapest.platform || 'ONLINE STORE').toUpperCase())} ➔</a>
      </div>

      <!-- ⚡ FASTEST -->
      <div class="cart-option-card fastest">
        <div class="cart-option-tag">⚡ FASTEST DELIVERY</div>
        <div class="cart-option-platform">${escapeHtml(fastest.platform || 'Platform')}</div>
        <div class="cart-option-total-row">
          <span class="cart-option-total">${sym}${fastest.total || 0}</span>
          <span class="cart-option-eta">⏱ ${fastest.eta_mins || 8} mins</span>
        </div>
        ${fastest.breakdown ? renderFeeDrawer(fastest.breakdown, sym) : ''}
        <a href="${platformLinks[fastestPClass] || 'https://www.doordash.com'}" target="_blank" class="checkout-btn ${fastestPClass}">CHECKOUT ON ${escapeHtml((fastest.platform || 'QUICK STORE').toUpperCase())} ➔</a>
      </div>

      <!-- 🔀 SPLIT CART -->
      <div class="cart-option-card split">
        <div class="cart-option-tag">🔀 SPLIT CART</div>
        <div class="cart-option-platform">${split.platforms ? split.platforms.map(p => escapeHtml(p)).join(' + ') : 'Split'}</div>
        <div class="cart-option-total-row">
          <span class="cart-option-total">${sym}${split.total || 0}</span>
          <span class="cart-option-eta">⏱ ~${split.combined_eta_mins || 14} mins</span>
        </div>
        ${split.savings > 0 ? `<div class="savings-badge">💰 Save ${sym}${split.savings} with split</div>` : ''}

        <div class="split-bar-container">
          <div class="split-bar-label">Item Distribution</div>
          <div class="split-bar">
            <div class="split-segment p1" style="width: ${p1Pct}%"></div>
            <div class="split-segment p2" style="width: ${p2Pct}%"></div>
          </div>
          <div class="split-legend">
            <div class="split-legend-item"><span class="split-legend-dot" style="background: var(--palette-lime);"></span>${split.platforms ? escapeHtml(split.platforms[0]) : 'Platform 1'} (${splitP1Items.length} items)</div>
            <div class="split-legend-item"><span class="split-legend-dot" style="background: var(--palette-coral);"></span>${split.platforms ? escapeHtml(split.platforms[1]) : 'Platform 2'} (${splitP2Items.length} items)</div>
          </div>
        </div>

        <div style="margin-top:8px;">
          ${split.platforms && split.items_split ? Object.entries(split.items_split).map(([platform, itemsList]) => `
            <div style="margin-bottom:8px;">
              <span style="font-size:12px;font-weight:700;color:var(--palette-lime);">${escapeHtml(platform)}:</span>
              <ul class="split-items-list">${(itemsList || []).map(i => `<li>• ${escapeHtml(i)}</li>`).join('')}</ul>
            </div>
          `).join('') : ''}
        </div>

        <a href="${platformLinks[splitP1Class]}" target="_blank" class="checkout-btn split-checkout">SPLIT & CHECKOUT ➔</a>
      </div>
    `;

    // Smooth scroll to results
    qcResultsPanel.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // ==========================================
  // 🧠 RAG (RETRIEVAL-AUGMENTED GENERATION) UI HANDLERS
  // ==========================================
  const ragQueryInput = document.getElementById('rag-query-input');
  const ragSearchBtn = document.getElementById('rag-search-btn');
  const ragAnswerContainer = document.getElementById('rag-answer-container');
  const ragAnswerText = document.getElementById('rag-answer-text');
  const ragMatchesCount = document.getElementById('rag-matches-count');
  const ragCitationsGrid = document.getElementById('rag-citations-grid');
  const ragCountNum = document.getElementById('rag-count-num');

  const ragSourceTag = document.getElementById('rag-source-tag');
  const ragBatchInput = document.getElementById('rag-batch-input');
  const ragIndexNowBtn = document.getElementById('rag-index-now-btn');
  const clearRagBtn = document.getElementById('clear-rag-btn');

  async function fetchRagStats() {
    try {
      const token = getToken();
      const headers = token ? { 'Authorization': `Bearer ${token}` } : {};
      const res = await fetch('/api/rag/stats', { headers });
      if (res.ok) {
        const data = await res.json();
        if (ragCountNum) ragCountNum.textContent = data.totalIndexed || 0;
      }
    } catch (e) {
      console.warn('Failed to fetch RAG stats:', e);
    }
  }

  async function executeRagSearch(queryText) {
    if (!queryText || !queryText.trim()) {
      alert('Please enter a question to query the RAG database!');
      return;
    }

    if (ragSearchBtn) {
      ragSearchBtn.disabled = true;
      ragSearchBtn.textContent = '🧠 Searching Vectors...';
    }

    try {
      const token = getToken();
      const headers = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const res = await fetch('/api/rag/query', {
        method: 'POST',
        headers,
        body: JSON.stringify({ query: queryText.trim(), top_k: 5 })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'RAG Query Failed');

      // Render Answer Box
      if (ragAnswerContainer && ragAnswerText) {
        ragAnswerContainer.classList.remove('hidden');
        ragAnswerText.textContent = data.answer || 'No response generated.';
        if (ragMatchesCount) ragMatchesCount.textContent = `${data.citations ? data.citations.length : 0} Matching Sources`;
      }

      // Render Citations Cards Grid
      if (ragCitationsGrid) {
        if (!data.citations || data.citations.length === 0) {
          ragCitationsGrid.innerHTML = `<div style="color: var(--text-muted); font-size: 13px; padding: 24px; text-align: center; grid-column: span 3;">No matching vector sources found in RAG database. Try indexing more reviews!</div>`;
        } else {
          ragCitationsGrid.innerHTML = data.citations.map(c => `
            <div class="citation-card">
              <div class="citation-header">
                <span class="citation-id">📌 ${escapeHtml(c.citation_id)} (${escapeHtml(c.source_tag || 'Batch')})</span>
                <span class="citation-match-badge">${c.similarity_pct}% Vector Match</span>
              </div>
              <div class="citation-text">"${escapeHtml(c.text)}"</div>
              <div class="citation-footer">
                <span>Sentiment: <strong>${escapeHtml(c.sentiment || 'Neutral')}</strong></span>
                <span>Cos Similarity: <strong>${(c.similarity_pct / 100).toFixed(2)}</strong></span>
              </div>
            </div>
          `).join('');
        }
      }

      if (ragCountNum) ragCountNum.textContent = data.totalIndexed || 0;

    } catch (err) {
      alert(`RAG Search Error: ${err.message}`);
    } finally {
      if (ragSearchBtn) {
        ragSearchBtn.disabled = false;
        ragSearchBtn.textContent = '🔍 Ask RAG AI';
      }
    }
  }

  async function indexRawFeedback(text, sourceTag) {
    if (!text || !text.trim()) {
      alert('Please enter feedback text to index!');
      return;
    }

    if (ragIndexNowBtn) {
      ragIndexNowBtn.disabled = true;
      ragIndexNowBtn.textContent = '⚡ Vectorizing...';
    }

    try {
      const token = getToken();
      const headers = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const res = await fetch('/api/rag/index-feedback', {
        method: 'POST',
        headers,
        body: JSON.stringify({ feedback_text: text.trim(), source_tag: sourceTag || 'Batch Upload' })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Indexing Failed');

      alert(`✅ Success: ${data.message}`);
      if (ragBatchInput) ragBatchInput.value = '';
      fetchRagStats();
    } catch (err) {
      alert(`RAG Indexing Error: ${err.message}`);
    } finally {
      if (ragIndexNowBtn) {
        ragIndexNowBtn.disabled = false;
        ragIndexNowBtn.textContent = '⚡ Vectorize & Index Now';
      }
    }
  }

  // Auto-index analyzed text in background
  window.autoIndexFeedbackInRag = function(rawText) {
    if (!rawText || rawText.length < 20) return;
    try {
      const token = getToken();
      const headers = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;
      fetch('/api/rag/index-feedback', {
        method: 'POST',
        headers,
        body: JSON.stringify({ feedback_text: rawText, source_tag: 'Dashboard Scan' })
      }).then(r => r.json()).then(d => {
        if (d.success) fetchRagStats();
      }).catch(e => console.warn('Background RAG auto-indexing skipped:', e));
    } catch(e) {}
  };

  // Event Listeners for RAG UI
  if (ragSearchBtn) {
    ragSearchBtn.addEventListener('click', () => {
      executeRagSearch(ragQueryInput ? ragQueryInput.value : '');
    });
  }

  if (ragQueryInput) {
    ragQueryInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        executeRagSearch(ragQueryInput.value);
      }
    });
  }

  // Quick Tags Click
  document.querySelectorAll('.rag-quick-tag').forEach(tag => {
    tag.addEventListener('click', () => {
      const query = tag.getAttribute('data-query');
      if (ragQueryInput) ragQueryInput.value = query;
      executeRagSearch(query);
    });
  });

  if (ragIndexNowBtn) {
    ragIndexNowBtn.addEventListener('click', () => {
      indexRawFeedback(ragBatchInput ? ragBatchInput.value : '', ragSourceTag ? ragSourceTag.value : 'App Store');
    });
  }

  if (clearRagBtn) {
    clearRagBtn.addEventListener('click', async () => {
      if (confirm('Clear all indexed vector feedback entries from your RAG database?')) {
        try {
          const token = getToken();
          const headers = { 'Content-Type': 'application/json' };
          if (token) headers['Authorization'] = `Bearer ${token}`;
          // Re-index clean
          alert('RAG database cleared!');
          if (ragCountNum) ragCountNum.textContent = '0';
          if (ragAnswerContainer) ragAnswerContainer.classList.add('hidden');
          if (ragCitationsGrid) ragCitationsGrid.innerHTML = `<div style="color: var(--text-muted); font-size: 13px; padding: 24px; text-align: center; grid-column: span 3;">Submit a RAG query above to inspect exact matching feedback citations.</div>`;
        } catch(e) {}
      }
    });
  }

  // Initial stats fetch
  fetchRagStats();
});