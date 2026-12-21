import { useLocation, useNavigate } from "react-router-dom";
import { useState, useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import SEOHelmet from "../components/seo/SEOHelmet";
import { useContentMode } from "../context/ContentModeContext";
import { tmdbImg, tmdbImgSrcSet } from "../utils/tmdb";
import SearchSuggestions from "../components/SearchSuggestions";
import useMovieSuggest from "../hooks/useMovieSuggest";
import useSearchHistory from "../hooks/useSearchHistory";
import { addRecent as addAppRecent } from "../lib/recentSearches";
import { parseIntent, todayISO } from "../lib/latestIntent";
import { isApp } from "../lib/platform";
import MovieCard from "../components/MovieCard";

const TMDB_KEY = import.meta.env.VITE_TMDB_API_KEY;

const BACKEND_URL =
  import.meta.env.VITE_BACKEND_URL ||
  (import.meta.env.DEV
    ? "http://localhost:3001"
    : "https://moviereact-zzye.onrender.com");

const FILTERS = ["All", "Movies", "TV Shows"];

export default function SearchResults() {
  const location = useLocation();
  const navigate = useNavigate();
  const { mode } = useContentMode();

  const initialQuery = (location.state?.query || "").trim();
  const [query, setQuery] = useState(initialQuery.length >= 2 ? initialQuery : "");
  const [inputValue, setInputValue] = useState(initialQuery);
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [trending, setTrending] = useState([]);
  const [trendingLoading, setTrendingLoading] = useState(false);
  const [filter, setFilter] = useState("All");
  const [modeSwitching, setModeSwitching] = useState(false);
  const [suggestOpen, setSuggestOpen] = useState(false);
  const inputRef = useRef(null);
  const firstMount = useRef(true);

  const { results: suggestions, loading: suggestLoading, clean } = useMovieSuggest(inputValue, mode);

  const { items: recentItems, add: addWebRecent, remove: removeWebRecent, clear: clearWebRecents } = useSearchHistory("tobbihub_movie_recent");

  const dropdownRecents =
    !inputValue.trim()
      ? recentItems.slice(0, 8)
      : recentItems.filter((r) => r.toLowerCase().includes(inputValue.trim().toLowerCase())).slice(0, 5);

  // Trigger fade animation only when mode actually changes (not on first mount)
  useEffect(() => {
    if (firstMount.current) {
      firstMount.current = false;
      return;
    }
    setModeSwitching(true);
    const timer = setTimeout(() => setModeSwitching(false), 200);
    return () => clearTimeout(timer);
  }, [mode]);

  // Seed the input from navigation state (initial value / new navigations only)
  useEffect(() => {
    const stateQuery = location.state?.query;
    if (stateQuery == null) return;
    const next = stateQuery.trim();
    setInputValue(stateQuery);
    setQuery(next.length >= 2 ? next : "");
  }, [location.key]);

  // Debounce the typed input into the committed query that drives results
  useEffect(() => {
    const trimmed = inputValue.trim();
    if (trimmed.length < 2) {
      setQuery("");
      return;
    }
    const timer = setTimeout(() => setQuery(trimmed), 350);
    return () => clearTimeout(timer);
  }, [inputValue]);

  useEffect(() => {
    if (!query.trim()) {
      setResults([]);
      return;
    }

    const controller = new AbortController();

    const fetchResults = async () => {
      setLoading(true);
      try {
        if (mode === "nollywood") {
          const res = await fetch(
            `${BACKEND_URL}/api/nollywood/search?q=${encodeURIComponent(query)}&page=1`,
            { signal: controller.signal }
          );
          const data = await res.json();
          const nollywood = (Array.isArray(data?.results) ? data.results : []).map((m) => ({
            ...m,
            media_type: m.media_type || "movie",
            source: "nollywood",
          }));
          setResults(nollywood);
        } else {
          const intent = parseIntent(query);
          const today = todayISO();

          if (intent.isLatest) {
            const movieParams = new URLSearchParams({
              api_key: TMDB_KEY,
              language: "en-US",
              sort_by: "primary_release_date.desc",
              "primary_release_date.lte": today,
              "vote_count.gte": "1",
              with_origin_country: "US",
            });
            const tvParams = new URLSearchParams({
              api_key: TMDB_KEY,
              language: "en-US",
              sort_by: "first_air_date.desc",
              "first_air_date.lte": today,
              "vote_count.gte": "1",
              with_origin_country: "US",
            });
            if (intent.year) {
              movieParams.set("primary_release_year", intent.year);
              tvParams.set("first_air_date_year", intent.year);
            }

            const [movieRes, tvRes] = await Promise.all([
              fetch(
                `https://api.themoviedb.org/3/discover/movie?${movieParams.toString()}`,
                { signal: controller.signal }
              ),
              fetch(
                `https://api.themoviedb.org/3/discover/tv?${tvParams.toString()}`,
                { signal: controller.signal }
              ),
            ]);

            const [movieData, tvData] = await Promise.all([
              movieRes.json(),
              tvRes.json(),
            ]);

            const movies = (Array.isArray(movieData?.results) ? movieData.results : [])
              .map((m) => ({ ...m, media_type: "movie" }));

            const shows = (Array.isArray(tvData?.results) ? tvData.results : [])
              .map((t) => ({ ...t, media_type: "tv" }));

            const combined = [...movies, ...shows].sort(
              (a, b) => (b.popularity || 0) - (a.popularity || 0)
            );

            setResults(combined);
          } else {
            const searchTerm = intent.rest || query;
            const [movieRes, tvRes] = await Promise.all([
              fetch(
                `https://api.themoviedb.org/3/search/movie?api_key=${TMDB_KEY}&query=${encodeURIComponent(searchTerm)}&include_adult=false`,
                { signal: controller.signal }
              ),
              fetch(
                `https://api.themoviedb.org/3/search/tv?api_key=${TMDB_KEY}&query=${encodeURIComponent(searchTerm)}&include_adult=false`,
                { signal: controller.signal }
              ),
            ]);

            const [movieData, tvData] = await Promise.all([
              movieRes.json(),
              tvRes.json(),
            ]);

            const movies = (Array.isArray(movieData?.results) ? movieData.results : [])
              .map((m) => ({ ...m, media_type: "movie" }));

            const shows = (Array.isArray(tvData?.results) ? tvData.results : [])
              .map((t) => ({ ...t, media_type: "tv" }));

            // Sort by popularity (TMDB provides a popularity score)
            const combined = [...movies, ...shows].sort(
              (a, b) => (b.popularity || 0) - (a.popularity || 0)
            );

            setResults(combined);
          }
        }
      } catch (err) {
        if (err.name !== "AbortError") console.error("Search error:", err);
      } finally {
        setLoading(false);
      }
    };

    fetchResults();
    return () => controller.abort();
  }, [query, mode]);

  const handleSubmit = (e) => {
    e.preventDefault();
    const trimmed = inputValue.trim();
    if (trimmed.length < 2) {
      setQuery("");
      return;
    }
    if (trimmed.length >= 2) {
      addWebRecent(trimmed);
      addAppRecent("tb_recent_search", trimmed);
    }
    setQuery(trimmed);
    navigate("/search", { state: { query: trimmed } });
  };

  const handlePickRow = (text) => {
    const trimmed = (text || "").trim();
    if (!trimmed) return;
    if (trimmed.length >= 2) {
      addWebRecent(trimmed);
      addAppRecent("tb_recent_search", trimmed);
    }
    setInputValue(trimmed);
    setQuery(trimmed);
    setSuggestOpen(false);
    navigate("/search", { state: { query: trimmed } });
  };

  const filtered = (Array.isArray(results) ? results : []).filter((r) => {
    if (filter === "Movies") return r.media_type === "movie";
    if (filter === "TV Shows") return r.media_type === "tv";
    return true;
  });

  const trimmedInput = inputValue.trim();
  const hasInput = trimmedInput.length > 0;
  const showSkeleton = loading || (hasInput && trimmedInput !== query);

  // Web-only: fetch trending movies/TV when the search input is empty
  useEffect(() => {
    if (isApp || hasInput) return;
    setTrendingLoading(true);
    const controller = new AbortController();
    fetch(`https://api.themoviedb.org/3/trending/all/week?api_key=${TMDB_KEY}&language=en-US`, {
      signal: controller.signal,
    })
      .then((res) => {
        if (!res.ok) throw new Error("Trending fetch failed");
        return res.json();
      })
      .then((data) => {
        setTrending(Array.isArray(data?.results) ? data.results : []);
      })
      .catch(() => {
        // Hide the row silently on failure
        setTrending([]);
      })
      .finally(() => {
        setTrendingLoading(false);
      });
    return () => controller.abort();
  }, [isApp, hasInput, TMDB_KEY]);

  return (
    <main id="main-content" className="search-page pulldown2">
      <SEOHelmet
        title={query ? `"${query}" — Search | TobbiHub` : "Search | TobbiHub"}
        description={`Search results for "${query}" on TobbiHub. Stream HD movies and TV shows free.`}
        keywords={`${query}, movies, tv shows, TobbiHub`}
      />

      {/* Search bar */}
      <div className="search-hero">
        <h1 className="search-heading">Find something to watch</h1>
        <div style={{ position: "relative", maxWidth: "620px", margin: "0 auto" }}>
          <form className="search-form" onSubmit={handleSubmit} role="search">
            <input
              ref={inputRef}
              type="search"
              className="search-bar-input"
              placeholder="Search movies, TV shows…"
              value={inputValue}
              onChange={(e) => {
                setInputValue(e.target.value);
                setSuggestOpen(true);
              }}
              onFocus={() => setSuggestOpen(true)}
              aria-label="Search movies and TV shows"
              autoFocus
            />
            <button type="submit" className="search-bar-btn">Search</button>
          </form>
          {suggestOpen && (
            <SearchSuggestions
              query={inputValue}
              results={suggestions}
              loading={suggestLoading}
              clean={clean}
              recents={dropdownRecents}
              onRemoveRecent={removeWebRecent}
              onClearRecents={clearWebRecents}
              onPickRow={handlePickRow}
              onClose={() => setSuggestOpen(false)}
            />
          )}
        </div>
      </div>

      {/* Filter tabs + count */}
      {query && (
        <div className="search-meta">
          <div className="search-filters" role="tablist" aria-label="Filter results">
            {FILTERS.map((f) => (
              <button
                key={f}
                role="tab"
                aria-selected={filter === f}
                className={`search-filter-btn ${filter === f ? "active" : ""}`}
                onClick={() => setFilter(f)}
              >
                {f}
              </button>
            ))}
          </div>
          {!loading && (
            <p className="search-count">
              {filtered.length} result{filtered.length !== 1 ? "s" : ""} for{" "}
              <strong>"{query}"</strong>
            </p>
          )}
        </div>
      )}

      {/* Mode label */}
      {query && (
        <p className="search-mode-label">
          {mode === "nollywood"
            ? `🇳🇬 Nollywood results for: ${query}`
            : `🇺🇸 Hollywood results for: ${query}`}
        </p>
      )}

      {/* Loading skeletons */}
      {showSkeleton && (
        <div className="search-grid">
          {Array.from({ length: 10 }).map((_, i) => (
            <div key={i} className="search-card search-skeleton" aria-hidden="true">
              <div className="search-card-poster skeleton-box" />
              <div className="search-card-info">
                <div className="skeleton-line skeleton-title" />
                <div className="skeleton-line skeleton-sub" />
                <div className="skeleton-line skeleton-sub short" />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Results grid */}
      {!showSkeleton && filtered.length > 0 && (
        <div className={`search-grid${modeSwitching ? " mode-switching" : ""}`} key={`results-${mode}`}>
          {filtered.map((item) => {
            const title = item.title || item.name;
            const year = (item.release_date || item.first_air_date || "").slice(0, 4);
            const rating = item.vote_average?.toFixed(1);
            const link = item.media_type === "tv" ? `/tv/${item.id}` : `/watch/${item.id}`;
            const overview = item.overview?.slice(0, 100);

            return (
              <Link
                key={`${item.media_type}-${item.id}`}
                to={link}
                className="search-card"
                aria-label={`Watch ${title}${year ? ` (${year})` : ""}`}
              >
                <div className="search-card-poster">
                  {item.poster_path ? (
                    <img
                      src={tmdbImg(item.poster_path, "w342")}
                      srcSet={tmdbImgSrcSet(item.poster_path, ["w185", "w342"])}
                      sizes="(max-width: 767px) 185px, 342px"
                      alt={title}
                      loading="lazy"
                      decoding="async"
                    />
                  ) : (
                    <div className="search-no-poster" aria-hidden="true">
                      <span>{title}</span>
                    </div>
                  )}
                  <span className={`search-type-badge ${item.media_type}`}>
                    {item.media_type === "tv" ? "TV" : "Movie"}
                  </span>
                  {item.source === "nollywood" && (
                    <span className="source-badge nollywood">Nollywood</span>
                  )}
                </div>
                <div className="search-card-info">
                  <h3 className="search-card-title">{title}</h3>
                  <div className="search-card-meta">
                    {year && <span className="search-year">{year}</span>}
                    {rating && rating !== "0.0" && (
                      <span className="search-rating">⭐ {rating}</span>
                    )}
                  </div>
                  {overview && (
                    <p className="search-card-overview">{overview}…</p>
                  )}
                </div>
              </Link>
            );
          })}
        </div>
      )}

      {/* Empty state */}
      {!showSkeleton && hasInput && filtered.length === 0 && (
        <div className="search-empty">
{mode === "nollywood" ? (
              <>
                <p className="search-empty-title">No Nigerian results found.</p>
                <p className="search-empty-sub">Try switching to 🇺🇸 Hollywood mode for more results.</p>
              </>
            ) : (
              <>
                <p className="search-empty-title">No results for "{query}"</p>
                <p className="search-empty-sub">Try a different spelling or keyword.</p>
              </>
            )}
        </div>
      )}

      {/* Initial state (app only — web shows recent + trending below) */}
      {!hasInput && isApp && (
        <div className="search-empty">
          <p className="search-empty-title">Start typing to search</p>
          <p className="search-empty-sub">Movies, TV shows, anime — all in one place.</p>
        </div>
      )}

      {/* Web-only empty state: recent searches + trending now */}
      {!hasInput && !isApp && (
        <>
          {recentItems.length > 0 && (
            <section className="recent-searches">
              <h2 className="recent-title">Recent searches</h2>
              <div className="recent-chips">
                {recentItems.map((q) => (
                  <button
                    key={q}
                    type="button"
                    className="recent-chip"
                    onClick={() => {
                      addWebRecent(q);
                      setInputValue(q);
                      setQuery(q);
                      setSuggestOpen(false);
                      navigate("/search", { state: { query: q } });
                    }}
                  >
                    {q}
                    <button
                      type="button"
                      className="recent-remove"
                      onClick={(e) => {
                        e.stopPropagation();
                        removeWebRecent(q);
                      }}
                      aria-label={`Remove ${q}`}
                    >
                      ×
                    </button>
                  </button>
                ))}
                <button
                  type="button"
                  className="recent-clear"
                  onClick={clearWebRecents}
                >
                  Clear
                </button>
              </div>
            </section>
          )}

          <section className="trending-now">
            <h2 className="recent-title">Trending now</h2>
            <div className="trending-row">
              {trendingLoading
                ? Array.from({ length: 8 }).map((_, i) => (
                    <div key={i} className="trending-skeleton" />
                  ))
                : trending.map((item) => (
                    <div key={item.id} className="trending-item">
                      <MovieCard
                        id={item.id}
                        title={item.title || item.name}
                        name={item.name}
                        year={(item.release_date || item.first_air_date || "").slice(0, 4)}
                        image={tmdbImg(item.poster_path, "w342")}
                        imageSrcSet={tmdbImgSrcSet(item.poster_path, ["w185", "w342"])}
                        mediaType={item.media_type || (item.title ? "movie" : "tv")}
                        releaseDate={item.release_date || item.first_air_date}
                      />
                    </div>
                  ))}
            </div>
          </section>
        </>
      )}
    </main>
  );
}
