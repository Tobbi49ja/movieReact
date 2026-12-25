import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { useContinueWatching } from "../hooks/useContinueWatching";
import { FiX } from "react-icons/fi";
import "../styles/continue-watching.css";

export default function ContinueWatching() {
  const { getAll, remove } = useContinueWatching();
  const [items, setItems] = useState([]);

  useEffect(() => {
    setItems(getAll());
    const onSync = () => setItems(getAll());
    window.addEventListener("tobbihub:cw-synced", onSync);
    return () => window.removeEventListener("tobbihub:cw-synced", onSync);
  }, []);

  if (items.length === 0) return null;

  return (
    <section className="cw-section">
      <div className="cw-header">
        <h2 className="cw-title">Continue Watching</h2>
        <Link to="/history" className="cw-seeall">See all</Link>
      </div>
      <div className="cw-row">
        {items.map((item) => (
          <div key={`${item.id}-${item.mediaType}`} className="cw-card">
            <Link to={item.mediaType === 'tv' ? `/tv/${item.id}` : `/watch/${item.id}`}>
              <img className="cw-poster" src={item.poster} alt={item.title} loading="lazy" />
              <p className="cw-name">{item.title}</p>
            </Link>
            <button
              className="cw-remove"
              onClick={() => {
                remove(item.id, item.mediaType);
                setItems(getAll());
              }}
              aria-label="Remove from continue watching"
            >
              <FiX />
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}
