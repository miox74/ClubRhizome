// --- CONFIGURATION ---
const TMDB_API_KEY = '79847b768c061688043ddbfac481e74b';
const firebaseConfig = {
    apiKey: "AIzaSyBOuBdVrKjmamI6lbh4233ix3CwtgQl_MQ",
    authDomain: "club-rhizome.firebaseapp.com",
    projectId: "club-rhizome",
    storageBucket: "club-rhizome.firebasestorage.app",
    messagingSenderId: "696897437925",
    appId: "1:696897437925:web:75d861849a5659db45d40c"
};

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js";
import { getFirestore, collection, addDoc, onSnapshot, query, orderBy, updateDoc, doc, increment, getDocs, where } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const requestsRef = collection(db, "requests");

const searchInput = document.getElementById('movie-search');
const searchResults = document.getElementById('search-results');
const searchWrapper = document.getElementById('search-wrapper');
const requestsList = document.getElementById('requests-list');

let searchTimeout;
searchInput.addEventListener('input', (e) => {
    clearTimeout(searchTimeout);
    const query = e.target.value.trim();
    if (query.length < 3) {
        searchResults.classList.add('hidden');
        return;
    }
    searchTimeout = setTimeout(() => searchMovies(query), 500);
});

async function searchMovies(text) {
    try {
        const response = await fetch(`https://api.themoviedb.org/3/search/multi?api_key=${TMDB_API_KEY}&language=fr-FR&query=${encodeURIComponent(text)}`);
        const data = await response.json();
        displaySearchResults(data.results.filter(item => item.media_type !== 'person'));
    } catch (error) {
        console.error("Erreur TMDB:", error);
    }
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
        div.innerHTML = `
            <img src="${poster}" alt="${title}">
            <div class="search-item-info">
                <h4>${title}</h4>
                <p>${item.media_type === 'movie' ? 'Film' : 'Série'} • ${year}</p>
            </div>
        `;
        div.onclick = () => submitRequest(item);
        searchResults.appendChild(div);
    });
    searchResults.classList.remove('hidden');
}

async function submitRequest(item) {
    const title = item.title || item.name;
    const tmdbId = item.id;
    
    const q = query(requestsRef, where("tmdbId", "==", tmdbId));
    const querySnapshot = await getDocs(q);

    if (!querySnapshot.empty) {
        alert("Ce titre a déjà été demandé ! Ajoutez un upvote.");
        searchInput.value = '';
        searchResults.classList.add('hidden');
        return;
    }

    const newRequest = {
        tmdbId: tmdbId,
        title: title,
        poster: item.poster_path,
        mediaType: item.media_type,
        upvotes: 1,
        createdAt: new Date()
    };

    try {
        await addDoc(requestsRef, newRequest);
        searchInput.value = '';
        searchResults.classList.add('hidden');
        markAsVoted(tmdbId);
    } catch (e) {
        console.error("Erreur d'ajout:", e);
    }
}

const qRequests = query(requestsRef, orderBy("upvotes", "desc"));
onSnapshot(qRequests, (snapshot) => {
    requestsList.innerHTML = '';
    snapshot.forEach((doc) => {
        const data = doc.data();
        renderMovieCard(doc.id, data);
    });
});

function renderMovieCard(id, data) {
    const poster = data.poster ? `https://image.tmdb.org/t/p/w342${data.poster}` : 'https://via.placeholder.com/342x513?text=Sans+Affiche';
    const card = document.createElement('div');
    card.className = 'movie-card';
    const hasVoted = checkVoted(data.tmdbId);

    card.innerHTML = `
        <div class="poster-container">
            <img src="${poster}" alt="${data.title}">
            <div class="upvote-badge">${data.upvotes}</div>
        </div>
        <div class="movie-info">
            <h3>${data.title}</h3>
            <button class="btn-upvote" ${hasVoted ? 'disabled' : ''} id="vote-${id}">
                ${hasVoted ? 'Déjà voté' : '↑ Voter'}
            </button>
        </div>
    `;

    // Attacher l'event listener car on est en module
    const voteBtn = card.querySelector(`#vote-${id}`);
    voteBtn.addEventListener('click', () => upvote(id, data.tmdbId));
    
    requestsList.appendChild(card);
}

async function upvote(docId, tmdbId) {
    if (checkVoted(tmdbId)) return;
    const docRef = doc(db, "requests", docId);
    await updateDoc(docRef, { upvotes: increment(1) });
    markAsVoted(tmdbId);
}

function checkVoted(tmdbId) {
    const votes = JSON.parse(localStorage.getItem('plex_votes') || '[]');
    return votes.includes(tmdbId);
}

function markAsVoted(tmdbId) {
    const votes = JSON.parse(localStorage.getItem('plex_votes') || '[]');
    votes.push(tmdbId);
    localStorage.setItem('plex_votes', JSON.stringify(votes));
}

document.addEventListener('click', (e) => {
    if (!searchWrapper.contains(e.target)) {
        searchResults.classList.add('hidden');
    }
});