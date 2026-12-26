// Frontend bundle entry. The data-layer scripts set window.appDB, window.syncEngine
// and window.liveClient, which the inline script in index.html uses; order matters.
import './db.js';
import './sync.js';
import './live.js';
