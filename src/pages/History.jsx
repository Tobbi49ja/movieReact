import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useContinueWatching } from "../hooks/useContinueWatching";
import { FiX } from "react-icons/fi";
import "../styles/history.css";

export default function History() {
  const { getAll, remove, clearAll } = useContinueWatching();
  const [items, setItems] = useState([]);
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => {
    setItems(getAll());
    const onSync = () => setItems(getAll());
    window.addEventListener("tobbihub:cw-synced", onSync);
    return () => window.removeEventListener("tobbihub:cw-synced", onSync);
  }, []);

  const refresh = () => setItems(getAll());

  if (items.length === 0) {
    return (
      <main className="history-page">
        <h1 className="history-heading">Watch history</h1>
        <div className="history-empty">
          <p>Nothing watched yet</p>
        </div>
      </main>
    );
  }

  return (
    <main className="history-page">
      <div className="history-header">
        <h1 className="history-heading">Watch history</h1>
        {confirmClear ? (
          <div className="history-confirm">
            <button
              className="history-confirm-btn history-confirm-btn--primary"
              onClick={() => { clearAll(); setConfirmClear(false); refresh(); }}
            >
              Confirm clear all
            </button>
            <button
              className="history-confirm-btn"
              onClick={() => setConfirmClear(false)}
            >
              Cancel
            </button>
          </div>
        ) : (
          <button className="history-clear-btn" onClick={() => setConfirmClear(true)}>
            Clear all
          </button>
        )}
      </div>
      <div className="history-grid">
        {items.map((item) => (
          <div key={`${item.mediaType}:${item.id}`} className="history-item">
            <Link to={item.mediaType === 'tv' ? `/tv/${item.id}` : `/watch/${item.id}`}>
              <div className="history-poster">
                <img src={item.poster} alt={item.title} loading="lazy" />
              </div>
              <p className="history-title">{item.title}</p>
              {item.mediaType === 'tv' && item.season && (
                <span className="history-ep-badge">S{item.season} E{item.episode}</span>
              )}
            </Link>
            <button
              className="history-remove"
              onClick={() => { remove(item.id, item.mediaType); refresh(); }}
              aria-label="Remove from history"
            >
              <FiX />
            </button>
          </div>
        ))}
      </div>
    </main>
  );
}
