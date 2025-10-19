

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createRoot } from 'react-dom/client';
// FIX: Corrected import from @google/genai as per guidelines. It's not used, but good to fix.
import { GoogleGenAI } from "@google/genai";
// NOTE: Replace with your actual Firebase config
const firebaseConfig = {
  apiKey: "AIzaSyAUcI1Th4RlapZ18jLUExLkEVwHPhryztE",
  authDomain: "app-lira-e-spada.firebaseapp.com",
  projectId: "app-lira-e-spada",
  storageBucket: "app-lira-e-spada.firebasestorage.app",
  messagingSenderId: "1067062379211",
  appId: "1:1067062379211:web:9c5724db0ac5a99bc3514e"
};

// FIX: Added type definitions for Track and Content to resolve type errors.
interface Track {
  id?: string;
  index: number;
  menu: string;
  submenu: string;
  title: string;
  url: string;
}

interface Content {
  version: number;
  menus: Record<string, string>;
  submenus: Record<string, Record<string, string>>;
  tracks: Record<string, Omit<Track, 'id'>>;
}

// MOCK FIRESTORE
const mockDb = {
    users: {
        'apprendisti': { password: 'boaz1', role: 'apprendista' },
        'compagni': { password: 'jakin2', role: 'compagno' },
        'maestri': { password: 'tubalcain3', role: 'maestro' },
        'liraespada': { password: 'admin168', role: 'sviluppatore' },
    },
    content: {
        version: 1,
        menus: {
            'primo-grado': 'Primo Grado',
            'secondo-grado': 'Secondo Grado',
            'terzo-grado': 'Terzo Grado',
            'agapi': 'Agapi'
        },
        submenus: {
            'primo-grado': { 'apertura': 'Apertura Lavori', 'iniziazione': 'Iniziazione', 'chiusura': 'Chiusura Lavori' },
            'secondo-grado': { 'apertura': 'Apertura Lavori', 'passaggio': 'Passaggio a Compagno', 'chiusura': 'Chiusura Lavori' },
            'terzo-grado': { 'ripresa': 'Ripresa Lavori', 'elevazione': 'Elevazione a Maestro', 'sospensione': 'Sospensione Lavori' },
            'agapi': { 'primavera': 'Primavera', 'estate': 'Estate', 'autunno': 'Autunno', 'inverno': 'Inverno' }
        },
        tracks: {}
    }
};

const firestore = {
    getDoc: async (docRef) => {
        if (docRef.path === 'content/version') {
            return { exists: () => true, data: () => ({ current: mockDb.content.version }) };
        }
        if(docRef.path.startsWith('users/')) {
            const username = docRef.path.split('/')[1];
            if (mockDb.users[username]) {
                return { exists: () => true, data: () => mockDb.users[username] };
            }
        }
        return { exists: () => false };
    },
    getDocs: async (collectionRef) => {
        if (collectionRef.path === 'tracks') {
             return { docs: Object.entries(mockDb.content.tracks).map(([id, data]) => ({ id, data: () => data })) };
        }
        return { docs: [] };
    },
    setDoc: async(docRef, data) => {
        if (docRef.path === 'content/version') {
            mockDb.content.version = data.current;
        } else if (docRef.path.startsWith('tracks/')) {
            const id = docRef.path.split('/')[1];
            mockDb.content.tracks[id] = data;
        }
    },
    updateDoc: async (docRef, data) => {
        if (docRef.path.startsWith('content/display')) {
            const [_, __, type, ...ids] = docRef.path.split('/');
            if (type === 'menus') {
                mockDb.content.menus[ids[0]] = data.name;
            } else if (type === 'submenus') {
                 mockDb.content.submenus[ids[0]][ids[1]] = data.name;
            }
        }
    },
    deleteDoc: async (docRef) => {
        if (docRef.path.startsWith('tracks/')) {
            const id = docRef.path.split('/')[1];
            delete mockDb.content.tracks[id];
        }
    },
    doc: (db, ...path) => ({ path: path.join('/') }),
    collection: (db, ...path) => ({ path: path.join('/') })
}

// END MOCK FIRESTORE

// Mock Firebase for demonstration without real credentials
const db = {}; // This would be getFirestore()

const App = () => {
    const [user, setUser] = useState(null);
    const [loading, setLoading] = useState(true);
    const [loadingMessage, setLoadingMessage] = useState('');
    const [error, setError] = useState('');
    const [currentScreen, setCurrentScreen] = useState('login'); // login, main, submenu, tracks
    const [menu, setMenu] = useState(null);
    const [submenu, setSubmenu] = useState(null);
    // FIX: Typed the content state to provide type safety for content data.
    const [content, setContent] = useState<Content | null>(null);
    
    const audioRef = useRef(new Audio());
    const [playingTrackId, setPlayingTrackId] = useState(null);


    const checkVersion = useCallback(async () => {
        try {
            const versionDoc = await firestore.getDoc(firestore.doc(db, 'content', 'version'));
            if (versionDoc.exists()) {
                const remoteVersion = versionDoc.data().current;
                const localVersion = localStorage.getItem('content_version');

                if (String(remoteVersion) !== localVersion) {
                    console.log(`Update found: remote ${remoteVersion}, local ${localVersion}. Forcing logout.`);
                    await caches.delete(`audio-cache-v${localVersion}`);
                    localStorage.removeItem('user');
                    setUser(null);
                    setCurrentScreen('login');
                    return remoteVersion;
                }
                return localVersion;
            }
        } catch (e) {
            console.error("Error checking version:", e);
        }
        return localStorage.getItem('content_version') || '0';
    }, []);

    const loadContent = useCallback(async () => {
        setLoading(true);
        setLoadingMessage('Caricamento contenuti...');
        // In a real app, this data would come from Firestore
        setContent(mockDb.content as Content);
        setLoading(false);
    }, []);

    useEffect(() => {
        const init = async () => {
            await checkVersion();
            const storedUser = localStorage.getItem('user');
            if (storedUser) {
                setUser(JSON.parse(storedUser));
                await loadContent();
                setCurrentScreen('main');
            }
            setLoading(false);
        };
        init();
    }, [checkVersion, loadContent]);

    const handleLogin = async (username, password) => {
        setError('');
        setLoading(true);
        setLoadingMessage('Accesso in corso...');

        try {
            const userDoc = await firestore.getDoc(firestore.doc(db, 'users', username.toLowerCase()));
            if (userDoc.exists()) {
                const userData = userDoc.data();
                if (userData.password === password) {
                    const loggedInUser = { username, role: userData.role };
                    
                    const remoteVersion = await checkVersion();
                    
                    setLoadingMessage('Sincronizzazione brani...');
                    const tracksQuery = await firestore.getDocs(firestore.collection(db, 'tracks'));
                    // FIX: Explicitly typed tracksData to resolve error on t.url.
                    const tracksData: Record<string, Omit<Track, 'id'>> = {};
                    tracksQuery.docs.forEach(doc => {
                        tracksData[doc.id] = doc.data() as Omit<Track, 'id'>;
                    });
                    
                    const cache = await caches.open(`audio-cache-v${remoteVersion}`);
                    const trackUrls = Object.values(tracksData).map(t => t.url).filter(Boolean);
                    
                    // In a real app with network, we would fetch and cache
                    // await cache.addAll(trackUrls);

                    localStorage.setItem('user', JSON.stringify(loggedInUser));
                    localStorage.setItem('content_version', remoteVersion);
                    
                    setUser(loggedInUser);
                    await loadContent();
                    setCurrentScreen('main');
                } else {
                    setError('Password errata.');
                }
            } else {
                setError('Username non trovato.');
            }
        } catch (e) {
            console.error("Login error:", e);
            setError('Errore di connessione.');
        } finally {
            setLoading(false);
        }
    };
    
    const handleLogout = () => {
        localStorage.removeItem('user');
        setUser(null);
        setCurrentScreen('login');
        if (audioRef.current) {
            audioRef.current.pause();
        }
        setPlayingTrackId(null);
    };

    // FIX: Added type for the 'track' parameter.
    const playTrack = async (track: Track) => {
        const audio = audioRef.current;

        if (playingTrackId === track.id) {
            audio.pause();
            setPlayingTrackId(null);
            return;
        }

        try {
            const version = localStorage.getItem('content_version');
            const cache = await caches.open(`audio-cache-v${version}`);
            const cachedResponse = await caches.match(track.url);
            
            // For this mock, we assume the URL is playable directly
            const audioUrl = track.url; // In real app: cachedResponse ? cachedResponse.url : track.url;
            
            if (audioUrl) {
                audio.src = audioUrl;
                audio.play();
                setPlayingTrackId(track.id);
            } else {
                console.error("Track not found in cache and no network.");
            }
        } catch (e) {
            console.error("Error playing track:", e);
        }
    };
    
    audioRef.current.onended = () => {
        setPlayingTrackId(null);
    };

    const navigate = (screen, menuId = null, submenuId = null) => {
        if (audioRef.current) audioRef.current.pause();
        setPlayingTrackId(null);
        setMenu(menuId);
        setSubmenu(submenuId);
        setCurrentScreen(screen);
    };

    if (loading) {
        return (
            <div className="loading-overlay">
                <div className="loader"></div>
                <p>{loadingMessage || 'Caricamento...'}</p>
            </div>
        );
    }
    
    const renderScreen = () => {
        switch (currentScreen) {
            case 'login':
                return <LoginScreen onLogin={handleLogin} error={error} />;
            case 'main':
                return <MainMenu user={user} content={content} onNavigate={navigate} onLogout={handleLogout} setContent={setContent} setLoading={setLoading} setLoadingMessage={setLoadingMessage} />;
            case 'submenu':
                return <SubMenuScreen user={user} content={content} menuId={menu} onNavigate={navigate} setContent={setContent} />;
            case 'tracks':
                return <TracksScreen user={user} content={content} menuId={menu} submenuId={submenu} onNavigate={navigate} onPlayTrack={playTrack} playingTrackId={playingTrackId} setContent={setContent} />;
            default:
                return <LoginScreen onLogin={handleLogin} error={error} />;
        }
    };

    return <div className="app-container">{renderScreen()}</div>;
};

const LoginScreen = ({ onLogin, error }) => {
    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');

    const handleSubmit = (e) => {
        e.preventDefault();
        onLogin(username, password);
    };

    return (
        <div className="screen login-screen">
            <div className="login-container">
                <h1>R.L. Lira e Spada N.168</h1>
                <form onSubmit={handleSubmit}>
                    <div className="input-group">
                        <input type="text" placeholder="Username" value={username} onChange={(e) => setUsername(e.target.value)} required />
                    </div>
                    <div className="input-group">
                        <input type="password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} required />
                    </div>
                    <button type="submit" className="btn">Accedi</button>
                </form>
                <p className="error-message">{error}</p>
            </div>
        </div>
    );
};

const MainMenu = ({ user, content, onNavigate, onLogout, setContent, setLoading, setLoadingMessage }) => {
    
    const handlePublish = async () => {
        if (!window.confirm("Sei sicuro di voler pubblicare una nuova versione? Tutti gli utenti verranno disconnessi.")) return;
        setLoading(true);
        setLoadingMessage("Pubblicazione in corso...");
        const newVersion = Date.now();
        await firestore.setDoc(firestore.doc(db, 'content', 'version'), { current: newVersion });
        alert('Nuova versione pubblicata con successo!');
        setLoading(false);
    };

    const handleTitleChange = async (menuId, newName) => {
        const oldName = content.menus[menuId];
        try {
            const newContent = {...content, menus: {...content.menus, [menuId]: newName}};
            setContent(newContent);
            await firestore.updateDoc(firestore.doc(db, 'content', 'display', 'menus', menuId), { name: newName });
        } catch (e) {
            console.error("Failed to update title", e);
            setContent({...content, menus: {...content.menus, [menuId]: oldName}});
            alert("Errore nell'aggiornamento del titolo.");
        }
    };


    const menuAccess = {
        'apprendista': ['primo-grado', 'agapi'],
        'compagno': ['primo-grado', 'secondo-grado', 'agapi'],
        'maestro': ['primo-grado', 'secondo-grado', 'terzo-grado', 'agapi'],
        'sviluppatore': ['primo-grado', 'secondo-grado', 'terzo-grado', 'agapi']
    };

    const availableMenus = Object.entries(content.menus).filter(([id]) => menuAccess[user.role].includes(id));
    
    return (
        <div className="screen" style={{background: 'var(--gradient-main)'}}>
            <div className="header">
                <EditableTitle initialValue="scelta lavori" isDev={user.role === 'sviluppatore'} onSave={() => {}} />
                <div>
                  {user.role === 'sviluppatore' && <button onClick={handlePublish} className="btn-publish">PUBBLICA</button>}
                  <button onClick={onLogout} className="btn-logout" aria-label="Logout"><i className="fa-solid fa-right-from-bracket"></i></button>
                </div>
            </div>
            <div className="grid-container">
                {availableMenus.map(([id, name]) => (
                    <div key={id} className={`menu-item menu-${id.replace('_', '-')}`} onClick={() => onNavigate('submenu', id)}>
                       <EditableTitle 
                           initialValue={name}
                           isDev={user.role === 'sviluppatore'}
                           onSave={(newName) => handleTitleChange(id, newName)}
                       />
                    </div>
                ))}
            </div>
        </div>
    );
};

const SubMenuScreen = ({ user, content, menuId, onNavigate, setContent }) => {
    const handleTitleChange = async (submenuId, newName) => {
        const oldName = content.submenus[menuId][submenuId];
        try {
            const newSubmenus = {...content.submenus, [menuId]: {...content.submenus[menuId], [submenuId]: newName }};
            const newContent = {...content, submenus: newSubmenus};
            setContent(newContent);
            await firestore.updateDoc(firestore.doc(db, 'content', 'display', 'submenus', menuId, submenuId), { name: newName });
        } catch (e) {
            console.error("Failed to update title", e);
            const revertedSubmenus = {...content.submenus, [menuId]: {...content.submenus[menuId], [submenuId]: oldName }};
            setContent({...content, submenus: revertedSubmenus});
            alert("Errore nell'aggiornamento del titolo.");
        }
    };

    const gradientMap = {
        'primo-grado': 'var(--gradient-primo)',
        'secondo-grado': 'var(--gradient-secondo)',
        'terzo-grado': 'var(--gradient-terzo)',
        'agapi': 'var(--gradient-agapi)',
    };
    
    const textColor = menuId === 'primo-grado' ? 'var(--text-dark)' : 'var(--text-light)';

    return (
        <div className="screen" style={{background: gradientMap[menuId], color: textColor}}>
            <div className="header">
                <button onClick={() => onNavigate('main')} className="btn-back" aria-label="Back" style={{color: textColor}}><i className="fa-solid fa-arrow-left"></i></button>
                <h2 style={{color: textColor}}>{content.menus[menuId]}</h2>
                <div style={{width: '24px'}}></div>
            </div>
            <div className="grid-container">
                {Object.entries(content.submenus[menuId]).map(([id, name]) => (
                    <div key={id} className="submenu-item" style={{backgroundColor: 'rgba(0,0,0,0.2)'}} onClick={() => onNavigate('tracks', menuId, id)}>
                        <EditableTitle 
                            initialValue={name}
                            isDev={user.role === 'sviluppatore'}
                            onSave={(newName) => handleTitleChange(id, newName)}
                        />
                    </div>
                ))}
            </div>
        </div>
    );
};

const TracksScreen = ({ user, content, menuId, submenuId, onNavigate, onPlayTrack, playingTrackId, setContent }) => {
    const [modal, setModal] = useState({ isOpen: false, track: null });
    
    // FIX: Typing content ensures that 'track' and 'data' are correctly typed, fixing errors.
    // FIX: Add a null check for content to prevent runtime errors and fix type inference issues.
    if (!content) {
        return null;
    }
    // FIX: Explicitly type the arguments in the filter callback to resolve errors where `track.menu` and `track.submenu` were on an 'unknown' type. This also fixes the subsequent spread operator error in `.map`.
    const tracks = Object.entries(content.tracks)
        .filter(([id, track]: [string, Omit<Track, 'id'>]) => track.menu === menuId && track.submenu === submenuId)
        .map(([id, data]) => ({ id, ...data }))
        .sort((a, b) => a.index - b.index);
        
    const handleDelete = async (trackId) => {
        if (window.confirm("Sei sicuro di voler eliminare questo brano?")) {
            const newTracks = { ...content.tracks };
            delete newTracks[trackId];
            setContent({ ...content, tracks: newTracks });
            await firestore.deleteDoc(firestore.doc(db, 'tracks', trackId));
        }
    };

    const handleSaveTrack = async (trackData: Track) => {
        const trackId = trackData.id || `track_${Date.now()}`;
        const finalData = {
            ...trackData,
            id: undefined // Don't save id in the document itself
        };
        const newTracks = { ...content.tracks, [trackId]: finalData };
        setContent({ ...content, tracks: newTracks });
        await firestore.setDoc(firestore.doc(db, 'tracks', trackId), finalData);
        setModal({ isOpen: false, track: null });
    };

    const handleAddTrack = (index: number) => {
        setModal({ isOpen: true, track: { index, menu: menuId, submenu: submenuId, title: `Brano ${index + 1}`, url: '' } });
    };

    const gradientMap = {
        'primo-grado': 'var(--gradient-primo)',
        'secondo-grado': 'var(--gradient-secondo)',
        'terzo-grado': 'var(--gradient-terzo)',
        'agapi': 'var(--gradient-agapi)',
    };
    
    const textColor = menuId === 'primo-grado' ? 'var(--text-dark)' : 'var(--text-light)';

    return (
        <>
            <div className="screen" style={{background: gradientMap[menuId], color: textColor}}>
                <div className="header">
                    <button onClick={() => onNavigate('submenu', menuId)} className="btn-back" aria-label="Back" style={{color: textColor}}><i className="fa-solid fa-arrow-left"></i></button>
                    <h2 style={{color: textColor}}>{content.submenus[menuId][submenuId]}</h2>
                    <div style={{width: '24px'}}></div>
                </div>
                <div className="track-grid">
                    {Array.from({ length: 10 }).map((_, index) => {
                        const track = tracks.find(t => t.index === index);
                        return (
                            <div key={index} className="track-button-wrapper">
                                {track ? (
                                    <>
                                        <button 
                                            className={`track-button ${playingTrackId === track.id ? 'playing' : ''}`}
                                            onClick={() => onPlayTrack(track)}
                                            style={{color: textColor}}
                                        >
                                            {track.title}
                                        </button>
                                        {user.role === 'sviluppatore' && (
                                            <div className="dev-controls">
                                                <button className="btn-dev-action" onClick={() => setModal({isOpen: true, track})}><i className="fa-solid fa-pencil"></i></button>
                                                <button className="btn-dev-action" onClick={() => handleDelete(track.id)}><i className="fa-solid fa-trash"></i></button>
                                            </div>
                                        )}
                                    </>
                                ) : (
                                    user.role === 'sviluppatore' ? (
                                        <button className="track-button" onClick={() => handleAddTrack(index)} style={{color: textColor, opacity: 0.6}}>
                                            <i className="fa-solid fa-plus"></i> Aggiungi Brano
                                        </button>
                                    ) : <div className="track-button" style={{opacity: 0.3, pointerEvents: 'none', color: textColor}}>Brano {index + 1}</div>
                                )}
                            </div>
                        );
                    })}
                </div>
            </div>
            {modal.isOpen && <TrackModal track={modal.track} onSave={handleSaveTrack} onClose={() => setModal({ isOpen: false, track: null })} />}
        </>
    );
};

const TrackModal = ({ track, onSave, onClose }) => {
    const [formData, setFormData] = useState(track);

    const handleChange = (e) => {
        const { name, value } = e.target;
        setFormData(prev => ({ ...prev, [name]: value }));
    };

    const handleSubmit = (e) => {
        e.preventDefault();
        onSave(formData);
    };

    return (
        <div className="modal">
            <div className="modal-content">
                <h3>{track.id ? 'Modifica Brano' : 'Aggiungi Brano'}</h3>
                <form onSubmit={handleSubmit}>
                    <div className="input-group">
                        <input type="text" name="title" placeholder="Titolo del brano" value={formData.title} onChange={handleChange} required />
                    </div>
                    <div className="input-group">
                        <input type="url" name="url" placeholder="URL del file audio" value={formData.url} onChange={handleChange} required />
                    </div>
                    <div className="modal-buttons">
                        <button type="button" className="btn-cancel" onClick={onClose}>Annulla</button>
                        <button type="submit" className="btn-confirm">Salva</button>
                    </div>
                </form>
            </div>
        </div>
    );
};


const EditableTitle = ({ initialValue, isDev, onSave }) => {
    const [value, setValue] = useState(initialValue);
    const [isEditing, setIsEditing] = useState(false);
    const inputRef = useRef(null);

    const handleBlur = () => {
        setIsEditing(false);
        if (value.trim() !== '' && value !== initialValue) {
            onSave(value);
        } else {
            setValue(initialValue); // revert if empty or unchanged
        }
    };
    
    useEffect(() => {
        if (isEditing) {
            inputRef.current.focus();
            inputRef.current.select();
        }
    }, [isEditing]);
    
    if (!isDev) {
        return <h2>{value}</h2>;
    }
    
    return isEditing ? (
        <input
            ref={inputRef}
            type="text"
            className="editable-title"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onBlur={handleBlur}
            onKeyDown={(e) => e.key === 'Enter' && handleBlur()}
        />
    ) : (
        <div className="header-title-wrapper" onClick={() => setIsEditing(true)}>
            <h2>{value}</h2>
            <i className="fa-solid fa-pencil" style={{fontSize: '0.8em', opacity: 0.6, cursor: 'pointer'}}></i>
        </div>
    );
};

const container = document.getElementById('root');
const root = createRoot(container);
root.render(<App />);