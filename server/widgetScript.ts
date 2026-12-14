export function generateWidgetBundleJs(baseOrigin: string): string {
  return `(function() {
  if (window.__supportflowWidgetLoaded) return;
  window.__supportflowWidgetLoaded = true;

  var scriptEl = document.currentScript || (function() {
    var scripts = document.getElementsByTagName('script');
    for (var i = scripts.length - 1; i >= 0; i--) {
      if (scripts[i].getAttribute('data-widget-id')) return scripts[i];
    }
    return null;
  })();

  if (!scriptEl) {
    console.error('[SupportFlow AI] Missing data-widget-id attribute on script tag.');
    return;
  }

  var widgetId = scriptEl.getAttribute('data-widget-id');
  var scriptSrc = scriptEl.getAttribute('src') || '';
  var apiOrigin = ${JSON.stringify(baseOrigin)};
  try {
    if (scriptSrc && scriptSrc.indexOf('http') === 0) {
      apiOrigin = new URL(scriptSrc).origin;
    } else if (window.location && window.location.origin) {
      apiOrigin = window.location.origin;
    }
  } catch (e) {}

  var storageKey = 'sf_widget_session_' + widgetId;
  var state = {
    open: false,
    config: null,
    conversationId: null,
    language: 'English',
    customerName: '',
    customerEmail: '',
    infoCollected: false,
    mode: 'AI',
    loading: false,
    error: '',
    messages: []
  };

  try {
    var saved = sessionStorage.getItem(storageKey);
    if (saved) {
      var parsed = JSON.parse(saved);
      state.conversationId = parsed.conversationId || null;
      state.language = parsed.language || 'English';
      state.customerName = parsed.customerName || '';
      state.customerEmail = parsed.customerEmail || '';
      state.infoCollected = Boolean(parsed.infoCollected);
      state.mode = parsed.mode || 'AI';
      state.messages = Array.isArray(parsed.messages) ? parsed.messages : [];
    }
  } catch (e) {}

  function persist() {
    try {
      sessionStorage.setItem(storageKey, JSON.stringify({
        conversationId: state.conversationId,
        language: state.language,
        customerName: state.customerName,
        customerEmail: state.customerEmail,
        infoCollected: state.infoCollected,
        mode: state.mode,
        messages: state.messages.slice(-40)
      }));
    } catch (e) {}
  }

  function escapeHtml(str) {
    var div = document.createElement('div');
    div.textContent = str == null ? '' : String(str);
    return div.innerHTML;
  }

  var host = document.createElement('div');
  host.id = 'supportflow-widget-root';
  document.body.appendChild(host);
  var shadow = host.attachShadow ? host.attachShadow({ mode: 'open' }) : host;

  function render() {
    if (!state.config) return;
    var cfg = state.config;
    var primary = /^#[0-9a-fA-F]{3,8}$/.test(cfg.primaryColor || '') ? cfg.primaryColor : '#0F172A';
    var isLeft = cfg.position === 'bottom-left';
    var posStyle = isLeft ? 'left: 20px; right: auto;' : 'right: 20px; left: auto;';

    var css = [
      ':host { all: initial; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }',
      '.sf-wrap { position: fixed; bottom: 20px; ' + posStyle + ' z-index: 2147483000; }',
      '.sf-btn { display: inline-flex; align-items: center; gap: 8px; border: none; border-radius: 9999px; padding: 12px 18px; background: ' + primary + '; color: #fff; font-size: 14px; font-weight: 600; cursor: pointer; box-shadow: 0 10px 25px rgba(15, 23, 42, 0.25); transition: transform 150ms ease; }',
      '.sf-btn:hover { transform: translateY(-1px); }',
      '.sf-win { width: 380px; max-width: calc(100vw - 24px); height: 560px; max-height: calc(100vh - 90px); background: #fff; color: #0f172a; border: 1px solid #e2e8f0; border-radius: 16px; box-shadow: 0 20px 50px rgba(15, 23, 42, 0.22); display: flex; flex-direction: column; overflow: hidden; margin-bottom: 12px; }',
      '.sf-head { background: ' + primary + '; color: #fff; padding: 14px 16px; display: flex; align-items: center; justify-content: space-between; gap: 10px; }',
      '.sf-title { font-size: 15px; font-weight: 700; margin: 0; }',
      '.sf-sub { font-size: 12px; opacity: 0.85; margin: 2px 0 0; }',
      '.sf-close { background: rgba(255,255,255,0.15); border: none; color: #fff; border-radius: 8px; width: 28px; height: 28px; cursor: pointer; font-size: 16px; }',
      '.sf-bar { padding: 8px 12px; background: #f8fafc; border-bottom: 1px solid #e2e8f0; display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 12px; }',
      '.sf-select { border: 1px solid #cbd5e1; border-radius: 6px; padding: 4px 6px; font-size: 12px; background: #fff; color: #0f172a; }',
      '.sf-human-btn { border: 1px solid #cbd5e1; background: #fff; color: #0f172a; border-radius: 6px; padding: 4px 8px; font-size: 11px; font-weight: 600; cursor: pointer; }',
      '.sf-human-btn:hover { background: #f1f5f9; }',
      '.sf-body { flex: 1; overflow-y: auto; padding: 14px; display: flex; flex-direction: column; gap: 10px; background: #ffffff; }',
      '.sf-msg { max-width: 84%; padding: 10px 12px; border-radius: 12px; font-size: 13.5px; line-height: 1.45; white-space: pre-wrap; word-break: break-word; }',
      '.sf-msg-user { align-self: flex-end; background: ' + primary + '; color: #fff; border-bottom-right-radius: 4px; }',
      '.sf-msg-ai { align-self: flex-start; background: #f1f5f9; color: #0f172a; border-bottom-left-radius: 4px; }',
      '.sf-msg-sys { align-self: center; font-size: 12px; color: #475569; background: #f8fafc; border: 1px solid #e2e8f0; padding: 6px 10px; border-radius: 8px; }',
      '.sf-err { padding: 8px 12px; margin: 0 12px; border-radius: 8px; background: #fef2f2; color: #b91c1c; font-size: 12px; border: 1px solid #fecaca; }',
      '.sf-intake { padding: 12px 14px; border-bottom: 1px solid #e2e8f0; background: #f8fafc; display: flex; flex-direction: column; gap: 8px; }',
      '.sf-input { width: 100%; box-sizing: border-box; border: 1px solid #cbd5e1; border-radius: 8px; padding: 8px 10px; font-size: 13px; color: #0f172a; background: #fff; }',
      '.sf-foot { padding: 10px 12px; border-top: 1px solid #e2e8f0; display: flex; gap: 8px; background: #fff; }',
      '.sf-send { border: none; border-radius: 8px; padding: 8px 14px; background: ' + primary + '; color: #fff; font-size: 13px; font-weight: 600; cursor: pointer; }',
      '.sf-send:disabled { opacity: 0.5; cursor: not-allowed; }',
      '.sf-brand { text-align: center; font-size: 11px; color: #64748b; padding: 5px; background: #f8fafc; border-top: 1px solid #f1f5f9; }'
    ].join('\\n');

    var msgsHtml = '';
    if (state.messages.length === 0 && cfg.welcomeMessage) {
      msgsHtml += '<div class="sf-msg sf-msg-ai">' + escapeHtml(cfg.welcomeMessage) + '</div>';
    }
    for (var i = 0; i < state.messages.length; i++) {
      var m = state.messages[i];
      var cls = m.sender === 'customer' ? 'sf-msg sf-msg-user' : (m.sender === 'system' ? 'sf-msg-sys' : 'sf-msg sf-msg-ai');
      msgsHtml += '<div class="' + cls + '">' + escapeHtml(m.content) + '</div>';
    }
    if (state.loading) {
      msgsHtml += '<div class="sf-msg sf-msg-ai" id="sf-typing">Typing...</div>';
    }

    var intakeHtml = '';
    if (!state.infoCollected) {
      intakeHtml = [
        '<div class="sf-intake">',
        '  <div style="font-size:12px;font-weight:600;color:#334155;">Optional: Share your details so our team can follow up</div>',
        '  <input id="sf-name" class="sf-input" placeholder="Your name" value="' + escapeHtml(state.customerName) + '" />',
        '  <input id="sf-email" class="sf-input" type="email" placeholder="Your email address" value="' + escapeHtml(state.customerEmail) + '" />',
        '  <div style="display:flex;gap:8px;justify-content:flex-end;">',
        '    <button type="button" id="sf-skip-info" class="sf-human-btn">Skip</button>',
        '    <button type="button" id="sf-save-info" class="sf-send" style="padding:5px 10px;font-size:12px;">Continue</button>',
        '  </div>',
        '</div>'
      ].join('');
    }

    var winHtml = state.open ? [
      '<div class="sf-win" role="dialog" aria-label="Customer Support Chat">',
      '  <div class="sf-head">',
      '    <div>',
      '      <p class="sf-title">' + escapeHtml(cfg.assistantName || 'Support Assistant') + '</p>',
      '      <p class="sf-sub">' + (state.mode === 'HUMAN' ? 'Connected to human support' : escapeHtml(cfg.businessName || 'Customer Support')) + '</p>',
      '    </div>',
      '    <button type="button" id="sf-close-btn" class="sf-close" aria-label="Close chat">&times;</button>',
      '  </div>',
      '  <div class="sf-bar">',
      '    <select id="sf-lang" class="sf-select" aria-label="Language">',
             ['English', 'Spanish', 'French', 'German'].map(function(l) {
               return '<option value="' + l + '"' + (state.language === l ? ' selected' : '') + '>' + l + '</option>';
             }).join(''),
      '    </select>',
      '    <button type="button" id="sf-human-req" class="sf-human-btn">' + (state.mode === 'HUMAN' ? 'Human Support Active' : 'Talk to Human') + '</button>',
      '  </div>',
         intakeHtml,
      '  <div class="sf-body" id="sf-body">' + msgsHtml + '</div>',
         state.error ? '<div class="sf-err">' + escapeHtml(state.error) + '</div>' : '',
      '  <form class="sf-foot" id="sf-form">',
      '    <input id="sf-msg-input" class="sf-input" placeholder="Type your message..." autocomplete="off" />',
      '    <button type="submit" class="sf-send"' + (state.loading ? ' disabled' : '') + '>Send</button>',
      '  </form>',
         cfg.showBranding !== false ? '<div class="sf-brand">Powered by SupportFlow AI</div>' : '',
      '</div>'
    ].join('') : '';

    var btnLabel = cfg.buttonStyle === 'circle-icon' ? '' : '<span>' + escapeHtml(cfg.assistantName || 'Chat with us') + '</span>';
    var btnHtml = '<button type="button" id="sf-toggle-btn" class="sf-btn" aria-label="Open Support Chat">' +
      '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg>' +
      btnLabel + '</button>';

    shadow.innerHTML = '<style>' + css + '</style><div class="sf-wrap">' + winHtml + '<div style="display:flex;justify-content:' + (isLeft ? 'flex-start' : 'flex-end') + ';">' + btnHtml + '</div></div>';

    var bodyEl = shadow.getElementById('sf-body');
    if (bodyEl) bodyEl.scrollTop = bodyEl.scrollHeight;

    var toggleBtn = shadow.getElementById('sf-toggle-btn');
    if (toggleBtn) toggleBtn.onclick = function() { state.open = !state.open; render(); };

    var closeBtn = shadow.getElementById('sf-close-btn');
    if (closeBtn) closeBtn.onclick = function() { state.open = false; render(); };

    var langSel = shadow.getElementById('sf-lang');
    if (langSel) langSel.onchange = function(e) { state.language = e.target.value; persist(); };

    var skipBtn = shadow.getElementById('sf-skip-info');
    if (skipBtn) skipBtn.onclick = function() { state.infoCollected = true; persist(); render(); };

    var saveBtn = shadow.getElementById('sf-save-info');
    if (saveBtn) saveBtn.onclick = function() {
      var n = shadow.getElementById('sf-name');
      var em = shadow.getElementById('sf-email');
      state.customerName = (n && n.value ? n.value.trim() : '') || 'Website Visitor';
      state.customerEmail = em && em.value ? em.value.trim() : '';
      state.infoCollected = true;
      persist();
      render();
    };

    var humanBtn = shadow.getElementById('sf-human-req');
    if (humanBtn) humanBtn.onclick = function() {
      if (state.mode === 'HUMAN') return;
      requestHumanHandoff();
    };

    var formEl = shadow.getElementById('sf-form');
    if (formEl) formEl.onsubmit = function(e) {
      e.preventDefault();
      var input = shadow.getElementById('sf-msg-input');
      var txt = input && input.value ? input.value.trim() : '';
      if (!txt || state.loading) return;
      input.value = '';
      sendMessage(txt);
    };
  }

  function requestHumanHandoff() {
    state.error = '';
    fetch(apiOrigin + '/api/widget/handoff', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        widgetId: widgetId,
        conversationId: state.conversationId,
        customerName: state.customerName || 'Website Visitor',
        customerEmail: state.customerEmail || undefined
      })
    })
    .then(function(r) { return r.json().then(function(d) { return { ok: r.ok, data: d }; }); })
    .then(function(res) {
      if (!res.ok) throw new Error(res.data.error || 'Could not request human support.');
      state.conversationId = res.data.conversationId;
      state.mode = 'HUMAN';
      state.messages.push({ sender: 'system', content: 'A human support specialist has been notified and will reply here.' });
      persist();
      render();
    })
    .catch(function(err) {
      state.error = err.message || 'Human handoff failed.';
      render();
    });
  }

  function sendMessage(text) {
    state.error = '';
    state.infoCollected = true;
    state.messages.push({ sender: 'customer', content: text });
    state.loading = true;
    persist();
    render();

    fetch(apiOrigin + '/api/widget/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        widgetId: widgetId,
        conversationId: state.conversationId,
        message: text,
        language: state.language,
        customerName: state.customerName || 'Website Visitor',
        customerEmail: state.customerEmail || undefined
      })
    })
    .then(function(r) { return r.json().then(function(d) { return { ok: r.ok, data: d }; }); })
    .then(function(res) {
      state.loading = false;
      if (!res.ok) throw new Error(res.data.error || 'Failed to get response.');
      state.conversationId = res.data.conversationId;
      state.mode = res.data.mode || state.mode;
      if (res.data.reply) {
        state.messages.push({ sender: 'ai', content: res.data.reply });
      } else if (state.mode === 'HUMAN') {
        state.messages.push({ sender: 'system', content: 'Message delivered to human support agent.' });
      }
      persist();
      render();
    })
    .catch(function(err) {
      state.loading = false;
      state.error = err.message || 'Unable to send message. Please try again.';
      render();
    });
  }

  fetch(apiOrigin + '/api/widget/config/' + encodeURIComponent(widgetId))
    .then(function(r) { return r.json().then(function(d) { return { ok: r.ok, data: d }; }); })
    .then(function(res) {
      if (!res.ok || !res.data.widget) return;
      state.config = res.data.widget;
      state.language = res.data.widget.defaultLanguage || state.language;
      render();
    })
    .catch(function(err) {
      console.error('[SupportFlow AI] Widget failed to initialize:', err);
    });
})();
`;
}
