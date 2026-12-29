import { Routes, Route } from "react-router-dom";
import { Toaster } from "react-hot-toast";
import Footer from "./components/Footer";
import ScrollToTop from "./components/ScrollToTop";
import Sidebar from "./components/Sidebar";
import { ContentModeProvider } from "./context/ContentModeContext";
import ErrorBoundary from "./components/ErrorBoundary";
import { AuthProvider } from "./context/AuthContext";
import React, { Suspense, lazy, useEffect } from "react";
import { Capacitor } from "@capacitor/core";
import { initDownloader } from "./lib/downloader";
import { initNotifications } from "./lib/notify";

import useScrollGlow from "./hooks/useScrollGlow";


// pages
const Home = lazy(() => import("./pages/Home"));
const Movies = lazy(() => import("./pages/Movies"));
const TvShows = lazy(() => import("./pages/TvShows"));
const GenrePage = lazy(() => import("./pages/Genres/GenrePage"));
const SearchResults = lazy(() => import("./pages/SearchResults"));
const WatchPage = lazy(() => import("./pages/WatchPage"));
const TVShowWatchPage = lazy(() => import("./pages/TVShowWatchPage"));
const Sitemap = lazy(() => import("./pages/Sitemap"));
const Legal = lazy(() => import("./pages/Legal"));
const Contact = lazy(() => import("./pages/Contact"));
const Faq = lazy(() => import("./pages/Faq"));
const About = lazy(() => import("./pages/About"));
const History = lazy(() => import("./pages/History"));
const ErrorPage = lazy(() => import("./pages/ErrorPage"));
const Login = lazy(() => import("./pages/Login"));
const Register = lazy(() => import("./pages/Register"));
const Watchlist = lazy(() => import("./pages/Watchlist"));
const Downloads = lazy(() => import("./pages/Downloads"));
const AdminPanel = lazy(() => import("./pages/Admin/AdminPanel"));
const LiveTV = lazy(() => import("./pages/LiveTV"));
const Settings = lazy(() => import("./pages/Settings"));
const Notifications = lazy(() => import("./pages/Notifications"));
const Support = lazy(() => import("./pages/Support"));

// SEO
import SEOHelmet from "./components/seo/SEOHelmet";

import UpdateOverlay from "./components/UpdateOverlay";
import UpdateMarquee from "./components/UpdateMarquee";
import InstallPrompt from "./components/InstallPrompt";
import AppNetworkBanner from "./components/AppNetworkBanner";
import AppBackButton from "./components/AppBackButton";
import BottomNav from './components/BottomNav';
import AppPageTransition from "./components/AppPageTransition";
import SkeletonPosterCard from "./components/SkeletonPosterCard";
import { isApp } from "./lib/platform";
import './styles/sidebar.css';

function App() {
    useScrollGlow();
    useEffect(() => {
      if (Capacitor.isNativePlatform()) {
        initDownloader();
        initNotifications();
      }
    }, []);
  return (
    <ContentModeProvider>
      <>
        {/* Global SEO defaults */}
        <SEOHelmet
          title="Tobbihub - Watch Free Movies & TV Shows Online"
          description="Stream HD movies and TV shows for free on Tobbihub. No ads, no sign-up, just entertainment."
          keywords="Tobbihub, free movies, watch TV shows online, HD streaming"
        />

        <ScrollToTop />
        <Toaster position="top-center" toastOptions={{ style: { background: "#1a1a1a", color: "#fff" } }} />
        <Sidebar />
        <BottomNav />

        <main className="app-with-sidebar">
          <AppBackButton />
          {isApp ? <UpdateOverlay /> : <UpdateMarquee />}
          <InstallPrompt />
          <AppNetworkBanner />
          <Suspense fallback={
            isApp ? (
              <div style={{minHeight:'60vh',display:'flex',alignItems:'center',justifyContent:'center',color:'#aaa'}}>Loading...</div>
            ) : (
              <div className="skeleton-loading">
                <div className="skeleton-grid">
                  {[...Array(6)].map((_, i) => <SkeletonPosterCard key={i} />)}
                </div>
              </div>
            )
          }>
<ErrorBoundary>
          <AppPageTransition>
          <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/movies" element={<Movies />} />
          <Route path="/tvshows" element={<TvShows />} />
          <Route path="/search" element={<SearchResults />} />

          <Route path="/livetv" element={<LiveTV />} />

          {/* Genres */}
          <Route path="/genres/:genre" element={<GenrePage />} />

          {/* Others */}
          <Route path="/sitemap" element={<Sitemap />} />
          <Route path="/terms" element={<Legal doc="terms" />} />
          <Route path="/privacy" element={<Legal doc="privacy" />} />
          <Route path="/copyright" element={<Legal doc="copyright" />} />
          <Route path="/contact" element={<Contact />} />
          <Route path="/faq" element={<Faq />} />
          <Route path="/support" element={<Support />} />
          <Route path="/about" element={<About />} />
          <Route path="/history" element={<History />} />
          <Route path="/watch/:id" element={<WatchPage />} />
          <Route path="/tv/:id" element={<TVShowWatchPage />} />

          {/* Auth */}
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/watchlist" element={<Watchlist />} />
          <Route path="/downloads" element={<Downloads />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/notifications" element={<Notifications />} />

          {/* Admin */}
          <Route path="/admin" element={<AdminPanel />} />

          {/* 404 */}
          <Route path="*" element={<ErrorPage />} />
          </Routes>
          </AppPageTransition>
          </ErrorBoundary>
          </Suspense>
        <Footer />
        </main>
      </>
    </ContentModeProvider>
  );
}

export default App;