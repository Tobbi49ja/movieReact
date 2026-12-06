import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { FiArrowLeft } from "react-icons/fi";
import { LEGAL, LEGAL_UPDATED, fill } from "../content/legal";
import { getAppConfigSync, fetchAppConfig } from "../utils/appConfig";
import { cachedGet } from "../lib/apiCache";
import axios from "axios";
import SEOHelmet from "../components/seo/SEOHelmet";

const BACKEND_URL =
  import.meta.env.VITE_BACKEND_URL ||
  (import.meta.env.DEV
    ? "http://localhost:3001"
    : "https://moviereact-zzye.onrender.com");

const LEGAL_TTL_MS = 24 * 60 * 60 * 1000;

const DOC_TITLES = {
  terms: "Terms of Use",
  privacy: "Privacy Policy",
  copyright: "Copyright & Takedown",
};

const parseCustomContent = (text, vars) => {
  if (!text || typeof text !== "string" || !text.trim()) return null;
  const blocks = text.split(/\n\s*\n/);
  return blocks.map((block, i) => {
    const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
    if (lines.length === 0) return null;
    const first = lines[0];
    if (first.startsWith("## ")) {
      return (
        <h2 key={i} className="legal-section-heading">
          {fill(first.slice(3), vars)}
        </h2>
      );
    }
    return (
      <p key={i} className="legal-section-body">
        {fill(lines.join(" "), vars)}
      </p>
    );
  });
};

export default function Legal({ doc }) {
  const navigate = useNavigate();
  const [cfg, setCfg] = useState(getAppConfigSync() || {});
  const [legalContent, setLegalContent] = useState("");
  const [legalUpdatedAt, setLegalUpdatedAt] = useState(null);
  const [legalLoading, setLegalLoading] = useState(true);
  const title = DOC_TITLES[doc] || DOC_TITLES.terms;
  const vars = {
    operatorName: (cfg && cfg.operatorName) || "",
    contactEmail: (cfg && cfg.contactEmail) || "",
  };

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const c = await fetchAppConfig();
        if (mounted) setCfg(c || {});
        vars.operatorName = (c && c.operatorName) || "";
        vars.contactEmail = (c && c.contactEmail) || "";
      } catch {}
      try {
        const data = await cachedGet(
          `tb_cache_legal_${doc}`,
          () =>
            axios
              .get(`${BACKEND_URL}/api/legal/${doc}`)
              .then((r) => r.data?.data || {}),
          { ttlMs: LEGAL_TTL_MS }
        );
        if (mounted) {
          setLegalContent(typeof data?.content === "string" ? data.content : String(data?.content || ""));
          setLegalUpdatedAt(data?.updatedAt || null);
          setLegalLoading(false);
        }
      } catch {
        if (mounted) {
          setLegalContent("");
          setLegalUpdatedAt(null);
          setLegalLoading(false);
        }
      }
    })();
    return () => {
      mounted = false;
    };
  }, [doc]);

  const hasCustom = Boolean(legalContent && legalContent.trim());
  const sections = LEGAL?.[doc] || LEGAL?.terms || [];
  let parsedCustom = null;
  if (hasCustom) {
    try {
      parsedCustom = parseCustomContent(legalContent, vars);
    } catch {
      parsedCustom = null;
    }
  }

  return (
    <div className="legal-page pulldown" role="main" aria-label={title}>
      <SEOHelmet title={`${title} - TobbiHub`} description={`TobbiHub ${title}`} />
      <button
        type="button"
        aria-label="Go back"
        onClick={() => navigate(-1)}
        className="legal-back"
      >
        <FiArrowLeft />
      </button>
      <h1>{title}</h1>
      <p className="legal-updated">
        Last updated{" "}
        {hasCustom && legalUpdatedAt
          ? new Date(legalUpdatedAt).toLocaleDateString()
          : LEGAL_UPDATED}
      </p>
      {!hasCustom || !parsedCustom ? (
        <>
          {sections.map((s, i) => (
            <section key={i} className="legal-section">
              <h2>{fill(s?.h, vars)}</h2>
              {(Array.isArray(s?.p) ? s.p : [s?.p]).map((para, j) => (
                <p key={j}>{fill(para, vars)}</p>
              ))}
            </section>
          ))}
        </>
      ) : null}
      {hasCustom && parsedCustom && (
        <div className="legal-custom">
          {parsedCustom}
        </div>
      )}
      <style>{`
        .legal-page { padding: 3rem 2rem; color: #f5f5f5; max-width: 900px; margin: 0 auto; line-height: 1.7; }
        .legal-back { position: fixed; top: 1rem; left: 1rem; z-index: 10; background: #1a1a1a; border: 1px solid #333; color: #fff; width: 40px; height: 40px; border-radius: 50%; display: flex; align-items: center; justify-content: center; cursor: pointer; }
        .legal-back:hover { background: #2a2a2a; }
        .legal-page h1 { color: #ff4c29; font-size: 1.75rem; margin-bottom: 0.5rem; }
        .legal-updated { color: #888; font-size: 0.85rem; margin-bottom: 1.5rem; }
        .legal-section-heading { color: #ff4c29; font-size: 1.1rem; margin-top: 1.5rem; margin-bottom: 0.5rem; }
        .legal-section-body { color: #ccc; margin-bottom: 1rem; }
        .legal-custom h2 { color: #ff4c29; font-size: 1.1rem; margin-top: 1.5rem; margin-bottom: 0.5rem; }
        .legal-custom p { color: #ccc; margin-bottom: 1rem; }
        @media (max-width: 640px) { .legal-page { padding: 1.5rem 0.75rem; } .legal-page h1 { font-size: 1.5rem; } }
      `}</style>
    </div>
  );
}
