import { useEffect, useState } from "react";
import { cachedGet } from "../lib/apiCache";
import axios from "axios";
import { FAQ_DEFAULTS } from "../content/faqDefaults";
import SEOHelmet from "../components/seo/SEOHelmet";
import { Link } from "react-router-dom";
import "./Faq.css";

const BACKEND_URL =
  import.meta.env.VITE_BACKEND_URL ||
  (import.meta.env.DEV
    ? "http://localhost:3001"
    : "https://moviereact-zzye.onrender.com");

export default function Faq() {
  const [items, setItems] = useState(FAQ_DEFAULTS);
  const [open, setOpen] = useState(null);
  const [search, setSearch] = useState("");
  const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const filteredEntries = items
    .map((item, i) => ({ item, i }))
    .filter(({ item }) => {
      const searchable = `${item.question || ""} ${item.answer || ""}`.toLowerCase();
      return words.every((word) => searchable.includes(word));
    });

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const data = await cachedGet(
          "tb_cache_faq",
          () => axios.get(`${BACKEND_URL}/api/faq`).then((r) => r.data?.data || []),
          { ttlMs: 24 * 60 * 60 * 1000 }
        );
        if (mounted && Array.isArray(data) && data.length) {
          setItems(data);
        }
      } catch {}
    })();
    return () => { mounted = false; };
  }, []);

  return (
    <div className="faq-page" role="main" aria-label="FAQ">
      <SEOHelmet title="FAQ - TobbiHub" description="Frequently asked questions about TobbiHub" />
      <h1>FAQ</h1>
      <label className="faq-search-label" htmlFor="faq-search">Search FAQ</label>
      <input
        id="faq-search"
        className="faq-search"
        type="search"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        placeholder="Search questions and answers"
      />
      <p className="faq-result-count" role="status">
        {filteredEntries.length} {filteredEntries.length === 1 ? "result" : "results"}
      </p>
      {filteredEntries.length === 0 && (
        <p className="faq-no-results">
          No matches. <Link to="/support">Get help or submit a complaint</Link>
        </p>
      )}
      <div className="faq-list">
        {filteredEntries.map(({ item, i }) => (
          <div key={i} className="faq-item">
            <button
              type="button"
              aria-expanded={open === i}
              onClick={() => setOpen(open === i ? null : i)}
              className="faq-q"
            >
              <span>{item.question}</span>
              <span className="faq-chevron">▾</span>
            </button>
            {open === i && (
              <p className="faq-a">{item.answer}</p>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
