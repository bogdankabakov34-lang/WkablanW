// Глобальные переменные
let currentUser = null;
let currentCommunityPosts = [];
let currentChatUserId = null;

// Элементы DOM
const authPanel = document.getElementById('authPanel');
const mainApp = document.getElementById('mainApp');
const loginTab = document.getElementById('loginTab');
const registerTab = document.getElementById('registerTab');
const loginForm = document.getElementById('loginForm');
const registerForm = document.getElementById('registerForm');
const loginError = document.getElementById('loginError');
const regError = document.getElementById('regError');
const logoutBtn = document.getElementById('logoutBtn');
const postContent = document.getElementById('postContent');
const publishPostBtn = document.getElementById('publishPostBtn');
const postsList = document.getElementById('postsList');
const profileNameSpan = document.getElementById('profileName');
const profileUsernameSpan = document.getElementById('profileUsername');
const profileAvatar = document.getElementById('profileAvatar');
const userFullname = document.getElementById('userFullname');
const userAvatarSmall = document.getElementById('userAvatarSmall');
const postsCountSpan = document.getElementById('postsCount');
const followersCountSpan = document.getElementById('followersCount');
const followingCountSpan = document.getElementById('followingCount');
const searchUserInput = document.getElementById('searchUser');
const searchResultsDiv = document.getElementById('searchResults');
const communitiesContainer = document.getElementById('communitiesContainer');
const createCommunityBtn = document.getElementById('createCommunityBtn');
const communityName = document.getElementById('communityName');
const communityDesc = document.getElementById('communityDesc');
const dialogsListEl = document.getElementById('dialogsList');
const chatMessagesDiv = document.getElementById('chatMessages');
const chatForm = document.getElementById('chatForm');
const messageInput = document.getElementById('messageInput');
const sendMessageBtn = document.getElementById('sendMessageBtn');

// Переключение вкладок
document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        const tab = btn.dataset.tab;
        document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        document.getElementById('feedView').style.display = tab === 'feed' ? 'block' : 'none';
        document.getElementById('communitiesView').style.display = tab === 'communities' ? 'block' : 'none';
        document.getElementById('messagesView').style.display = tab === 'messages' ? 'block' : 'none';
        if (tab === 'communities') loadCommunities();
        if (tab === 'messages') loadDialogs();
    });
});

// Регистрация и логин
loginTab.addEventListener('click', () => {
    loginTab.classList.add('active');
    registerTab.classList.remove('active');
    loginForm.style.display = 'block';
    registerForm.style.display = 'none';
});
registerTab.addEventListener('click', () => {
    registerTab.classList.add('active');
    loginTab.classList.remove('active');
    loginForm.style.display = 'none';
    registerForm.style.display = 'block';
});

registerForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fullname = document.getElementById('regFullname').value;
    const username = document.getElementById('regUsername').value;
    const email = document.getElementById('regEmail').value;
    const password = document.getElementById('regPassword').value;
    try {
        const res = await fetch('/api/register', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ fullname, username, email, password })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        alert('Регистрация успешна! Войдите.');
        loginTab.click();
        registerForm.reset();
    } catch (err) { regError.innerText = err.message; }
});

loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const login = document.getElementById('loginUsername').value;
    const password = document.getElementById('loginPassword').value;
    try {
        const res = await fetch('/api/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ login, password })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        currentUser = data;
        await loadApp();
    } catch (err) { loginError.innerText = err.message; }
});

logoutBtn.addEventListener('click', async () => {
    await fetch('/api/logout', { method: 'POST' });
    authPanel.style.display = 'flex';
    mainApp.style.display = 'none';
    currentUser = null;
});

async function loadApp() {
    const meRes = await fetch('/api/me');
    if (!meRes.ok) throw new Error('Сессия истекла');
    currentUser = await meRes.json();
    authPanel.style.display = 'none';
    mainApp.style.display = 'block';
    userFullname.innerText = currentUser.fullname;
    userAvatarSmall.src = currentUser.avatar || '/default-avatar.png';
    await loadProfile(currentUser.id);
    await loadFeed();
    await loadSearchResults('');
    document.querySelector('.tab-btn[data-tab="feed"]').click(); // показать ленту
}

async function loadProfile(userId) {
    const res = await fetch(`/api/profile/${userId}`);
    const profile = await res.json();
    profileNameSpan.innerText = profile.fullname;
    profileUsernameSpan.innerText = profile.username;
    profileAvatar.src = profile.avatar || '/default-avatar.png';
    postsCountSpan.innerText = profile.posts_count;
    followersCountSpan.innerText = profile.followers;
    followingCountSpan.innerText = profile.following;
}

async function loadFeed() {
    const res = await fetch('/api/posts');
    const posts = await res.json();
    postsList.innerHTML = '';
    for (const post of posts) {
        const postDiv = document.createElement('div');
        postDiv.className = 'card post-card';
        postDiv.dataset.id = post.id;
        const date = new Date(post.created_at).toLocaleString();
        const likeClass = post.liked_by_me ? 'liked' : '';
        const likeIcon = post.liked_by_me ? 'fas fa-heart' : 'far fa-heart';
        postDiv.innerHTML = `
            <div class="post-header">
                <img class="post-avatar" src="${post.avatar || '/default-avatar.png'}">
                <div>
                    <div class="post-author">${escapeHtml(post.fullname)} (@${escapeHtml(post.username)})</div>
                    <div class="post-time">${date}</div>
                </div>
            </div>
            <div class="post-content">${escapeHtml(post.content)}</div>
            <div class="post-actions">
                <button class="action-btn like-btn" data-id="${post.id}">
                    <i class="${likeIcon}"></i> <span>${post.likes_count}</span>
                </button>
                <button class="action-btn comment-toggle" data-id="${post.id}">
                    <i class="far fa-comment"></i> <span>${post.comments_count}</span>
                </button>
            </div>
            <div class="comments-section" id="comments-${post.id}">
                ${post.comments.map(c => `
                    <div class="comment-item">
                        <img class="comment-avatar" src="${c.avatar || '/default-avatar.png'}">
                        <div class="comment-text"><b>${escapeHtml(c.username)}</b> ${escapeHtml(c.content)}</div>
                    </div>
                `).join('')}
                <form class="comment-form" data-id="${post.id}">
                    <input type="text" placeholder="Написать комментарий..." class="comment-input" required>
                    <button type="submit" class="comment-submit"><i class="fas fa-paper-plane"></i></button>
                </form>
            </div>
        `;
        postsList.appendChild(postDiv);
    }
    attachPostEvents();
}

function escapeHtml(str) {
    if (!str) return '';
    return str.replace(/[&<>]/g, m => m === '&' ? '&amp;' : (m === '<' ? '&lt;' : '&gt;'));
}

function attachPostEvents() {
    document.querySelectorAll('.like-btn').forEach(btn => {
        btn.removeEventListener('click', likeHandler);
        btn.addEventListener('click', likeHandler);
    });
    document.querySelectorAll('.comment-form').forEach(form => {
        form.removeEventListener('submit', commentHandler);
        form.addEventListener('submit', commentHandler);
    });
}

async function likeHandler(e) {
    const btn = e.currentTarget;
    const postId = btn.dataset.id;
    const res = await fetch(`/api/posts/${postId}/like`, { method: 'POST' });
    if (res.ok) await loadFeed();
}

async function commentHandler(e) {
    e.preventDefault();
    const form = e.currentTarget;
    const postId = form.dataset.id;
    const input = form.querySelector('.comment-input');
    const content = input.value.trim();
    if (!content) return;
    const res = await fetch(`/api/posts/${postId}/comment`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content })
    });
    if (res.ok) await loadFeed();
}

publishPostBtn.addEventListener('click', async () => {
    const content = postContent.value.trim();
    if (!content) return alert('Напишите текст');
    const res = await fetch('/api/posts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content })
    });
    if (res.ok) {
        postContent.value = '';
        await loadFeed();
        await loadProfile(currentUser.id);
    } else alert('Ошибка');
});

let searchTimeout;
searchUserInput.addEventListener('input', (e) => {
    clearTimeout(searchTimeout);
    searchTimeout = setTimeout(() => loadSearchResults(e.target.value), 300);
});

async function loadSearchResults(query) {
    if (!query.trim()) { searchResultsDiv.innerHTML = ''; return; }
    const res = await fetch(`/api/users/search?q=${encodeURIComponent(query)}`);
    const users = await res.json();
    searchResultsDiv.innerHTML = users.map(u => `
        <div class="search-item">
            <span><img src="${u.avatar || '/default-avatar.png'}" style="width:32px;border-radius:50%;"> ${escapeHtml(u.fullname)} (@${escapeHtml(u.username)})</span>
            <button class="follow-btn" data-id="${u.id}" data-following="${u.is_following}">${u.is_following ? 'Отписаться' : 'Подписаться'}</button>
        </div>
    `).join('');
    document.querySelectorAll('.follow-btn').forEach(btn => {
        btn.addEventListener('click', async (e) => {
            const userId = btn.dataset.id;
            await fetch(`/api/users/${userId}/follow`, { method: 'POST' });
            await loadSearchResults(searchUserInput.value);
            if (userId == currentUser.id) await loadProfile(currentUser.id);
        });
    });
}

// ========== СООБЩЕСТВА ==========
async function loadCommunities() {
    const res = await fetch('/api/communities');
    const communities = await res.json();
    communitiesContainer.innerHTML = communities.map(c => `
        <div class="card community-card">
            <img src="${c.avatar}" class="community-avatar">
            <h3>${escapeHtml(c.name)}</h3>
            <p>${escapeHtml(c.description)}</p>
            <p>👥 ${c.members_count} участников</p>
            ${c.is_member ? 
                `<button class="leave-comm-btn" data-id="${c.id}">Покинуть</button>` :
                `<button class="join-comm-btn" data-id="${c.id}">Вступить</button>`
            }
            <button class="view-comm-btn" data-id="${c.id}">Просмотр</button>
        </div>
    `).join('');
    document.querySelectorAll('.join-comm-btn').forEach(btn => {
        btn.addEventListener('click', async (e) => {
            const id = btn.dataset.id;
            await fetch(`/api/communities/${id}/join`, { method: 'POST' });
            await loadCommunities();
        });
    });
    document.querySelectorAll('.leave-comm-btn').forEach(btn => {
        btn.addEventListener('click', async (e) => {
            const id = btn.dataset.id;
            await fetch(`/api/communities/${id}/join`, { method: 'DELETE' });
            await loadCommunities();
        });
    });
    document.querySelectorAll('.view-comm-btn').forEach(btn => {
        btn.addEventListener('click', (e) => viewCommunity(btn.dataset.id));
    });
}

createCommunityBtn.addEventListener('click', async () => {
    const name = communityName.value.trim();
    const description = communityDesc.value.trim();
    if (!name) return alert('Введите название');
    const res = await fetch('/api/communities', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, description })
    });
    if (res.ok) {
        communityName.value = '';
        communityDesc.value = '';
        await loadCommunities();
    } else alert('Ошибка создания');
});

async function viewCommunity(commId) {
    const res = await fetch(`/api/communities/${commId}`);
    const { community, posts } = await res.json();
    // Показать модальное окно или временно переключить ленту. Для простоты отобразим в консоли и алерте.
    let msg = `Сообщество: ${community.name}\nПосты:\n` + posts.map(p => `${p.fullname}: ${p.content}`).join('\n');
    alert(msg);
    // Здесь можно реализовать отдельную страницу сообщества, но для краткости так.
}

// ========== ЛИЧНЫЕ СООБЩЕНИЯ ==========
async function loadDialogs() {
    const res = await fetch('/api/messages/dialogs');
    const dialogs = await res.json();
    dialogsListEl.innerHTML = dialogs.map(d => `
        <div class="dialog-item" data-userid="${d.id}">
            <img src="${d.avatar || '/default-avatar.png'}" style="width:40px;height:40px;border-radius:50%;">
            <div><b>${escapeHtml(d.fullname)}</b> (@${escapeHtml(d.username)})<br>
            <small>${escapeHtml((d.last_message || '').substring(0, 50))}</small>
            ${d.unread > 0 ? `<span class="unread-badge">${d.unread}</span>` : ''}
            </div>
        </div>
    `).join('');
    document.querySelectorAll('.dialog-item').forEach(el => {
        el.addEventListener('click', () => openChat(el.dataset.userid));
    });
}

async function openChat(userId) {
    currentChatUserId = userId;
    const res = await fetch(`/api/messages/${userId}`);
    const messages = await res.json();
    chatMessagesDiv.innerHTML = messages.map(m => `
        <div class="message ${m.from_user_id == currentUser.id ? 'outgoing' : 'incoming'}">
            <strong>${escapeHtml(m.from_fullname)}</strong>: ${escapeHtml(m.content)}<br>
            <small>${new Date(m.created_at).toLocaleString()}</small>
        </div>
    `).join('');
    chatForm.style.display = 'flex';
    chatMessagesDiv.scrollTop = chatMessagesDiv.scrollHeight;
}

sendMessageBtn.addEventListener('click', async () => {
    if (!currentChatUserId) return;
    const content = messageInput.value.trim();
    if (!content) return;
    const res = await fetch('/api/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ to_user_id: currentChatUserId, content })
    });
    if (res.ok) {
        messageInput.value = '';
        await openChat(currentChatUserId);
        await loadDialogs(); // обновить список диалогов
    } else alert('Ошибка отправки');
});

// Старт приложения
(async () => {
    const meRes = await fetch('/api/me');
    if (meRes.ok) {
        currentUser = await meRes.json();
        await loadApp();
    } else {
        authPanel.style.display = 'flex';
        mainApp.style.display = 'none';
    }
})();