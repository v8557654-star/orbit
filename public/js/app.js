/**
 * ORBIT MESSENGER 2.0 — УЛЬТРАСОВРЕМЕННЫЙ КЛИЕНТ СО ВСЕМИ НАВОРОТАМИ
 * Анимированные обои, визуализатор частот речи, эффекты частиц (конфетти),
 * кастомное контекстное меню, рамки-ауры, закрепление сообщений и AI-пилот.
 */

// ==================== СОСТОЯНИЕ ПРИЛОЖЕНИЯ ====================
const STATE = {
  token: localStorage.getItem('orbit_token') || null,
  user: JSON.parse(localStorage.getItem('orbit_user') || 'null'),
  theme: localStorage.getItem('orbit_theme') || 'theme-telegram-dark',
  soundEnabled: localStorage.getItem('orbit_sound') !== 'false',
  ws: null,
  wsConnected: false,
  chats: [],
  activeChat: null,
  messages: [],
  members: [],
  chatFilter: 'all',
  sidebarSearchQuery: '',
  chatSearchQuery: '',
  replyToMessage: null,
  editingMessage: null,
  contextMessage: null, // Сообщение, выбранное в контекстном меню (правый клик)
  typingTimers: {},
  typingState: false,
  typingTimeout: null,
  // Голосовая запись и живой визуализатор частот
  mediaRecorder: null,
  audioChunks: [],
  isRecording: false,
  recordingTimer: null,
  recordingSeconds: 0,
  audioContext: null,
  analyserNode: null,
  waveAnimFrame: null,
  // Хранилище частиц для анимации реакций (конфетти)
  fxParticles: [],
  fxAnimFrame: null,
};

// Применение темы сразу при загрузке
document.body.className = STATE.theme;
updateThemeIcon();

// ==================== ИНИЦИАЛИЗАЦИЯ ====================
document.addEventListener('DOMContentLoaded', () => {
  initDragAndDrop();
  setupKeyboardShortcuts();
  setupGlobalClickHandlers();
  initFxCanvas();
  updateSoundIcon();

  if (STATE.token) {
    verifyAuthAndStart();
  } else {
    showAuthScreen();
  }
});

function setupGlobalClickHandlers() {
  document.addEventListener('click', (e) => {
    // Закрывать контекстное меню при клике в любое место
    const menu = document.getElementById('msg-context-menu');
    if (menu && menu.style.display !== 'none' && !menu.contains(e.target)) {
      menu.style.display = 'none';
      STATE.contextMessage = null;
    }
  });
}

// ==================== АВТОРИЗАЦИЯ И СЕССИЯ ====================
function showAuthScreen() {
  document.getElementById('auth-overlay').style.display = 'flex';
  document.getElementById('app').style.display = 'none';
}

function hideAuthScreen() {
  document.getElementById('auth-overlay').style.display = 'none';
  document.getElementById('app').style.display = 'flex';
}

function switchAuthTab(tab) {
  document.getElementById('tab-login').classList.toggle('active', tab === 'login');
  document.getElementById('tab-register').classList.toggle('active', tab === 'register');
  document.getElementById('group-display-name').style.display = tab === 'register' ? 'block' : 'none';
  document.getElementById('auth-submit-btn').textContent = tab === 'register' ? 'Создать аккаунт' : 'Войти в Orbit';
  document.getElementById('auth-error').style.display = 'none';
}

async function handleAuthSubmit(event) {
  event.preventDefault();
  const isRegister = document.getElementById('tab-register').classList.contains('active');
  const username = document.getElementById('auth-username').value.trim();
  const password = document.getElementById('auth-password').value;
  const displayName = document.getElementById('auth-displayname').value.trim();

  const endpoint = isRegister ? '/api/register' : '/api/login';
  const body = isRegister
    ? { username, password, display_name: displayName || username }
    : { username, password };

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (!res.ok) {
      showAuthError(data.error || 'Ошибка авторизации');
      return;
    }
    saveSession(data.token, data.user);
    startApplication();
  } catch (err) {
    showAuthError('Сетевая ошибка: невозможно связаться с сервером');
  }
}

function showAuthError(text) {
  const el = document.getElementById('auth-error');
  el.textContent = text;
  el.style.display = 'block';
}

function quickLogin(username, password, displayName) {
  document.getElementById('auth-username').value = username;
  document.getElementById('auth-password').value = password;
  document.getElementById('auth-displayname').value = displayName;
  switchAuthTab('login');
  document.getElementById('auth-form').dispatchEvent(new Event('submit', { cancelable: true }));
}

async function verifyAuthAndStart() {
  try {
    const res = await fetch('/api/me', {
      headers: { 'Authorization': 'Bearer ' + STATE.token },
    });
    if (!res.ok) {
      logout();
      return;
    }
    const data = await res.json();
    STATE.user = data.user;
    localStorage.setItem('orbit_user', JSON.stringify(STATE.user));
    startApplication();
  } catch {
    logout();
  }
}

function saveSession(token, user) {
  STATE.token = token;
  STATE.user = user;
  localStorage.setItem('orbit_token', token);
  localStorage.setItem('orbit_user', JSON.stringify(user));
}

function logout() {
  if (STATE.ws) STATE.ws.close();
  STATE.token = null;
  STATE.user = null;
  STATE.activeChat = null;
  localStorage.removeItem('orbit_token');
  localStorage.removeItem('orbit_user');
  showAuthScreen();
}

function startApplication() {
  hideAuthScreen();
  updateProfileUI();
  connectWebSocket();
  loadChats();
}

// ==================== ПРОФИЛЬ ПОЛЬЗОВАТЕЛЯ И АУРА ====================
function updateProfileUI() {
  if (!STATE.user) return;
  const avEl = document.getElementById('user-avatar');
  setAvatarElement(avEl, STATE.user.avatar, STATE.user.display_name);
  document.getElementById('user-display-name').textContent = STATE.user.display_name || STATE.user.username;
  document.getElementById('user-username-label').textContent = '@' + STATE.user.username;
  // Рамка-аура
  updateAvatarAuraElement(document.getElementById('user-avatar-aura'), STATE.user.frame);
}

function setAvatarElement(element, avatar, fallbackText = '') {
  if (!element) return;
  if (avatar && avatar.startsWith('/uploads/')) {
    element.classList.add('img-av');
    element.style.backgroundImage = `url("${avatar}")`;
    element.textContent = '';
  } else {
    element.classList.remove('img-av');
    element.style.backgroundImage = '';
    element.textContent = avatar || (fallbackText ? fallbackText[0].toUpperCase() : '🦊');
  }
}

function updateAvatarAuraElement(element, frame) {
  if (!element) return;
  element.className = 'avatar-aura';
  if (frame && frame !== 'none') {
    element.classList.add(`aura-${frame}`);
  }
}

// ==================== REAL-TIME WEBSOCKET ====================
function connectWebSocket() {
  if (STATE.ws && (STATE.ws.readyState === WebSocket.CONNECTING || STATE.ws.readyState === WebSocket.OPEN)) {
    return;
  }
  const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const wsUrl = `${protocol}//${location.host}/ws?token=${encodeURIComponent(STATE.token)}`;
  
  STATE.ws = new WebSocket(wsUrl);

  STATE.ws.onopen = () => {
    STATE.wsConnected = true;
    console.log('🛰 Orbit WebSocket подключён (с наворотами 2.0)');
  };

  STATE.ws.onmessage = (event) => {
    try {
      const data = JSON.parse(event.data);
      handleWebSocketMessage(data);
    } catch (err) {
      console.warn('WS parse error:', err);
    }
  };

  STATE.ws.onclose = () => {
    STATE.wsConnected = false;
    if (STATE.token) {
      setTimeout(connectWebSocket, 2000);
    }
  };

  STATE.ws.onerror = (err) => {
    console.error('WebSocket ошибка:', err);
  };
}

function sendWs(obj) {
  if (STATE.ws && STATE.ws.readyState === WebSocket.OPEN) {
    STATE.ws.send(JSON.stringify(obj));
  }
}

function handleWebSocketMessage(data) {
  switch (data.type) {
    case 'message': {
      const msg = data.message;
      const isCurrentChat = STATE.activeChat && STATE.activeChat.id === msg.chat_id;
      
      if (isCurrentChat) {
        STATE.messages.push(msg);
        renderMessages();
        scrollToBottom(true);
        if (msg.sender_id !== STATE.user.id) {
          hideTypingIndicator();
        }
      }

      // Звуковое уведомление
      if (msg.sender_id !== STATE.user.id) {
        const needSound = !isCurrentChat || document.hidden;
        if (needSound) {
          playUiSound('incoming');
          showToast(`💬 ${msg.sender_name || 'Сообщение'}: ${(msg.content || '📎 Вложение').slice(0, 45)}`);
        }
      }

      loadChats();
      break;
    }

    case 'typing': {
      if (!STATE.activeChat || STATE.activeChat.id !== data.chat_id) return;
      if (data.user_id === STATE.user.id) return;
      if (data.typing) {
        showTypingIndicator(data.name);
      } else {
        hideTypingIndicator();
      }
      break;
    }

    case 'reaction': {
      if (!STATE.activeChat) return;
      const m = STATE.messages.find(x => x.id === data.message_id);
      if (m) {
        m.reactions = data.reactions;
        updateMessageReactionsDOM(m);
      }
      break;
    }

    case 'edit': {
      if (!STATE.activeChat) return;
      const m = STATE.messages.find(x => x.id === data.message_id);
      if (m) {
        m.content = data.content;
        m.edited_at = data.edited_at;
        renderMessages();
      }
      break;
    }

    case 'delete': {
      if (!STATE.activeChat) return;
      STATE.messages = STATE.messages.filter(x => x.id !== data.message_id);
      renderMessages();
      updatePinnedBanner();
      break;
    }

    case 'pin_msg': {
      if (STATE.activeChat && STATE.activeChat.id === data.chat_id) {
        STATE.activeChat.pinned_message_id = data.message_id;
        updatePinnedBanner();
      }
      break;
    }

    case 'wallpaper': {
      if (STATE.activeChat && STATE.activeChat.id === data.chat_id) {
        STATE.activeChat.wallpaper = data.wallpaper;
        applyChatWallpaper(STATE.activeChat.wallpaper);
      }
      break;
    }

    case 'presence': {
      loadChats();
      if (STATE.activeChat && STATE.activeChat.type === 'direct' && STATE.activeChat.peer && STATE.activeChat.peer.id === data.user_id) {
        STATE.activeChat.peer.status = data.status;
        document.getElementById('active-chat-subtitle').textContent =
          data.status === 'online' ? '🟢 в сети' : '⚫ не в сети';
      }
      break;
    }
  }
}

// ==================== ЗАГРУЗКА И ОТОБРАЖЕНИЕ СПИСКА ЧАТОВ ====================
async function loadChats() {
  try {
    const res = await fetch('/api/chats', {
      headers: { 'Authorization': 'Bearer ' + STATE.token },
    });
    if (!res.ok) return;
    const data = await res.json();
    STATE.chats = data.chats || [];
    renderChatsList();
  } catch (err) {
    console.error('Ошибка загрузки чатов:', err);
  }
}

function setChatFilter(filter) {
  STATE.chatFilter = filter;
  document.querySelectorAll('.filter-chip').forEach(el => {
    el.classList.toggle('active', el.dataset.filter === filter);
  });
  renderChatsList();
}

function onSidebarSearchInput(query) {
  STATE.sidebarSearchQuery = query.trim().toLowerCase();
  document.getElementById('sidebar-search-clear').style.display =
    STATE.sidebarSearchQuery ? 'block' : 'none';
  renderChatsList();
}

function clearSidebarSearch() {
  document.getElementById('sidebar-search-input').value = '';
  STATE.sidebarSearchQuery = '';
  document.getElementById('sidebar-search-clear').style.display = 'none';
  renderChatsList();
}

function renderChatsList() {
  const container = document.getElementById('chats-list');
  container.innerHTML = '';

  let list = STATE.chats;

  if (STATE.chatFilter !== 'all') {
    list = list.filter(c => {
      if (STATE.chatFilter === 'direct') return c.type === 'direct';
      if (STATE.chatFilter === 'group') return c.type === 'group' || c.type === 'channel';
      if (STATE.chatFilter === 'ai') return c.type === 'ai';
      if (STATE.chatFilter === 'favorites') return c.type === 'favorites';
      return true;
    });
  }

  if (STATE.sidebarSearchQuery) {
    const q = STATE.sidebarSearchQuery;
    list = list.filter(c => (c.title || '').toLowerCase().includes(q));
  }

  if (list.length === 0) {
    container.innerHTML = `
      <div style="padding: 36px 16px; text-align: center; color: var(--text-muted); font-size: 13px;">
        ${STATE.sidebarSearchQuery ? 'Чаты не найдены' : 'Список чатов пуст'}
      </div>
    `;
    return;
  }

  for (const c of list) {
    const el = document.createElement('div');
    el.className = `chat-item ${STATE.activeChat && STATE.activeChat.id === c.id ? 'active' : ''}`;
    el.onclick = () => selectChat(c);

    let avatarHtml = `<div class="chat-item-avatar">`;
    if (c.avatar && c.avatar.startsWith('/uploads/')) {
      avatarHtml += `<div class="chat-item-avatar" style="background-image: url('${c.avatar}')"></div>`;
    } else {
      avatarHtml += `<span>${c.avatar || '💬'}</span>`;
    }
    if (c.type === 'direct' && c.peer && c.peer.status === 'online') {
      avatarHtml += `<span class="status-dot online"></span>`;
    }
    avatarHtml += `</div>`;

    let lastMsgPreview = 'Нет сообщений';
    let lastMsgTime = '';
    if (c.last_message) {
      lastMsgPreview = c.last_message.content || (c.last_message.attachment ? '📎 Файл / Фото' : '');
      if (lastMsgPreview.length > 40) lastMsgPreview = lastMsgPreview.slice(0, 40) + '...';
      lastMsgTime = formatShortTime(c.last_message.created_at);
    }

    let badgesHtml = '';
    if (c.pinned) badgesHtml += `<span class="badge-pinned" title="Закреплён">📌</span>`;
    if (c.muted) badgesHtml += `<span class="badge-muted" title="Уведомления выключены">🔕</span>`;
    if (c.unread && c.unread > 0) badgesHtml += `<span class="badge-unread">${c.unread}</span>`;

    el.innerHTML = `
      ${avatarHtml}
      <div class="chat-item-info">
        <div class="chat-item-header">
          <span class="chat-item-title">${escapeHtml(c.title || 'Чат')}</span>
          <span class="chat-item-time">${lastMsgTime}</span>
        </div>
        <div class="chat-item-preview-row">
          <span class="chat-item-preview">${escapeHtml(lastMsgPreview)}</span>
          <div class="chat-item-badges">${badgesHtml}</div>
        </div>
      </div>
    `;
    container.appendChild(el);
  }
}

// ==================== ВЫБОР И РАБОТА С АКТИВНЫМ ЧАТОМ ====================
async function selectChat(chat) {
  STATE.activeChat = chat;
  document.getElementById('empty-chat-state').style.display = 'none';
  document.getElementById('active-chat-view').style.display = 'flex';
  
  document.querySelector('.app-container').classList.add('chat-active');

  const avEl = document.getElementById('active-chat-avatar');
  setAvatarElement(avEl, chat.avatar, chat.title);
  document.getElementById('active-chat-title').textContent = chat.title || 'Чат';

  let subText = 'в сети';
  if (chat.type === 'direct' && chat.peer) {
    subText = chat.peer.status === 'online' ? '🟢 в сети' : '⚫ не в сети';
  } else if (chat.type === 'ai') {
    subText = '🤖 Интеллектуальный ассистент Orbit AI';
  } else if (chat.type === 'favorites') {
    subText = '⭐ Личное хранилище файлов и заметок';
  } else {
    subText = 'Групповой чат';
  }
  document.getElementById('active-chat-subtitle').textContent = subText;

  // Обои чата (по умолчанию aurora)
  applyChatWallpaper(chat.wallpaper || 'aurora');

  updateChatHeaderButtons();
  await loadMessagesForActiveChat();
  updatePinnedBanner();
  renderChatsList();
  closeChatSearch();
  cancelReplyOrEdit();
}

function updateChatHeaderButtons() {
  if (!STATE.activeChat) return;
  const btnPin = document.getElementById('btn-pin-chat');
  const btnMute = document.getElementById('btn-mute-chat');
  btnPin.innerHTML = `<span>${STATE.activeChat.pinned ? '📌' : '📍'}</span>`;
  btnMute.innerHTML = `<span>${STATE.activeChat.muted ? '🔕' : '🔔'}</span>`;
}

async function loadMessagesForActiveChat() {
  if (!STATE.activeChat) return;
  try {
    const res = await fetch(`/api/chats/${STATE.activeChat.id}/messages?limit=150`, {
      headers: { 'Authorization': 'Bearer ' + STATE.token },
    });
    if (!res.ok) return;
    const data = await res.json();
    STATE.messages = data.messages || [];
    renderMessages();
    scrollToBottom(false);
  } catch (err) {
    console.error('Ошибка загрузки сообщений:', err);
  }
}

// ==================== ОБОИ ЧАТА (АНИМИРОВАННЫЕ ФОНЫ 🌌) ====================
function openWallpaperModal() {
  document.getElementById('modal-wallpaper').style.display = 'flex';
}
function closeWallpaperModal() {
  document.getElementById('modal-wallpaper').style.display = 'none';
}
async function selectChatWallpaper(wp) {
  if (!STATE.activeChat) return;
  try {
    const res = await fetch(`/api/chats/${STATE.activeChat.id}/wallpaper`, {
      method: 'PATCH',
      headers: {
        'Authorization': 'Bearer ' + STATE.token,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ wallpaper: wp })
    });
    if (res.ok) {
      STATE.activeChat.wallpaper = wp;
      applyChatWallpaper(wp);
      closeWallpaperModal();
      showToast('🎨 Обои чата изменены', 'success');
    }
  } catch (err) {
    showToast('Ошибка смены обоев', 'error');
  }
}

function applyChatWallpaper(wp) {
  const bgEl = document.getElementById('chat-wallpaper-bg');
  if (!bgEl) return;
  bgEl.className = `chat-wallpaper-bg wallpaper-${wp || 'aurora'}`;
}

// ==================== ЗАКРЕПЛЁННЫЕ СООБЩЕНИЯ В ЧАТЕ (PINNED BANNER 📌) ====================
function updatePinnedBanner() {
  const banner = document.getElementById('pinned-message-banner');
  if (!STATE.activeChat || !STATE.activeChat.pinned_message_id) {
    banner.style.display = 'none';
    return;
  }
  const pinnedMsg = STATE.messages.find(m => m.id === STATE.activeChat.pinned_message_id);
  if (!pinnedMsg) {
    banner.style.display = 'none';
    return;
  }
  document.getElementById('pinned-msg-title').textContent = `Закреплено (${pinnedMsg.sender_name || 'Пользователь'})`;
  document.getElementById('pinned-msg-preview').textContent = (pinnedMsg.content || '📎 Вложение').slice(0, 55);
  banner.style.display = 'flex';
}

function scrollToPinnedMessage() {
  if (!STATE.activeChat || !STATE.activeChat.pinned_message_id) return;
  scrollToMessage(STATE.activeChat.pinned_message_id);
}

async function unpinCurrentMessage() {
  if (!STATE.activeChat) return;
  try {
    const res = await fetch(`/api/chats/${STATE.activeChat.id}/pin_message`, {
      method: 'POST',
      headers: {
        'Authorization': 'Bearer ' + STATE.token,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ message_id: null })
    });
    if (res.ok) {
      STATE.activeChat.pinned_message_id = null;
      updatePinnedBanner();
      showToast('📌 Сообщение откреплено', 'success');
    }
  } catch (err) {
    showToast('Ошибка открепления', 'error');
  }
}

// ==================== ОТОБРАЖЕНИЕ СООБЩЕНИЙ И MARKDOWN ====================
function renderMessages() {
  const container = document.getElementById('messages-container');
  container.innerHTML = '';

  if (!STATE.messages || STATE.messages.length === 0) {
    container.innerHTML = `
      <div style="padding: 40px; text-align: center; color: var(--text-muted); font-size: 14px;">
        В этом чате пока нет сообщений. Напишите первое сообщение или вызовите AI-помощника! ✨
      </div>
    `;
    return;
  }

  let lastDateStr = '';

  for (let i = 0; i < STATE.messages.length; i++) {
    const m = STATE.messages[i];

    const dateStr = formatHeaderDate(m.created_at);
    if (dateStr !== lastDateStr) {
      lastDateStr = dateStr;
      const dateEl = document.createElement('div');
      dateEl.className = 'date-separator';
      dateEl.textContent = dateStr;
      container.appendChild(dateEl);
    }

    if (m.type === 'system') {
      const sysEl = document.createElement('div');
      sysEl.className = 'system-bubble';
      sysEl.textContent = m.content || 'Системное сообщение';
      container.appendChild(sysEl);
      continue;
    }

    const isMine = m.sender_id === STATE.user.id;
    const isAi = m.type === 'ai';

    const row = document.createElement('div');
    row.className = `message-row ${isMine ? 'my-msg-row' : 'in-msg-row'} ${isAi ? 'ai-msg-row' : ''}`;
    row.dataset.id = m.id;

    // Контекстное меню по правому клику
    row.oncontextmenu = (e) => {
      e.preventDefault();
      openMsgContextMenu(e, m);
    };

    let avatarHtml = '';
    if (!isMine) {
      if (m.sender_avatar && m.sender_avatar.startsWith('/uploads/')) {
        avatarHtml = `<div class="msg-sender-avatar" style="background-image: url('${m.sender_avatar}')" title="${escapeHtml(m.sender_name || '')}"></div>`;
      } else {
        avatarHtml = `<div class="msg-sender-avatar" title="${escapeHtml(m.sender_name || '')}">${m.sender_avatar || '🦊'}</div>`;
      }
    }

    let nameHtml = '';
    if (!isMine && (STATE.activeChat.type === 'group' || STATE.activeChat.type === 'channel' || isAi)) {
      nameHtml = `<span class="msg-sender-name">${escapeHtml(m.sender_name || 'Пользователь')}</span>`;
    }

    let replyHtml = '';
    if (m.reply_to) {
      const replied = STATE.messages.find(x => x.id === m.reply_to);
      const repAuthor = replied ? (replied.sender_name || 'Пользователь') : 'Сообщение';
      const repText = replied ? (replied.content || '📎 Вложение') : 'Удалено';
      replyHtml = `
        <div class="msg-reply-banner" onclick="scrollToMessage(${m.reply_to})">
          <span class="msg-reply-author">${escapeHtml(repAuthor)}</span>
          <span class="msg-reply-snippet">${escapeHtml(repText)}</span>
        </div>
      `;
    }

    let attachHtml = '';
    if (m.attachment) {
      const att = m.attachment;
      if (att.mime && att.mime.startsWith('image/')) {
        attachHtml = `
          <div class="msg-attachment">
            <img class="attachment-img" src="${att.url}" alt="${escapeHtml(att.name)}" onclick="openLightbox('${att.url}', '${escapeHtml(att.name)}')"/>
          </div>
        `;
      } else if (att.mime && att.mime.startsWith('audio/')) {
        attachHtml = `
          <div class="msg-attachment attachment-audio">
            <span style="font-size: 20px;">🎤</span>
            <audio controls src="${att.url}" preload="metadata"></audio>
          </div>
        `;
      } else {
        attachHtml = `
          <div class="msg-attachment">
            <a class="attachment-file" href="${att.url}" target="_blank" download="${escapeHtml(att.name)}">
              <span class="file-icon">📎</span>
              <div class="file-info">
                <span class="file-name">${escapeHtml(att.name)}</span>
                <span class="file-size">${formatFileSize(att.size)}</span>
              </div>
            </a>
          </div>
        `;
      }
    }

    let contentHtml = '';
    if (m.content) {
      contentHtml = `<div class="msg-content">${formatMarkdown(m.content)}</div>`;
    }

    const timeStr = formatShortTime(m.created_at);
    const editedTag = m.edited_at ? `<span class="msg-edited-tag">изм.</span>` : '';
    const checkHtml = isMine ? `<span class="check-icon">✓✓</span>` : '';
    const metaHtml = `
      <div class="msg-meta">
        ${editedTag}
        <span>${timeStr}</span>
        ${checkHtml}
      </div>
    `;

    const reactionsHtml = renderReactionsHTML(m);

    const actionHtml = `
      <div class="msg-action-bar">
        <button class="msg-action-btn" onclick="toggleReaction(${m.id}, '👍', event)" title="Супер">👍</button>
        <button class="msg-action-btn" onclick="toggleReaction(${m.id}, '❤️', event)" title="Любовь">❤️</button>
        <button class="msg-action-btn" onclick="toggleReaction(${m.id}, '🔥', event)" title="Огонь">🔥</button>
        <button class="msg-action-btn" onclick="toggleReaction(${m.id}, '🎉', event)" title="Праздник">🎉</button>
        <button class="msg-action-btn" onclick="replyToMsg(${m.id})" title="Ответить">↩️</button>
        <button class="msg-action-btn" onclick="pinMessageInChat(${m.id})" title="Закрепить">📌</button>
        <button class="msg-action-btn" onclick="copyMessageText(${m.id})" title="Копировать">📋</button>
        <button class="msg-action-btn" onclick="saveToFavorites(${m.id})" title="В Избранное">⭐</button>
        ${isMine && m.content ? `<button class="msg-action-btn" onclick="editMsg(${m.id})" title="Изменить">✏️</button>` : ''}
        ${isMine ? `<button class="msg-action-btn" onclick="deleteMsg(${m.id})" title="Удалить">🗑️</button>` : ''}
      </div>
    `;

    row.innerHTML = `
      ${avatarHtml}
      <div class="message-bubble">
        ${nameHtml}
        ${replyHtml}
        ${attachHtml}
        ${contentHtml}
        ${metaHtml}
        ${reactionsHtml}
      </div>
      ${actionHtml}
    `;

    container.appendChild(row);
  }
}

function renderReactionsHTML(msg) {
  if (!msg.reactions || !msg.reactions.length) return '<div class="msg-reactions"></div>';
  const pills = msg.reactions.map(r => {
    return `<span class="reaction-pill" onclick="toggleReaction(${msg.id}, '${r.emoji}', event)">${r.emoji} ${r.n}</span>`;
  }).join('');
  return `<div class="msg-reactions">${pills}</div>`;
}

function updateMessageReactionsDOM(msg) {
  const row = document.querySelector(`.message-row[data-id="${msg.id}"]`);
  if (!row) return;
  const reactionsContainer = row.querySelector('.msg-reactions');
  if (reactionsContainer) {
    reactionsContainer.outerHTML = renderReactionsHTML(msg);
  }
}

// ==================== КОНТЕКСТНОЕ МЕНЮ (ПРАВЫЙ КЛИК 🖥️) ====================
function openMsgContextMenu(event, msg) {
  STATE.contextMessage = msg;
  const menu = document.getElementById('msg-context-menu');
  
  // Кнопки редактирования и удаления только для собственных сообщений
  const isMine = msg.sender_id === STATE.user.id;
  document.getElementById('ctx-btn-edit').style.display = (isMine && msg.content) ? 'flex' : 'none';
  document.getElementById('ctx-btn-delete').style.display = isMine ? 'flex' : 'none';

  menu.style.display = 'flex';
  
  const x = Math.min(event.clientX, window.innerWidth - 220);
  const y = Math.min(event.clientY, window.innerHeight - 240);
  menu.style.left = x + 'px';
  menu.style.top = y + 'px';
}

function ctxReply() {
  if (STATE.contextMessage) replyToMsg(STATE.contextMessage.id);
  document.getElementById('msg-context-menu').style.display = 'none';
}
function ctxPin() {
  if (STATE.contextMessage) pinMessageInChat(STATE.contextMessage.id);
  document.getElementById('msg-context-menu').style.display = 'none';
}
function ctxCopy() {
  if (STATE.contextMessage) copyMessageText(STATE.contextMessage.id);
  document.getElementById('msg-context-menu').style.display = 'none';
}
function ctxFavorite() {
  if (STATE.contextMessage) saveToFavorites(STATE.contextMessage.id);
  document.getElementById('msg-context-menu').style.display = 'none';
}
function ctxEdit() {
  if (STATE.contextMessage) editMsg(STATE.contextMessage.id);
  document.getElementById('msg-context-menu').style.display = 'none';
}
function ctxDelete() {
  if (STATE.contextMessage) deleteMsg(STATE.contextMessage.id);
  document.getElementById('msg-context-menu').style.display = 'none';
}

// ==================== MARKDOWN ПАРСЕР И ПОДСВЕТКА ====================
function formatMarkdown(text) {
  if (!text) return '';
  let str = escapeHtml(text);

  str = str.replace(/```(\w*)\n([\s\S]*?)```/g, (match, lang, code) => {
    return `<pre><code>${code.trim()}</code><button class="btn-copy-code" onclick="copyRawText(\`${encodeURIComponent(code.trim())}\`)">Копировать</button></pre>`;
  });

  str = str.replace(/`([^`]+)`/g, '<code>$1</code>');
  str = str.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  str = str.replace(/_([^_]+)_/g, '<em>$1</em>');
  str = str.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  str = str.replace(/^&gt;\s*(.*)$/gm, '<blockquote>$1</blockquote>');
  str = str.replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>');

  return str;
}

function copyRawText(encodedText) {
  try {
    const text = decodeURIComponent(encodedText);
    navigator.clipboard.writeText(text);
    showToast('💻 Код скопирован в буфер обмена', 'success');
  } catch (err) {
    showToast('Ошибка копирования', 'error');
  }
}

function copyMessageText(msgId) {
  const msg = STATE.messages.find(x => x.id === msgId);
  if (!msg || !msg.content) {
    showToast('В сообщении нет текста для копирования');
    return;
  }
  navigator.clipboard.writeText(msg.content);
  showToast('📋 Текст сообщения скопирован', 'success');
}

// ==================== РЕАКЦИИ С КОНФЕТТИ И ЧАСТИЦАМИ (НАВОРОТ 🎉) ====================
function toggleReaction(message_id, emoji, event) {
  if (!STATE.activeChat) return;
  sendWs({ type: 'reaction', message_id, emoji });
  playUiSound('react');

  // Взрыв эффектов конфетти/частиц на холсте в точке клика
  if (event) {
    triggerReactionFx(emoji, event.clientX || window.innerWidth / 2, event.clientY || window.innerHeight / 2);
  }
}

async function pinMessageInChat(message_id) {
  if (!STATE.activeChat) return;
  try {
    const res = await fetch(`/api/chats/${STATE.activeChat.id}/pin_message`, {
      method: 'POST',
      headers: {
        'Authorization': 'Bearer ' + STATE.token,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ message_id })
    });
    if (res.ok) {
      STATE.activeChat.pinned_message_id = message_id;
      updatePinnedBanner();
      showToast('📌 Сообщение закреплено', 'success');
    }
  } catch (err) {
    showToast('Ошибка закрепления', 'error');
  }
}

function replyToMsg(message_id) {
  const msg = STATE.messages.find(x => x.id === message_id);
  if (!msg) return;
  STATE.replyToMessage = msg;
  STATE.editingMessage = null;
  document.getElementById('reply-edit-banner').style.display = 'flex';
  document.getElementById('reply-edit-icon').textContent = '↩️';
  document.getElementById('reply-edit-title').textContent = `Ответ на сообщение: ${msg.sender_name || 'Пользователь'}`;
  document.getElementById('reply-edit-preview').textContent = (msg.content || '📎 Вложение').slice(0, 60);
  document.getElementById('msg-input').focus();
}

function editMsg(message_id) {
  const msg = STATE.messages.find(x => x.id === message_id);
  if (!msg || msg.sender_id !== STATE.user.id) return;
  STATE.editingMessage = msg;
  STATE.replyToMessage = null;
  document.getElementById('reply-edit-banner').style.display = 'flex';
  document.getElementById('reply-edit-icon').textContent = '✏️';
  document.getElementById('reply-edit-title').textContent = 'Редактирование сообщения';
  document.getElementById('reply-edit-preview').textContent = msg.content;
  
  const textarea = document.getElementById('msg-input');
  textarea.value = msg.content;
  textarea.focus();
}

function cancelReplyOrEdit() {
  STATE.replyToMessage = null;
  STATE.editingMessage = null;
  document.getElementById('reply-edit-banner').style.display = 'none';
  const textarea = document.getElementById('msg-input');
  if (textarea.value && STATE.editingMessage) {
    textarea.value = '';
  }
}

function deleteMsg(message_id) {
  if (!confirm('Вы уверены, что хотите удалить это сообщение?')) return;
  sendWs({ type: 'delete', message_id });
}

async function saveToFavorites(message_id) {
  try {
    const res = await fetch(`/api/chats/${STATE.activeChat.id}/favorite`, {
      method: 'POST',
      headers: {
        'Authorization': 'Bearer ' + STATE.token,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ message_id })
    });
    if (res.ok) {
      showToast('⭐ Сохранено в Избранное', 'success');
      loadChats();
    }
  } catch (err) {
    showToast('Ошибка сохранения в избранное', 'error');
  }
}

function scrollToMessage(msgId) {
  const row = document.querySelector(`.message-row[data-id="${msgId}"]`);
  if (row) {
    row.scrollIntoView({ behavior: 'smooth', block: 'center' });
    row.style.transition = 'background 0.5s ease';
    row.style.background = 'rgba(82, 136, 193, 0.45)';
    setTimeout(() => { row.style.background = ''; }, 1500);
  }
}

function scrollToBottom(smooth = true) {
  const container = document.getElementById('messages-container');
  if (!container) return;
  container.scrollTo({
    top: container.scrollHeight,
    behavior: smooth ? 'smooth' : 'auto'
  });
}

// ==================== ОТПРАВКА СООБЩЕНИЙ И ФАЙЛОВ ====================
async function handleMessageSubmit(event) {
  event.preventDefault();
  if (!STATE.activeChat) return;

  const textarea = document.getElementById('msg-input');
  const content = textarea.value.trim();

  if (STATE.editingMessage) {
    if (content) {
      sendWs({
        type: 'edit',
        message_id: STATE.editingMessage.id,
        content: content
      });
    }
    cancelReplyOrEdit();
    textarea.value = '';
    return;
  }

  if (!content) return;

  sendWs({
    type: 'message',
    chat_id: STATE.activeChat.id,
    content: content,
    reply_to: STATE.replyToMessage ? STATE.replyToMessage.id : null,
    msg_type: 'text'
  });
  playUiSound('outgoing');

  textarea.value = '';
  textarea.style.height = 'auto';
  cancelReplyOrEdit();
  closeEmojiPicker();
  document.getElementById('ai-commands-popup').style.display = 'none';
  notifyTyping(false);
}

function onMessageInput(textarea) {
  textarea.style.height = 'auto';
  textarea.style.height = Math.min(textarea.scrollHeight, 140) + 'px';

  notifyTyping(true);

  if (STATE.activeChat && STATE.activeChat.type === 'ai') {
    const val = textarea.value.trim();
    if (val.startsWith('/') && val.length < 15) {
      document.getElementById('ai-commands-popup').style.display = 'block';
    } else {
      document.getElementById('ai-commands-popup').style.display = 'none';
    }
  }
}

function onMessageKeyDown(event) {
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault();
    document.getElementById('message-form').dispatchEvent(new Event('submit', { cancelable: true }));
  }
}

function notifyTyping(isTyping) {
  if (!STATE.activeChat) return;
  if (STATE.typingState !== isTyping) {
    STATE.typingState = isTyping;
    sendWs({ type: 'typing', chat_id: STATE.activeChat.id, typing: isTyping });
  }
  clearTimeout(STATE.typingTimeout);
  if (isTyping) {
    STATE.typingTimeout = setTimeout(() => notifyTyping(false), 3000);
  }
}

function showTypingIndicator(name) {
  document.getElementById('typing-text').textContent = `${name} печатает...`;
  document.getElementById('typing-indicator').style.display = 'flex';
}
function hideTypingIndicator() {
  document.getElementById('typing-indicator').style.display = 'none';
}

function insertAiCommand(cmd) {
  const textarea = document.getElementById('msg-input');
  textarea.value = cmd;
  textarea.focus();
  document.getElementById('ai-commands-popup').style.display = 'none';
}

// УМНАЯ ПАНЕЛЬ AI-ПОМОЩНИКА (COPILOT ✨)
function toggleCopilotMenu() {
  const row = document.getElementById('copilot-chips-row');
  row.style.display = row.style.display === 'none' ? 'flex' : 'none';
}
function runCopilotAction(cmd) {
  const textarea = document.getElementById('msg-input');
  textarea.value = cmd;
  textarea.focus();
  document.getElementById('copilot-chips-row').style.display = 'none';
}

function toggleEmojiPicker() {
  const picker = document.getElementById('emoji-picker');
  picker.style.display = picker.style.display === 'none' ? 'block' : 'none';
}
function closeEmojiPicker() {
  document.getElementById('emoji-picker').style.display = 'none';
}
function insertEmoji(emoji) {
  const textarea = document.getElementById('msg-input');
  textarea.value += emoji;
  textarea.focus();
  closeEmojiPicker();
}

// ЗАГРУЗКА ФАЙЛОВ И ФОТО
async function handleFileSelect(event) {
  const file = event.target.files[0];
  if (!file || !STATE.activeChat) return;
  await uploadAndSendFile(file);
  event.target.value = '';
}

async function uploadAndSendFile(file) {
  if (!STATE.activeChat) return;
  if (file.size > 25 * 1024 * 1024) {
    showToast('Размер файла не должен превышать 25 МБ', 'error');
    return;
  }

  showToast(`⏳ Загрузка файла ${file.name}...`);
  const form = new FormData();
  form.append('file', file);

  try {
    const res = await fetch('/api/upload', {
      method: 'POST',
      headers: { 'Authorization': 'Bearer ' + STATE.token },
      body: form,
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || 'Ошибка загрузки', 'error');
      return;
    }

    sendWs({
      type: 'message',
      chat_id: STATE.activeChat.id,
      content: '',
      attachment: data,
      msg_type: file.type.startsWith('image/') ? 'image' : (file.type.startsWith('audio/') ? 'audio' : 'file'),
    });
    playUiSound('outgoing');
    showToast('📎 Файл успешно отправлен', 'success');
  } catch (err) {
    showToast('Ошибка передачи файла', 'error');
  }
}

// ==================== ГОЛОСОВЫЕ СООБЩЕНИЯ + ЖИВОЙ ВИЗУАЛИЗАТОР ВОЛНЫ (НАВОРОТ 🎤) ====================
async function toggleVoiceRecording() {
  if (STATE.isRecording) {
    cancelVoiceRecord();
    return;
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    STATE.audioChunks = [];
    STATE.mediaRecorder = new MediaRecorder(stream);

    // Подключаем Web Audio API для ЖИВОГО рисования волны речи!
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (AudioCtx) {
      STATE.audioContext = new AudioCtx();
      const source = STATE.audioContext.createMediaStreamSource(stream);
      STATE.analyserNode = STATE.audioContext.createAnalyser();
      STATE.analyserNode.fftSize = 64;
      source.connect(STATE.analyserNode);
      startLiveWaveAnimation();
    }

    STATE.mediaRecorder.ondataavailable = (event) => {
      if (event.data.size > 0) {
        STATE.audioChunks.push(event.data);
      }
    };

    STATE.mediaRecorder.start();
    STATE.isRecording = true;
    STATE.recordingSeconds = 0;

    document.getElementById('voice-recording-bar').style.display = 'flex';
    document.getElementById('voice-rec-timer').textContent = '00:00';
    document.getElementById('btn-voice-record').style.color = 'var(--danger-color)';
    playUiSound('beep');

    STATE.recordingTimer = setInterval(() => {
      STATE.recordingSeconds++;
      const mins = Math.floor(STATE.recordingSeconds / 60).toString().padStart(2, '0');
      const secs = (STATE.recordingSeconds % 60).toString().padStart(2, '0');
      document.getElementById('voice-rec-timer').textContent = `${mins}:${secs}`;
    }, 1000);

  } catch (err) {
    showToast('🎤 Доступ к микрофону заблокирован или недоступен', 'error');
  }
}

function startLiveWaveAnimation() {
  const canvas = document.getElementById('voice-wave-canvas');
  if (!canvas || !STATE.analyserNode) return;
  const ctx = canvas.getContext('2d');
  const bufferLength = STATE.analyserNode.frequencyBinCount;
  const dataArray = new Uint8Array(bufferLength);

  function draw() {
    STATE.waveAnimFrame = requestAnimationFrame(draw);
    STATE.analyserNode.getByteFrequencyData(dataArray);

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const barWidth = (canvas.width / bufferLength) * 2;
    let x = 0;

    for (let i = 0; i < bufferLength; i++) {
      const barHeight = (dataArray[i] / 255) * canvas.height;
      ctx.fillStyle = `rgb(239, 68, ${68 + Math.floor((dataArray[i] / 255) * 120)})`;
      ctx.fillRect(x, canvas.height - barHeight, barWidth - 1, barHeight);
      x += barWidth;
    }
  }

  draw();
}

function cancelVoiceRecord() {
  if (!STATE.isRecording) return;
  clearInterval(STATE.recordingTimer);
  if (STATE.waveAnimFrame) cancelAnimationFrame(STATE.waveAnimFrame);

  if (STATE.mediaRecorder) {
    STATE.mediaRecorder.stream.getTracks().forEach(t => t.stop());
    STATE.mediaRecorder.stop();
  }
  if (STATE.audioContext) {
    STATE.audioContext.close();
    STATE.audioContext = null;
  }
  STATE.isRecording = false;
  document.getElementById('voice-recording-bar').style.display = 'none';
  document.getElementById('btn-voice-record').style.color = '';
}

async function stopAndSendVoiceRecord() {
  if (!STATE.isRecording || !STATE.mediaRecorder) return;
  clearInterval(STATE.recordingTimer);
  if (STATE.waveAnimFrame) cancelAnimationFrame(STATE.waveAnimFrame);

  STATE.mediaRecorder.onstop = async () => {
    const audioBlob = new Blob(STATE.audioChunks, { type: 'audio/webm' });
    const file = new File([audioBlob], `voice_${Date.now()}.webm`, { type: 'audio/webm' });
    STATE.mediaRecorder.stream.getTracks().forEach(t => t.stop());
    if (STATE.audioContext) {
      STATE.audioContext.close();
      STATE.audioContext = null;
    }
    
    document.getElementById('voice-recording-bar').style.display = 'none';
    document.getElementById('btn-voice-record').style.color = '';
    STATE.isRecording = false;

    await uploadAndSendFile(file);
  };

  STATE.mediaRecorder.stop();
}

// ==================== ПОИСК ПО СООБЩЕНИЯМ В ЧАТЕ ====================
function toggleChatSearch() {
  const bar = document.getElementById('chat-search-bar');
  const isShown = bar.style.display !== 'none';
  bar.style.display = isShown ? 'none' : 'flex';
  if (!isShown) {
    document.getElementById('chat-search-input').focus();
  }
}

function closeChatSearch() {
  document.getElementById('chat-search-bar').style.display = 'none';
  document.getElementById('chat-search-input').value = '';
  document.getElementById('chat-search-count').textContent = '';
  STATE.chatSearchQuery = '';
  loadMessagesForActiveChat();
}

async function searchInCurrentChat(query) {
  const q = query.trim();
  if (!q) {
    loadMessagesForActiveChat();
    document.getElementById('chat-search-count').textContent = '';
    return;
  }
  try {
    const res = await fetch(`/api/chats/${STATE.activeChat.id}/search?q=${encodeURIComponent(q)}`, {
      headers: { 'Authorization': 'Bearer ' + STATE.token }
    });
    if (!res.ok) return;
    const data = await res.json();
    STATE.messages = data.messages || [];
    renderMessages();
    document.getElementById('chat-search-count').textContent = `Найдено: ${STATE.messages.length}`;
  } catch (err) {
    console.error('Ошибка поиска в чате:', err);
  }
}

// ==================== НАСТРОЙКИ ЧАТА (PIN, MUTE, DRAWER) ====================
async function toggleChatPinned() {
  if (!STATE.activeChat) return;
  const newPinned = !STATE.activeChat.pinned;
  try {
    const res = await fetch(`/api/chats/${STATE.activeChat.id}/membership`, {
      method: 'PATCH',
      headers: {
        'Authorization': 'Bearer ' + STATE.token,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ pinned: newPinned })
    });
    if (res.ok) {
      STATE.activeChat.pinned = newPinned;
      updateChatHeaderButtons();
      loadChats();
      showToast(newPinned ? '📌 Чат закреплён в списке' : '📍 Чат откреплён', 'success');
    }
  } catch (err) {
    showToast('Ошибка изменения статуса', 'error');
  }
}

async function toggleChatMuted() {
  if (!STATE.activeChat) return;
  const newMuted = !STATE.activeChat.muted;
  try {
    const res = await fetch(`/api/chats/${STATE.activeChat.id}/membership`, {
      method: 'PATCH',
      headers: {
        'Authorization': 'Bearer ' + STATE.token,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ muted: newMuted })
    });
    if (res.ok) {
      STATE.activeChat.muted = newMuted;
      updateChatHeaderButtons();
      loadChats();
      showToast(newMuted ? '🔕 Уведомления выключены' : '🔔 Уведомления включены', 'success');
    }
  } catch (err) {
    showToast('Ошибка изменения статуса', 'error');
  }
}

// ВЫДВИЖНАЯ ПАНЕЛЬ ИНФОРМАЦИИ (DRAWER)
async function toggleInfoDrawer() {
  if (!STATE.activeChat) return;
  const drawer = document.getElementById('info-drawer');
  const isShown = drawer.style.display !== 'none';
  drawer.style.display = isShown ? 'none' : 'flex';

  if (!isShown) {
    const avEl = document.getElementById('drawer-avatar');
    setAvatarElement(avEl, STATE.activeChat.avatar, STATE.activeChat.title);
    document.getElementById('drawer-title').textContent = STATE.activeChat.title || 'Чат';
    document.getElementById('drawer-description').textContent = STATE.activeChat.description || 'Нет описания';

    await loadDrawerMembers();
    await loadDrawerMedia();
  }
}

function switchDrawerTab(tab) {
  document.getElementById('drawer-tab-members-btn').classList.toggle('active', tab === 'members');
  document.getElementById('drawer-tab-media-btn').classList.toggle('active', tab === 'media');
  document.getElementById('drawer-tab-members').style.display = tab === 'members' ? 'block' : 'none';
  document.getElementById('drawer-tab-media').style.display = tab === 'media' ? 'block' : 'none';
}

async function loadDrawerMembers() {
  const container = document.getElementById('drawer-members-list');
  container.innerHTML = '<div style="font-size:13px; color:var(--text-muted);">Загрузка...</div>';

  try {
    const res = await fetch(`/api/chats/${STATE.activeChat.id}/members`, {
      headers: { 'Authorization': 'Bearer ' + STATE.token }
    });
    if (!res.ok) {
      container.innerHTML = '<div style="font-size:13px; color:var(--text-muted);">Невозможно загрузить участников</div>';
      return;
    }
    const data = await res.json();
    const members = data.members || [];
    container.innerHTML = '';
    
    for (const m of members) {
      const el = document.createElement('div');
      el.className = 'drawer-member-item';
      let avHtml = `<div class="user-avatar" style="width:36px; height:36px; font-size:18px;">${m.avatar || '🦊'}</div>`;
      if (m.avatar && m.avatar.startsWith('/uploads/')) {
        avHtml = `<div class="user-avatar img-av" style="width:36px; height:36px; background-image:url('${m.avatar}')"></div>`;
      }
      el.innerHTML = `
        <div class="avatar-wrapper">
          ${avHtml}
          <div class="avatar-aura ${m.frame && m.frame !== 'none' ? 'aura-' + m.frame : ''}"></div>
        </div>
        <div style="flex:1; min-width:0;">
          <div style="font-size:14px; font-weight:600;">${escapeHtml(m.display_name || m.username)}</div>
          <div style="font-size:12px; color:var(--text-muted);">@${escapeHtml(m.username)}</div>
        </div>
        <span class="member-role-badge">${m.role || 'member'}</span>
      `;
      container.appendChild(el);
    }
  } catch (err) {
    container.innerHTML = '';
  }
}

async function loadDrawerMedia() {
  const container = document.getElementById('drawer-media-grid');
  container.innerHTML = '<div style="font-size:13px; color:var(--text-muted);">Загрузка медиа...</div>';

  try {
    const res = await fetch(`/api/chats/${STATE.activeChat.id}/media`, {
      headers: { 'Authorization': 'Bearer ' + STATE.token }
    });
    if (!res.ok) return;
    const data = await res.json();
    const msgs = data.messages || [];
    container.innerHTML = '';

    const imgs = msgs.filter(m => m.attachment && m.attachment.mime && m.attachment.mime.startsWith('image/'));
    if (!imgs.length) {
      container.innerHTML = '<div style="font-size:13px; color:var(--text-muted); grid-column:span 3;">Медиафайлов нет</div>';
      return;
    }

    for (const m of imgs) {
      const el = document.createElement('div');
      el.className = 'drawer-media-item';
      el.innerHTML = `<img src="${m.attachment.url}" alt="media" onclick="openLightbox('${m.attachment.url}', '${escapeHtml(m.attachment.name)}')"/>`;
      container.appendChild(el);
    }
  } catch (err) {
    container.innerHTML = '';
  }
}

// ==================== БЫСТРЫЕ ПЕРЕХОДЫ ====================
function jumpToAiChat() {
  const aiChat = STATE.chats.find(c => c.type === 'ai');
  if (aiChat) {
    selectChat(aiChat);
  } else {
    showToast('Чат с Orbit AI загружается...');
  }
}

function jumpToFavoritesChat() {
  const favChat = STATE.chats.find(c => c.type === 'favorites');
  if (favChat) {
    selectChat(favChat);
  } else {
    showToast('Чат Избранного загружается...');
  }
}

// ==================== МОДАЛЬНОЕ ОКНО: НОВЫЙ ЧАТ / ГРУППА ====================
function openNewChatModal() {
  document.getElementById('modal-new-chat').style.display = 'flex';
  switchNewChatTab('direct');
  searchUsersForDirect('');
}
function closeNewChatModal() {
  document.getElementById('modal-new-chat').style.display = 'none';
}
function switchNewChatTab(tab) {
  document.getElementById('tab-new-direct').classList.toggle('active', tab === 'direct');
  document.getElementById('tab-new-group').classList.toggle('active', tab === 'group');
  document.getElementById('pane-new-direct').style.display = tab === 'direct' ? 'block' : 'none';
  document.getElementById('pane-new-group').style.display = tab === 'group' ? 'block' : 'none';
  if (tab === 'group') {
    renderGroupMembersChecklist();
  }
}

async function searchUsersForDirect(query) {
  const container = document.getElementById('new-chat-users-list');
  container.innerHTML = '<div style="color:var(--text-muted); font-size:13px;">Загрузка...</div>';
  try {
    const res = await fetch(`/api/users/search?q=${encodeURIComponent(query)}`, {
      headers: { 'Authorization': 'Bearer ' + STATE.token }
    });
    if (!res.ok) return;
    const data = await res.json();
    const users = data.users || [];
    container.innerHTML = '';

    if (!users.length) {
      container.innerHTML = '<div style="color:var(--text-muted); font-size:13px;">Пользователи не найдены</div>';
      return;
    }

    for (const u of users) {
      const el = document.createElement('div');
      el.className = 'user-select-row';
      el.onclick = () => startDirectChatWith(u.id);

      let avHtml = `<div class="user-avatar" style="width:36px; height:36px; font-size:18px;">${u.avatar || '🦊'}</div>`;
      if (u.avatar && u.avatar.startsWith('/uploads/')) {
        avHtml = `<div class="user-avatar img-av" style="width:36px; height:36px; background-image:url('${u.avatar}')"></div>`;
      }
      el.innerHTML = `
        <div style="display:flex; align-items:center; gap:10px;">
          <div class="avatar-wrapper">
            ${avHtml}
            <div class="avatar-aura ${u.frame && u.frame !== 'none' ? 'aura-' + u.frame : ''}"></div>
          </div>
          <div>
            <div style="font-size:14px; font-weight:600;">${escapeHtml(u.display_name || u.username)}</div>
            <div style="font-size:12px; color:var(--text-muted);">@${escapeHtml(u.username)}</div>
          </div>
        </div>
        <button type="button" class="btn-secondary">Написать</button>
      `;
      container.appendChild(el);
    }
  } catch (err) {
    container.innerHTML = '';
  }
}

async function startDirectChatWith(userId) {
  try {
    const res = await fetch('/api/chats/direct', {
      method: 'POST',
      headers: {
        'Authorization': 'Bearer ' + STATE.token,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ user_id: userId })
    });
    if (!res.ok) return;
    const data = await res.json();
    closeNewChatModal();
    await loadChats();
    const created = STATE.chats.find(c => c.id === data.chat_id);
    if (created) selectChat(created);
  } catch (err) {
    showToast('Ошибка создания чата', 'error');
  }
}

let selectedGroupEmoji = '👥';
function selectGroupEmoji(emoji) {
  selectedGroupEmoji = emoji;
  document.querySelectorAll('.btn-emoji-av').forEach(el => {
    el.classList.toggle('active', el.textContent === emoji);
  });
}

async function renderGroupMembersChecklist() {
  const container = document.getElementById('new-group-users-list');
  container.innerHTML = '';
  try {
    const res = await fetch('/api/users/search?q=', {
      headers: { 'Authorization': 'Bearer ' + STATE.token }
    });
    if (!res.ok) return;
    const data = await res.json();
    const users = data.users || [];

    for (const u of users) {
      const el = document.createElement('label');
      el.style.display = 'flex';
      el.style.alignItems = 'center';
      el.style.gap = '10px';
      el.style.padding = '6px';
      el.style.cursor = 'pointer';
      el.innerHTML = `
        <input type="checkbox" class="group-member-checkbox" value="${u.id}" />
        <span style="font-size:14px;">${escapeHtml(u.display_name || u.username)} (@${escapeHtml(u.username)})</span>
      `;
      container.appendChild(el);
    }
  } catch (err) {
    console.warn(err);
  }
}

async function handleCreateGroupSubmit(event) {
  event.preventDefault();
  const type = document.getElementById('new-group-type').value;
  const title = document.getElementById('new-group-title').value.trim();
  const description = document.getElementById('new-group-desc').value.trim();

  const member_ids = Array.from(document.querySelectorAll('.group-member-checkbox:checked'))
    .map(el => +el.value);

  try {
    const res = await fetch('/api/chats/group', {
      method: 'POST',
      headers: {
        'Authorization': 'Bearer ' + STATE.token,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        title,
        type,
        description,
        avatar: selectedGroupEmoji,
        member_ids
      })
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || 'Ошибка создания группы', 'error');
      return;
    }
    closeNewChatModal();
    await loadChats();
    const created = STATE.chats.find(c => c.id === data.chat_id);
    if (created) selectChat(created);
    showToast(`👥 Чат «${title}» успешно создан`, 'success');
  } catch (err) {
    showToast('Сетевая ошибка при создании группы', 'error');
  }
}

// ==================== РЕДАКТИРОВАНИЕ ПРОФИЛЯ И РАМКИ АВАТАРА (АУРЫ ✨) ====================
function openEditProfileModal() {
  if (!STATE.user) return;
  document.getElementById('modal-edit-profile').style.display = 'flex';
  document.getElementById('edit-profile-name').value = STATE.user.display_name || STATE.user.username;
  document.getElementById('edit-profile-bio').value = STATE.user.bio || '';
  const avEl = document.getElementById('edit-profile-current-av');
  setAvatarElement(avEl, STATE.user.avatar, STATE.user.display_name);
  updateAvatarAuraElement(document.getElementById('edit-profile-aura-preview'), STATE.user.frame);

  document.querySelectorAll('.aura-btn').forEach(el => {
    el.classList.toggle('active', el.dataset.frame === (STATE.user.frame || 'none'));
  });
}
function closeEditProfileModal() {
  document.getElementById('modal-edit-profile').style.display = 'none';
}

async function selectProfileFrame(frame) {
  try {
    const res = await fetch('/api/me', {
      method: 'PATCH',
      headers: {
        'Authorization': 'Bearer ' + STATE.token,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ frame })
    });
    if (res.ok) {
      const data = await res.json();
      STATE.user = data.user;
      localStorage.setItem('orbit_user', JSON.stringify(STATE.user));
      updateProfileUI();
      updateAvatarAuraElement(document.getElementById('edit-profile-aura-preview'), STATE.user.frame);
      document.querySelectorAll('.aura-btn').forEach(el => {
        el.classList.toggle('active', el.dataset.frame === frame);
      });
      showToast('✨ Рамка аватара сохранена', 'success');
    }
  } catch (err) {
    showToast('Ошибка сохранения рамки', 'error');
  }
}

async function handleEditProfileSubmit(event) {
  event.preventDefault();
  const displayName = document.getElementById('edit-profile-name').value.trim();
  const bio = document.getElementById('edit-profile-bio').value.trim();

  try {
    const res = await fetch('/api/me', {
      method: 'PATCH',
      headers: {
        'Authorization': 'Bearer ' + STATE.token,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ display_name: displayName, bio })
    });
    const data = await res.json();
    if (!res.ok) {
      showToast('Ошибка сохранения профиля', 'error');
      return;
    }
    STATE.user = data.user;
    localStorage.setItem('orbit_user', JSON.stringify(STATE.user));
    updateProfileUI();
    closeEditProfileModal();
    showToast('✨ Профиль обновлён', 'success');
  } catch (err) {
    showToast('Сетевая ошибка', 'error');
  }
}

async function setProfileAvatarEmoji(emoji) {
  try {
    const res = await fetch('/api/me', {
      method: 'PATCH',
      headers: {
        'Authorization': 'Bearer ' + STATE.token,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ avatar: emoji })
    });
    if (res.ok) {
      const data = await res.json();
      STATE.user = data.user;
      localStorage.setItem('orbit_user', JSON.stringify(STATE.user));
      updateProfileUI();
      const avEl = document.getElementById('edit-profile-current-av');
      setAvatarElement(avEl, STATE.user.avatar, STATE.user.display_name);
      showToast('Аватар обновлён', 'success');
    }
  } catch (err) {
    showToast('Ошибка обновления аватара', 'error');
  }
}

async function handleAvatarFileSelect(event) {
  const file = event.target.files[0];
  if (!file) return;
  const form = new FormData();
  form.append('file', file);
  try {
    const res = await fetch('/api/me/avatar', {
      method: 'POST',
      headers: { 'Authorization': 'Bearer ' + STATE.token },
      body: form
    });
    if (res.ok) {
      const data = await res.json();
      STATE.user = data.user;
      localStorage.setItem('orbit_user', JSON.stringify(STATE.user));
      updateProfileUI();
      const avEl = document.getElementById('edit-profile-current-av');
      setAvatarElement(avEl, STATE.user.avatar, STATE.user.display_name);
      showToast('🖼️ Фото профиля обновлено', 'success');
    }
  } catch (err) {
    showToast('Ошибка загрузки фото', 'error');
  }
}

// ==================== ТЕМЫ ОФОРМЛЕНИЯ ====================
function toggleTheme() {
  const themes = [
    'theme-telegram-dark',
    'theme-telegram-classic',
    'theme-emerald-night',
    'theme-cyberpunk'
  ];
  const idx = themes.indexOf(STATE.theme);
  const next = themes[(idx + 1) % themes.length];
  STATE.theme = next;
  document.body.className = next;
  localStorage.setItem('orbit_theme', next);
  updateThemeIcon();
  showToast(`🎨 Тема: ${formatThemeName(next)}`);
}

function updateThemeIcon() {
  const el = document.getElementById('theme-icon');
  if (!el) return;
  if (STATE.theme === 'theme-telegram-dark') el.textContent = '🌙';
  else if (STATE.theme === 'theme-telegram-classic') el.textContent = '☀️';
  else if (STATE.theme === 'theme-emerald-night') el.textContent = '🌲';
  else el.textContent = '⚡';
}

function formatThemeName(theme) {
  if (theme === 'theme-telegram-dark') return 'Telegram Тёмная (Glass)';
  if (theme === 'theme-telegram-classic') return 'Telegram Светлая';
  if (theme === 'theme-emerald-night') return 'Изумрудная ночь';
  return 'Киберпанк (Neon)';
}

// ==================== ЛАЙТБОКС (ПРОСМОТР КАРТИНОК) ====================
function openLightbox(url, caption) {
  document.getElementById('lightbox-image').src = url;
  document.getElementById('lightbox-caption').textContent = caption || '';
  document.getElementById('modal-lightbox').style.display = 'flex';
}
function closeLightbox() {
  document.getElementById('modal-lightbox').style.display = 'none';
  document.getElementById('lightbox-image').src = '';
}

// ==================== УВЕДОМЛЕНИЯ (TOASTS) И ЗВУКИ (SYNTH) ====================
function showToast(text, type = 'info') {
  const container = document.getElementById('toast-container');
  if (!container) return;
  const el = document.createElement('div');
  el.className = `toast-item ${type}`;
  el.textContent = text;
  container.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.3s ease';
    setTimeout(() => el.remove(), 300);
  }, 4000);
}

function toggleUiSound() {
  STATE.soundEnabled = !STATE.soundEnabled;
  localStorage.setItem('orbit_sound', STATE.soundEnabled ? 'true' : 'false');
  updateSoundIcon();
  showToast(STATE.soundEnabled ? '🔊 Звуковые эффекты включены' : '🔇 Звуки выключены');
  if (STATE.soundEnabled) {
    playUiSound('react');
  }
}

function updateSoundIcon() {
  const btn = document.getElementById('sound-toggle-btn');
  if (btn) btn.innerHTML = `<span>${STATE.soundEnabled ? '🔊' : '🔇'}</span>`;
}

function playUiSound(type = 'incoming') {
  if (!STATE.soundEnabled) return;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    if (type === 'incoming') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(659.25, now); // E5
      osc.frequency.setValueAtTime(880.00, now + 0.12); // A5
      gain.gain.setValueAtTime(0.2, now);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.35);
    } else if (type === 'outgoing') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(500, now);
      osc.frequency.exponentialRampToValueAtTime(800, now + 0.08);
      gain.gain.setValueAtTime(0.15, now);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.1);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.1);
    } else if (type === 'react') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(1200, now);
      osc.frequency.setValueAtTime(1600, now + 0.05);
      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.2);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.2);
    } else if (type === 'beep') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(440, now);
      gain.gain.setValueAtTime(0.1, now);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.1);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.1);
    }
  } catch (err) {
    // Автовоспроизведение звуков может быть ограничено браузером
  }
}

// ==================== ЭФФЕКТЫ ЧАСТИЦ НА ХОЛСТЕ (КОНФЕТТИ 🎉) ====================
function initFxCanvas() {
  const canvas = document.getElementById('fx-canvas');
  if (!canvas) return;
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;

  window.addEventListener('resize', () => {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
  });
}

function triggerReactionFx(emoji, x, y) {
  const canvas = document.getElementById('fx-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');

  const count = 20;
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 2 + Math.random() * 6;
    STATE.fxParticles.push({
      x: x,
      y: y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 2,
      emoji: emoji,
      size: 16 + Math.random() * 12,
      opacity: 1,
      gravity: 0.18
    });
  }

  if (!STATE.fxAnimFrame) {
    animateFx();
  }
}

function animateFx() {
  const canvas = document.getElementById('fx-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  for (let i = STATE.fxParticles.length - 1; i >= 0; i--) {
    const p = STATE.fxParticles[i];
    p.x += p.vx;
    p.y += p.vy;
    p.vy += p.gravity;
    p.opacity -= 0.022;

    if (p.opacity <= 0) {
      STATE.fxParticles.splice(i, 1);
      continue;
    }

    ctx.save();
    ctx.globalAlpha = Math.max(0, p.opacity);
    ctx.font = `${p.size}px sans-serif`;
    ctx.fillText(p.emoji, p.x, p.y);
    ctx.restore();
  }

  if (STATE.fxParticles.length > 0) {
    STATE.fxAnimFrame = requestAnimationFrame(animateFx);
  } else {
    STATE.fxAnimFrame = null;
  }
}

// ==================== DRAG AND DROP ДЛЯ ФАЙЛОВ ====================
function initDragAndDrop() {
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', async (e) => {
    e.preventDefault();
    if (!STATE.activeChat) return;
    const files = e.dataTransfer.files;
    if (files && files.length > 0) {
      await uploadAndSendFile(files[0]);
    }
  });
}

// ==================== ГОРЯЧИЕ КЛАВИШИ ====================
function setupKeyboardShortcuts() {
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeLightbox();
      closeNewChatModal();
      closeEditProfileModal();
      closeWallpaperModal();
      closeChatSearch();
      closeEmojiPicker();
      const menu = document.getElementById('msg-context-menu');
      if (menu) menu.style.display = 'none';
      if (document.querySelector('.app-container.chat-active')) {
        document.querySelector('.app-container').classList.remove('chat-active');
      }
    }
  });
}

function backToSidebar(event) {
  if (event) event.stopPropagation();
  document.querySelector('.app-container').classList.remove('chat-active');
}

// ==================== ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ ФОРМАТИРОВАНИЯ ====================
function formatShortTime(ms) {
  if (!ms) return '';
  const d = new Date(ms);
  return d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
}

function formatHeaderDate(ms) {
  if (!ms) return '';
  const d = new Date(ms);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return 'Сегодня';
  const yesterday = new Date(now.setDate(now.getDate() - 1));
  if (d.toDateString() === yesterday.toDateString()) return 'Вчера';
  return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
}

function formatFileSize(bytes) {
  if (!bytes) return '';
  if (bytes < 1024) return bytes + ' Б';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' КБ';
  return (bytes / (1024 * 1024)).toFixed(1) + ' МБ';
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}
