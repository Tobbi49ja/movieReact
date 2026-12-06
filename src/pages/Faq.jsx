import { useEffect, useState } from "react";
import { cachedGet } from "../lib/apiCache";
import axios from "axios";
import { FAQ_DEFAULTS } from "../content/faqDefaults";
import SEOHelmet from "../components/seo/SEOHelmet";
import "./Faq.css";

const BACKEND_URL =
  import.meta.env.VITE_BACKEND_URL ||
  (import.meta.env.DEV
    ? "http://localhost:3001"
    : "https://moviereact-zzye.onrender.com");

export default function Faq() {
  const [items, setItems] = useState(FAQ_DEFAULTS);
  const [open, setOpen] = useState(null);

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
      <div className="faq-list">
        {items.map((item, i) => (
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
