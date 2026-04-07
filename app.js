// --- CONFIGURATION ---
const TMDB_API_KEY = 'VOTRE_CLE_API_TMDB';
const ADMIN_PASSWORD = 'plexadmin';

const firebaseConfig = {
    apiKey: "VOTRE_API_KEY",
    authDomain: "VOTRE_PROJECT.firebaseapp.com",
    projectId: "VOTRE_PROJECT_ID",
    storageBucket: "VOTRE_PROJECT.appspot.com",
    messagingSenderId: "VOTRE_ID",
    appId: "VOTRE_APP_ID"
};

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js";
import { getFirestore, collection, addDoc, onSnapshot, query, orderBy, updateDoc, doc, increment, getDocs, where, deleteDoc, Timestamp } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const requestsRef = collection(db, "requests");
const completedRef = collection(db, "completed");

const searchInput = document.getElementById('movie-search');
const searchResults = document.getElementById('search-results');
const searchWrapper = document.getElementById('search-wrapper');
const requestsList = document.getElementById('requests-list');
const adminLoginBtn = document.getElementById('admin-login-btn');
const adminLogoutBtn = document.getElementById('admin-logout-btn');
const adminControls = document.getElementById('admin-controls');
const genNewsletterBtn = document.getElementById('gen-newsletter-btn');
const newsModal = document.getElementById('newsletter-modal');
const newsCode = document.getElementById('newsletter-code');
const closeNews = document.getElementById('close-newsletter');
const copyCode = document.getElementById('copy-code');

let isAdmin = sessionStorage.getItem('plex_admin') === 'true';

// --- GESTION ADMIN ---
function toggleAdminUI() {
    if (isAdmin) {
        adminLoginBtn.classList.add('hidden');
        adminControls.classList.remove('hidden');
    } else {
        adminLoginBtn.classList.remove('hidden');
        adminControls.classList.add('hidden');
    }
    renderList();
}

adminLoginBtn.onclick = () => {
    const pass = prompt("Mot de passe :");
    if (pass === ADMIN_PASSWORD) {
        isAdmin = true;
        sessionStorage.setItem('plex_admin', 'true');
        toggleAdminUI();
    }
};

adminLogoutBtn.onclick = () => {
    isAdmin = false;
    sessionStorage.setItem('plex_admin', 'false');
    toggleAdminUI();
};

// --- LOGIQUE TMDB ---
let searchTimeout;
searchInput.addEventListener('input', (e) => {
    clearTimeout(searchTimeout);
    const q = e.target.value.trim();
    if (q.length < 3) {
        searchResults.classList.add('hidden');
        return;
    }
    searchTimeout = setTimeout(() => searchMovies(q), 500);
});

async function searchMovies(text) {
    try {
        const response = await fetch(`https://api.themoviedb.org/3/search/multi?api_key=${TMDB_API_KEY}&language=fr-FR&query=${encodeURIComponent(text)}`);
        const data = await response.json();
        displaySearchResults(data.results.filter(item => item.media_type !== 'person'));
    } catch (e) { console.error(e); }
}

function displaySearchResults(results) {
    searchResults.innerHTML = '';
    if (results.length === 0) {
        searchResults.classList.add('hidden');
        return;
    }
    results.slice(0, 6).forEach(item => {
        const title = item.title || item.name;
        const year = (item.release_date || item.first_air_date || '').split('-')[0];
        const poster = item.poster_path ? `https://image.tmdb.org/t/p/w92${item.poster_path}` : 'https://via.placeholder.com/92x138?text=N/A';
        const div = document.createElement('div');
        div.className = 'search-item';
        div.innerHTML = `<img src="${poster}"><div><h4>${title}</h4><p>${year}</p></div>`;
        div.onclick = () => submitRequest(item);
        searchResults.appendChild(div);
    });
    searchResults.classList.remove('hidden');
}

async function submitRequest(item) {
    const title = item.title || item.name;
    const q = query(requestsRef, where("tmdbId", "==", item.id));
    const snap = await getDocs(q);
    if (!snap.empty) { alert("Déjà demandé !"); return; }

    await addDoc(requestsRef, {
        tmdbId: item.id,
        title: title,
        poster: item.poster_path,
        mediaType: item.media_type,
        upvotes: 1,
        createdAt: Timestamp.now()
    });
    searchInput.value = '';
    searchResults.classList.add('hidden');
    markAsVoted(item.id);
}

let currentSnapshot = [];
onSnapshot(query(requestsRef, orderBy("upvotes", "desc")), (snap) => {
    currentSnapshot = snap;
    renderList();
});

function renderList() {
    requestsList.innerHTML = '';
    currentSnapshot.forEach(doc => renderMovieCard(doc.id, doc.data()));
    if (currentSnapshot.empty) requestsList.innerHTML = '<div class="loader">Aucune demande.</div>';
}

function renderMovieCard(id, data) {
    const poster = data.poster ? `https://image.tmdb.org/t/p/w342${data.poster}` : 'https://via.placeholder.com/342x513';
    const card = document.createElement('div');
    card.className = 'movie-card';
    const voted = checkVoted(data.tmdbId);
    card.innerHTML = `
        <div class="poster-container"><img src="${poster}"><div class="upvote-badge">${data.upvotes}</div></div>
        <div class="movie-info">
            <h3>${data.title}</h3>
            <div>
                <button class="btn-upvote" ${voted ? 'disabled' : ''} id="v-${id}">${voted ? 'Déjà voté' : '↑ Voter'}</button>
                ${isAdmin ? `<button class="btn-delete" id="d-${id}">Supprimer</button>` : ''}
            </div>
        </div>
    `;
    const vBtn = card.querySelector(`#v-${id}`);
    if (vBtn) vBtn.onclick = () => upvote(id, data.tmdbId);
    if (isAdmin) card.querySelector(`#d-${id}`).onclick = () => handleArchive(id, data);
    requestsList.appendChild(card);
}

async function upvote(docId, tmdbId) {
    if (checkVoted(tmdbId)) return;
    await updateDoc(doc(db, "requests", docId), { upvotes: increment(1) });
    markAsVoted(tmdbId);
}

async function handleArchive(docId, data) {
    const archive = confirm(`Ajouté à Plex ?\nOK = Oui (Archive Newsletter)\nAnnuler = Non (Supprimer)`);
    if (archive) {
        await addDoc(completedRef, { ...data, addedAt: Timestamp.now() });
        alert("Archivé !");
    }
    await deleteDoc(doc(db, "requests", docId));
}

// --- NEWSLETTER ---
genNewsletterBtn.onclick = async () => {
    const lastWeek = new Date();
    lastWeek.setDate(lastWeek.getDate() - 7);
    const q = query(completedRef, where("addedAt", ">=", Timestamp.fromDate(lastWeek)));
    const snap = await getDocs(q);
    
    let html = '';
    snap.forEach(d => {
        const m = d.data();
        html += `<div style="display:inline-block;width:150px;margin:10px;text-align:center;vertical-align:top;">
            <img src="https://image.tmdb.org/t/p/w300${m.poster}" width="140" style="border-radius:8px;">
            <p style="color:#fff;font-family:sans-serif;font-size:12px;margin-top:10px;">${m.title}</p>
        </div>`;
    });

    if (!html) { alert("Rien d'ajouté cette semaine."); return; }

    newsCode.value = `<!DOCTYPE html><html><body style="background:#0f1011;padding:40px;text-align:center;">
    <div style="max-width:600px;margin:0 auto;background:#1f2326;padding:30px;border-radius:12px;border:1px solid #32373c;">
        <h1 style="color:#e5a00d;font-family:sans-serif;">PLEX<span style="color:#fff;font-weight:300;">NEWS</span></h1>
        <p style="color:#a5a7a8;font-family:sans-serif;">Nouveautés de la semaine !</p>
        <div style="margin-top:20px;">${html}</div>
        <div style="margin-top:40px;"><a href="#" style="background:#e5a00d;color:#fff;padding:15px 25px;text-decoration:none;border-radius:4px;font-family:sans-serif;font-weight:bold;">REGARDER SUR PLEX</a></div>
    </div></body></html>`;
    newsModal.classList.remove('hidden');
};

closeNews.onclick = () => newsModal.classList.add('hidden');
copyCode.onclick = () => { newsCode.select(); document.execCommand('copy'); alert("Copié !"); };

function checkVoted(id) { return JSON.parse(localStorage.getItem('plex_votes') || '[]').includes(id); }
function markAsVoted(id) { 
    const v = JSON.parse(localStorage.getItem('plex_votes') || '[]'); 
    v.push(id); 
    localStorage.setItem('plex_votes', JSON.stringify(v)); 
}
document.addEventListener('click', (e) => {
    if (searchWrapper && !searchWrapper.contains(e.target)) searchResults.classList.add('hidden');
});
toggleAdminUI();