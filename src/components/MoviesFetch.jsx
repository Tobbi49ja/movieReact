import { useEffect, useState } from "react";
import MovieCard from "./MovieCard";
import Loader from "./Loader";
import { tmdbImg, tmdbImgSrcSet } from "../utils/tmdb";
import { cachedGet } from "../lib/apiCache";

const TMDB_TTL_MS = 6 * 60 * 60 * 1000;

export default function MoviesFetch({ title, apiUrl, source, modeSwitching, mode, hideTypeBadge = false }) {
  const [movies, setMovies] = useState([]);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [hasMore, setHasMore] = useState(true);

  const loadMovies = async (pageNum) => {
    try {
      setLoading(true);
      const url = new URL(apiUrl);
      url.searchParams.set("page", pageNum);
      const fullUrl = url.toString();
      const data = await cachedGet(fullUrl, () => fetch(fullUrl).then((res) => {
        if (!res.ok) throw new Error("Network response was not ok");
        return res.json();
      }), {
        ttlMs: TMDB_TTL_MS,
      });
      if (!data) throw new Error("No data returned");

      const results = Array.isArray(data?.results) ? data.results : [];

      const tenYearsAgo = new Date();
      tenYearsAgo.setFullYear(tenYearsAgo.getFullYear() - 10);

      const filtered = results.filter(
        (item) => {
          if (!item.poster_path) return false;
          if (!item.title && !item.name) return false;
          // Only filter by age on first page; old movies appear on Load More
          if (pageNum > 1) return true;
          const dateStr = item.release_date || item.first_air_date;
          if (!dateStr) return true;
          const itemDate = new Date(dateStr);
          return itemDate >= tenYearsAgo;
        }
      );

      if (filtered.length === 0) {
        setHasMore(false);
        return;
      }

      // append new results
      setMovies((prev) => {
        const seen = new Map(prev.map((item) => [item.id, item]));
        filtered.forEach((item) => {
          if (!seen.has(item.id)) seen.set(item.id, item);
        });
        return Array.from(seen.values());
      });
    } catch (err) {
      console.error("Error fetching movies:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    // reset when apiUrl changes
    setMovies([]);
    setPage(1);
    setHasMore(true);
    loadMovies(1);
  }, [apiUrl]);

  const handleLoadMore = () => {
    const nextPage = page + 1;
    setPage(nextPage);
    loadMovies(nextPage);
  };

  // Nollywood empty state: first page returned 0 valid results
  const showNollywoodEmpty =
    mode === "nollywood" && movies.length === 0 && !loading && !hasMore;

  return (
    <section className="movies-section">
      <h2 className="section-title">{title}</h2>

      {showNollywoodEmpty ? (
        <div style={{
          textAlign: "center",
          padding: "60px 20px",
          color: "#888"
        }}>
          <div style={{fontSize: "3rem"}}>🎬</div>
          <p style={{marginTop: "12px", fontSize: "1rem"}}>
            No Nigerian content found in this category.
          </p>
          <p style={{fontSize: "0.85rem", color: "#666"}}>
            Switch to 🇺🇸 Hollywood for more options.
          </p>
        </div>
      ) : movies.length === 0 && mode === "hollywood" ? (
        <p className="no-more">No more movies to show</p>
      ) : (
        <>
          <div className={`movies-grid${modeSwitching ? " mode-switching" : ""}`}>
            {(Array.isArray(movies) ? movies : []).map((movie) => (
              <MovieCard
                key={`${movie.media_type ?? "m"}-${movie.id}`}
                id={movie.id}
                title={movie.title || movie.name}
                year={
                  movie.release_date?.split("-")[0] ||
                  movie.first_air_date?.split("-")[0] ||
                  "N/A"
                }
                image={tmdbImg(movie.poster_path, "w342")}
                imageSrcSet={tmdbImgSrcSet(movie.poster_path, ["w185", "w342"])}
                mediaType={movie.media_type || (movie.title ? "movie" : "tv")}
                releaseDate={movie.release_date || movie.first_air_date}
                source={source}
                hideTypeBadge={hideTypeBadge}
              />
            ))}
          </div>

          {loading && <Loader />}
          {!loading && hasMore && (
            <button onClick={handleLoadMore} className="load-more-btn">
              Load More
            </button>
          )}
          {!hasMore && <p className="no-more">No more movies to show</p>}
        </>
      )}
    </section>
  );
}
