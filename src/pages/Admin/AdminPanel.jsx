import { useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import axios from "axios";
import toast from "react-hot-toast";
import { useAuth } from "../../context/AuthContext";
import SEOHelmet from "../../components/seo/SEOHelmet";
import Loader from "../../components/Loader";
import AdminComplaints from "../../components/AdminComplaints";

const BACKEND_URL =
  import.meta.env.VITE_BACKEND_URL ||
  (import.meta.env.DEV
    ? "http://localhost:3001"
    : "https://moviereact-zzye.onrender.com");

const PRESET_LABELS = { whatsapp: 'WhatsApp', telegram: 'Telegram', email: 'Email', social: '', other: '' };

export default function AdminPanel() {
  const { user, token } = useAuth();
  const [tab, setTab] = useState("overview");
  const [stats, setStats] = useState(null);
  const [trackingStats, setTrackingStats] = useState(null);
  const [trackingStatsLoading, setTrackingStatsLoading] = useState(false);
  const [users, setUsers] = useState([]);
  const [userPage, setUserPage] = useState(1);
  const [userPages, setUserPages] = useState(1);
  const [comments, setComments] = useState([]);
  const [commentPage, setCommentPage] = useState(1);
  const [commentPages, setCommentPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [appConfig, setAppConfig] = useState({
    latestVersionName: '',
    latestVersionCode: 1,
    apkUrl: '',
    updateNotice: '',
    coffeeUrl: '',
    contactEmail: '',
    operatorName: '',
    externalLinks: [],
  });
  const [appMsg, setAppMsg] = useState(null); // {type:'ok'|'err', text}
  const [legalDoc, setLegalDoc] = useState("terms");
  const [legalContent, setLegalContent] = useState("");
  const [legalLoading, setLegalLoading] = useState(false);
  const [legalMsg, setLegalMsg] = useState(null);
  const [nForm, setNForm] = useState({
    title:'', year:'', genre:'', posterUrl:'',
    streamUrl:'', downloadUrl:'', tmdbId:'', language:'en'
  });
  const [notifForm, setNotifForm] = useState({ title:'', body:'', type:'announcement', link:'', push: true });
  const [notifMsg, setNotifMsg] = useState(null);
  const [notifications, setNotifications] = useState([]);
  const [faqs, setFaqs] = useState([]);
  const [faqForm, setFaqForm] = useState({ question: '', answer: '', order: 0, published: true });
  const [editingFaq, setEditingFaq] = useState(null);
  const [faqMsg, setFaqMsg] = useState(null);
  const [faqDeleteId, setFaqDeleteId] = useState(null);

  const handleAddNollywood = async (e) => {
    e.preventDefault();
    try {
      await axios.post(`${BACKEND_URL}/api/nollywood/manual`, nForm,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      toast.success('Movie added!');
      setNForm({ title:'', year:'', genre:'', posterUrl:'',
        streamUrl:'', downloadUrl:'', tmdbId:'', language:'en' });
    } catch(err) {
      toast.error(err.response?.data?.error || 'Failed to add movie');
    }
  };

  const headers = { Authorization: `Bearer ${token}` };

  // Not logged in / not admin → home
  if (!user) return <Loader />;
  if (user.role !== "admin") return <Navigate to="/" replace />;

  const fetchStats = async () => {
    try {
      const res = await axios.get(`${BACKEND_URL}/api/admin/stats`, { headers });
      setStats(res.data);
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to load stats");
    }
  };

  const fetchTrackingStats = async () => {
    setTrackingStatsLoading(true);
    try {
      const res = await axios.get(`${BACKEND_URL}/api/stats/summary`, { headers });
      setTrackingStats(res.data);
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to load tracking stats");
    } finally {
      setTrackingStatsLoading(false);
    }
  };

  const fetchUsers = async (page) => {
    try {
      const res = await axios.get(`${BACKEND_URL}/api/admin/users?page=${page}&limit=20`, { headers });
      setUsers(res.data.users);
      setUserPages(res.data.pages);
      setUserPage(res.data.page);
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to load users");
    }
  };

  const fetchComments = async (page) => {
    try {
      const res = await axios.get(`${BACKEND_URL}/api/admin/comments?page=${page}&limit=20`, { headers });
      setComments(res.data.comments);
      setCommentPages(res.data.pages);
      setCommentPage(res.data.page);
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to load comments");
    }
  };

  const fetchAppConfig = async () => {
    try {
      const res = await axios.get(`${BACKEND_URL}/api/app-config`, { headers });
      const d = res.data?.data || {};
      setAppConfig({
        latestVersionName: d.latestVersionName || '',
        latestVersionCode: d.latestVersionCode || 1,
        apkUrl: d.apkUrl || '',
        updateNotice: d.updateNotice || '',
        coffeeUrl: d.coffeeUrl || '',
        contactEmail: d.contactEmail || '',
        operatorName: d.operatorName || '',
        externalLinks: Array.isArray(d.externalLinks) ? d.externalLinks : [],
      });
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to load app config');
    }
  };

  const fetchLegal = async () => {
    setLegalLoading(true);
    try {
      const res = await axios.get(`${BACKEND_URL}/api/legal/${legalDoc}`, { headers });
      const d = res.data?.data || {};
      setLegalContent(d.content || '');
      setLegalLoading(false);
    } catch (err) {
      setLegalLoading(false);
      toast.error(err.response?.data?.error || 'Failed to load legal page');
    }
  };

  const handleSaveLegal = async (e) => {
    e.preventDefault();
    try {
      const res = await axios.put(`${BACKEND_URL}/api/legal/${legalDoc}`, { content: legalContent }, { headers });
      setLegalMsg({ type: 'ok', text: 'Saved.' });
    } catch (err) {
      setLegalMsg({ type: 'err', text: err.response?.data?.error || 'Save failed' });
    }
  };

  const handleSaveAppConfig = async (e) => {
    e.preventDefault();
    if (!Number.isInteger(Number(appConfig.latestVersionCode)) || Number(appConfig.latestVersionCode) < 1) {
      setAppMsg({type:'err', text:'Version code must be a whole number, 1 or higher'});
      return;
    }
    try {
      const res = await axios.put(`${BACKEND_URL}/api/app-config`, {
        ...appConfig,
        latestVersionCode: Number(appConfig.latestVersionCode),
      }, { headers });
      const d = res.data?.data || {};
      setAppConfig({
        latestVersionName: d.latestVersionName || '',
        latestVersionCode: d.latestVersionCode || 1,
        apkUrl: d.apkUrl || '',
        updateNotice: d.updateNotice || '',
        coffeeUrl: d.coffeeUrl || '',
        contactEmail: d.contactEmail || '',
        operatorName: d.operatorName || '',
        externalLinks: Array.isArray(d.externalLinks) ? d.externalLinks : [],
      });
      setAppMsg({type:'ok', text:'Saved. The app picks this up within about a minute.'});
    } catch (err) {
      setAppMsg({type:'err', text: err.response?.data?.error || 'Save failed'});
    }
  };

  const addLink = (kind = 'other') => setAppConfig((c) => ({
    ...c, externalLinks: [...(c.externalLinks || []), { label: PRESET_LABELS[kind] || '', url: '', kind }]
  }));
  const removeLink = (i) => setAppConfig((c) => ({
    ...c, externalLinks: c.externalLinks.filter((_, idx) => idx !== i)
  }));
  const updateLink = (i, field, val) => setAppConfig((c) => {
    const links = [...c.externalLinks];
    links[i] = { ...links[i], [field]: val };
    return { ...c, externalLinks: links };
  });
  useEffect(() => {
    setLoading(true);
    if (tab === "overview") fetchStats();
    if (tab === "tracking") fetchTrackingStats();
    if (tab === "users") fetchUsers(1);
    if (tab === "comments") fetchComments(1);
    if (tab === "app") fetchAppConfig();
    if (tab === "app") fetchLegal();
    if (tab === "notify") fetchNotifications();
    if (tab === "faq") fetchFaqs();
    setLoading(false);
  }, [tab]);

  const fetchFaqs = async () => {
    try {
      const res = await axios.get(`${BACKEND_URL}/api/faq/all`, { headers });
      setFaqs(res.data?.data || []);
    } catch (err) {
      setFaqMsg({ type: 'err', text: err.response?.data?.error || 'Failed to load FAQ' });
    }
  };

  const handlePromote = async (userId) => {
    try {
      await axios.put(`${BACKEND_URL}/api/admin/users/${userId}/promote`, {}, { headers });
      toast.success("User promoted to admin");
      fetchUsers(userPage);
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to promote user");
    }
  };

  const handleDemote = async (userId) => {
    try {
      await axios.put(`${BACKEND_URL}/api/admin/users/${userId}/demote`, {}, { headers });
      toast.success("User demoted");
      fetchUsers(userPage);
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to demote user");
    }
  };

  const handleDeleteUser = async (userId) => {
    if (!window.confirm("Delete this user? This cannot be undone.")) return;
    try {
      await axios.delete(`${BACKEND_URL}/api/admin/users/${userId}`, { headers });
      toast.success("User deleted");
      fetchUsers(userPage);
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to delete user");
    }
  };

  const handleDeleteComment = async (commentId) => {
    if (!window.confirm("Delete this comment? This cannot be undone.")) return;
    try {
      await axios.delete(`${BACKEND_URL}/api/admin/comments/${commentId}`, { headers });
      toast.success("Comment deleted");
      fetchComments(commentPage);
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to delete comment");
    }
  };

  const fetchNotifications = async () => {
    try {
      const res = await axios.get(`${BACKEND_URL}/api/notifications?limit=20`);
      setNotifications(res.data?.items || []);
    } catch (err) {
      toast.error(err.response?.data?.error || "Failed to load notifications");
    }
  };

  const handleSendNotification = async (e) => {
    e.preventDefault();
    try {
      const res = await axios.post(`${BACKEND_URL}/api/notifications`, notifForm, { headers });
      const pushRes = res.data?.push;
      let pushText = 'Notification saved';
      if (pushRes?.skipped) {
        pushText = 'Saved. Push not sent: push is not configured on the server.';
      } else if (pushRes?.error) {
        pushText = 'Saved, but sending the push failed.';
      } else if (pushRes) {
        pushText = `Sent to ${pushRes.sent} devices (${pushRes.failed} failed)`;
      }
      setNotifMsg({ type: 'ok', text: pushText });
      setNotifForm({ title: '', body: '', type: 'announcement', link: '', push: true });
      fetchNotifications();
    } catch (err) {
      setNotifMsg({ type: 'err', text: err.response?.data?.error || 'Failed to send notification' });
    }
  };

  const handleDeleteNotification = async (id) => {
    if (!window.confirm("Delete this notification?")) return;
    try {
      await axios.delete(`${BACKEND_URL}/api/notifications/${id}`, { headers });
      toast.success("Notification deleted");
      fetchNotifications();
    } catch (err) {
      toast.error(err.response?.data?.error || "Failed to delete notification");
    }
  };

  const formatDate = (d) =>
    d ? new Date(d).toLocaleDateString() : "—";

  const statCards = stats
    ? [
        { label: "Total Users", value: stats.users },
        { label: "Comments", value: stats.comments },
        { label: "Reactions", value: stats.reactions },
        { label: "Watchlist Saves", value: stats.watchlistItems },
        { label: "Ratings", value: stats.ratings },
      ]
    : [];

  return (
    <main id="main-content" className="admin-page pulldown2">
      <SEOHelmet title="Admin Panel | Tobbihub" description="TobbiHub admin dashboard." />

      <h1 className="section-title">Admin Panel</h1>

      <div className="admin-tabs" role="tablist" aria-label="Admin sections">
        <button
          className={`admin-tab ${tab === "overview" ? "active" : ""}`}
          onClick={() => setTab("overview")}
          role="tab"
          aria-selected={tab === "overview"}
        >
          Overview
        </button>
        <button
          className={`admin-tab ${tab === "tracking" ? "active" : ""}`}
          onClick={() => setTab("tracking")}
          role="tab"
          aria-selected={tab === "tracking"}
        >
          Stats
        </button>
        <button
          className={`admin-tab ${tab === "users" ? "active" : ""}`}
          onClick={() => setTab("users")}
          role="tab"
          aria-selected={tab === "users"}
        >
          Users
        </button>
        <button
          className={`admin-tab ${tab === "comments" ? "active" : ""}`}
          onClick={() => setTab("comments")}
          role="tab"
          aria-selected={tab === "comments"}
        >
          Comments
        </button>
        <button
          className={`admin-tab ${tab === "app" ? "active" : ""}`}
          onClick={() => setTab("app")}
          role="tab"
          aria-selected={tab === "app"}
        >
          App & Links
        </button>
        <button
          className={`admin-tab ${tab === "nollywood" ? "active" : ""}`}
          onClick={() => setTab("nollywood")}
          role="tab"
          aria-selected={tab === "nollywood"}
        >
          Nollywood
        </button>
        <button
          className={`admin-tab ${tab === "notify" ? "active" : ""}`}
          onClick={() => setTab("notify")}
          role="tab"
          aria-selected={tab === "notify"}
        >
          Notifications
        </button>
        <button
          className={`admin-tab ${tab === "faq" ? "active" : ""}`}
          onClick={() => setTab("faq")}
          role="tab"
          aria-selected={tab === "faq"}
        >
          FAQ
        </button>
        <button
          className={`admin-tab ${tab === "complaints" ? "active" : ""}`}
          onClick={() => setTab("complaints")}
          role="tab"
          aria-selected={tab === "complaints"}
        >
          Complaints
        </button>
      </div>

      {tab === "complaints" ? (
        <AdminComplaints />
      ) : (<>
      {loading && !stats && !users.length && !comments.length ? (
        <Loader />
      ) : tab === "tracking" ? (
        <section className="admin-section" aria-label="Stats">
          <div className="admin-stats-toolbar">
            <button
              className="admin-btn"
              onClick={fetchTrackingStats}
              disabled={trackingStatsLoading}
              aria-label="Refresh stats"
            >
              {trackingStatsLoading ? "Refreshing…" : "Refresh"}
            </button>
          </div>
          {trackingStatsLoading && !trackingStats && (
            <p className="admin-stats-loading" role="status">Loading stats…</p>
          )}
          <div className="admin-stats-grid admin-tracking-grid">
            {[
              { title: "Website visits", key: "visit", hasUniqueDevices: true },
              { title: "App opens", key: "app_open", hasUniqueDevices: true },
              { title: "APK downloads", key: "apk_download", hasUniqueDevices: false },
            ].map((card) => {
              const values = trackingStats?.[card.key] || {};
              const periods = [
                { label: "Total", key: "total" },
                { label: "Today", key: "today" },
                { label: "7 days", key: "last7Days" },
                { label: "30 days", key: "last30Days" },
              ];

              return (
                <article className="stat-card admin-tracking-card" key={card.key}>
                  <h2 className="admin-tracking-title">{card.title}</h2>
                  <div className="admin-table-wrap">
                    <table className="admin-table admin-tracking-table">
                      <thead>
                        <tr>
                          <th>Period</th>
                          <th>Count</th>
                          {card.hasUniqueDevices && <th>Unique devices</th>}
                        </tr>
                      </thead>
                      <tbody>
                        {periods.map((period) => (
                          <tr key={period.key}>
                            <td data-label="Period">{period.label}</td>
                            <td data-label="Count">{values[period.key] ?? "—"}</td>
                            {card.hasUniqueDevices && (
                              <td data-label="Unique devices">
                                {values.uniqueDeviceIds?.[period.key] ?? "—"}
                              </td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      ) : tab === "overview" ? (
        <div className="admin-stats-grid">
          {statCards.map((card) => (
            <div key={card.label} className="stat-card">
              <span className="stat-value">{card.value}</span>
              <span className="stat-label">{card.label}</span>
          </div>
          ))}
        </div>
      ) : tab === "users" ? (
        <section className="admin-section" aria-label="Users">
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Email</th>
                  <th>Role</th>
                  <th>Joined</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u._id}>
                    <td data-label="Name">{u.name}</td>
                    <td data-label="Email">{u.email}</td>
                    <td data-label="Role">
                      <span className={`role-badge role-${u.role}`}>{u.role}</span>
                    </td>
                    <td data-label="Joined">{formatDate(u.createdAt)}</td>
                    <td data-label="Actions" className="admin-actions">
                      {u._id !== user._id ? (
                        <>
                          {u.role !== "admin" ? (
                            <button className="admin-btn" onClick={() => handlePromote(u._id)}>
                              Promote
                            </button>
                          ) : (
                            <button className="admin-btn" onClick={() => handleDemote(u._id)}>
                              Demote
                            </button>
                          )}
                          <button className="admin-btn admin-btn-danger" onClick={() => handleDeleteUser(u._id)}>
                            Delete
                          </button>
                        </>
                      ) : (
                        <span className="role-badge">you</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="admin-pagination">
            <button
              className="admin-btn"
              disabled={userPage <= 1}
              onClick={() => fetchUsers(userPage - 1)}
            >
              Prev
            </button>
            <span>Page {userPage} of {userPages}</span>
            <button
              className="admin-btn"
              disabled={userPage >= userPages}
              onClick={() => fetchUsers(userPage + 1)}
            >
              Next
            </button>
          </div>
        </section>
      ) : tab === "app" ? (
        <section className="admin-section" aria-label="App & Links">
          <form onSubmit={handleSaveAppConfig} className="admin-nollywood-form">
            <input placeholder="Latest version name (e.g. 1.1)" value={appConfig.latestVersionName}
              onChange={e => setAppConfig({...appConfig, latestVersionName: e.target.value})} />
            <input placeholder="Version code (whole number, higher than installed)" type="number" value={appConfig.latestVersionCode}
              onChange={e => setAppConfig({...appConfig, latestVersionCode: Number(e.target.value)})} />
            <input placeholder="APK URL (e.g. /app/tobbihub.apk)" value={appConfig.apkUrl}
              onChange={e => setAppConfig({...appConfig, apkUrl: e.target.value})} />
            <input placeholder="Update notice (shown in the app marquee)" value={appConfig.updateNotice}
              onChange={e => setAppConfig({...appConfig, updateNotice: e.target.value})} />
            <h3>Support and legal</h3>
            <input placeholder="Buy Me a Coffee link" value={appConfig.coffeeUrl}
              onChange={e => setAppConfig({...appConfig, coffeeUrl: e.target.value})} />
            <input placeholder="Contact email" value={appConfig.contactEmail}
              onChange={e => setAppConfig({...appConfig, contactEmail: e.target.value})} />
            <input placeholder="Operator name" value={appConfig.operatorName}
              onChange={e => setAppConfig({...appConfig, operatorName: e.target.value})} />
            <h3>Legal pages</h3>
            <select value={legalDoc}
              onChange={e => { setLegalDoc(e.target.value); fetchLegal(); }}
              style={{ marginBottom: 8, padding: 6, width: '100%', boxSizing: 'border-box' }}
            >
              <option value="terms">Terms of Use</option>
              <option value="privacy">Privacy Policy</option>
              <option value="copyright">Copyright &amp; takedown</option>
            </select>
            <textarea
              placeholder="Blank line = new paragraph. Start a line with ## for a heading. {operator} and {email} are filled from the card above. Leave empty to use the built-in default text."
              value={legalContent}
              onChange={e => setLegalContent(e.target.value)}
              rows={8}
              style={{ width: '100%', boxSizing: 'border-box', marginBottom: 8 }}
            />
            <button
              type="button"
              onClick={handleSaveLegal}
              disabled={legalLoading}
              className="admin-btn"
            >
              {legalLoading ? "Saving…" : "Save"}
            </button>
            {legalMsg && <p role="status" className={legalMsg.type === 'ok' ? 'admin-msg-ok' : 'admin-msg-err'}>{legalMsg.text}</p>}
            <h3>External Links</h3>
            {(appConfig.externalLinks || []).map((l, i) => (
              <div key={i} className="admin-link-row">
                <input placeholder="Label (e.g. WhatsApp)" value={l.label} onChange={e => updateLink(i, 'label', e.target.value)} />
                <input placeholder="https://wa.me/234XXXXXXXXXX" value={l.url} onChange={e => updateLink(i, 'url', e.target.value)} />
                <select value={l.kind} onChange={e => updateLink(i, 'kind', e.target.value)}>
                  {['whatsapp','telegram','email','social','other'].map(k => <option key={k} value={k}>{k}</option>)}
                </select>
                <button type="button" className="admin-btn admin-btn-danger" onClick={() => removeLink(i)}>Remove</button>
              </div>
            ))}
            {appMsg && <p role="status" className={appMsg.type === 'ok' ? 'admin-msg-ok' : 'admin-msg-err'}>{appMsg.text}</p>}
            <div className="admin-link-actions">
              <button type="button" className="admin-btn" onClick={() => addLink('whatsapp')}>Add WhatsApp</button>
              <button type="button" className="admin-btn" onClick={() => addLink('telegram')}>Add Telegram</button>
              <button type="button" className="admin-btn" onClick={() => addLink('social')}>Add Social</button>
              <button type="button" className="admin-btn" onClick={() => addLink('other')}>Add Other</button>
              <button type="submit" className="admin-btn">Save</button>
            </div>
          </form>
        </section>
      ) : tab === "nollywood" ? (
        <section className="admin-section">
          <h2>Add Nollywood Movie</h2>
          <form className="admin-nollywood-form" onSubmit={handleAddNollywood}>
            <input placeholder="Title *" value={nForm.title}
              onChange={e => setNForm({...nForm, title: e.target.value})} required />
            <input placeholder="Year" value={nForm.year}
              onChange={e => setNForm({...nForm, year: e.target.value})} />
            <input placeholder="Genre (e.g. Drama, Comedy)" value={nForm.genre}
              onChange={e => setNForm({...nForm, genre: e.target.value})} />
            <input placeholder="Poster URL" value={nForm.posterUrl}
              onChange={e => setNForm({...nForm, posterUrl: e.target.value})} />
            <input placeholder="Stream URL" value={nForm.streamUrl}
              onChange={e => setNForm({...nForm, streamUrl: e.target.value})} />
            <input placeholder="Download URL" value={nForm.downloadUrl}
              onChange={e => setNForm({...nForm, downloadUrl: e.target.value})} />
            <input placeholder="TMDB ID (if known)" value={nForm.tmdbId}
              onChange={e => setNForm({...nForm, tmdbId: e.target.value})} />
            <select value={nForm.language}
              onChange={e => setNForm({...nForm, language: e.target.value})}>
              <option value="en">English</option>
              <option value="yo">Yoruba</option>
              <option value="ig">Igbo</option>
              <option value="ha">Hausa</option>
            </select>
            <button type="submit" className="admin-btn">Add Movie</button>
          </form>
        </section>
      ) : tab === "notify" ? (
        <section className="admin-section" aria-label="Notify">
          <form className="admin-nollywood-form" onSubmit={handleSendNotification}>
            <input placeholder="Title" maxLength={80} value={notifForm.title}
              onChange={e => setNotifForm({ ...notifForm, title: e.target.value })} required />
            <input placeholder="Body" maxLength={280} value={notifForm.body}
              onChange={e => setNotifForm({ ...notifForm, body: e.target.value })} required />
            <select value={notifForm.type}
              onChange={e => setNotifForm({ ...notifForm, type: e.target.value })}>
              <option value="announcement">Announcement</option>
              <option value="movie">Movie</option>
              <option value="update">Update</option>
            </select>
            <input placeholder="/watch/123 or https://…, optional" value={notifForm.link}
              onChange={e => setNotifForm({ ...notifForm, link: e.target.value })} />
            <label><input type="checkbox" checked={notifForm.push} onChange={e => setNotifForm({ ...notifForm, push: e.target.checked })} /> Also send as push notification</label>
            <button type="submit" className="admin-btn">Send</button>
          </form>
          {notifMsg && <p role="status" className={notifMsg.type === 'ok' ? 'admin-msg-ok' : 'admin-msg-err'}>{notifMsg.text}</p>}
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Title</th>
                  <th>Type</th>
                  <th>Date</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {notifications.map((n) => (
                  <tr key={n._id}>
                    <td data-label="Title">{n.title}</td>
                    <td data-label="Type">
                      <span className="role-badge role-comment">{n.type}</span>
                    </td>
                    <td data-label="Date">{formatDate(n.createdAt)}</td>
                    <td data-label="Actions" className="admin-actions">
                      <button className="admin-btn admin-btn-danger" onClick={() => handleDeleteNotification(n._id)}>
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : tab === "faq" ? (
        <section className="admin-section" aria-label="FAQ">
          <form className="admin-nollywood-form" onSubmit={async (e) => {
            e.preventDefault();
            try {
              if (editingFaq) {
                await axios.put(`${BACKEND_URL}/api/faq/${editingFaq}`, faqForm, { headers });
              } else {
                await axios.post(`${BACKEND_URL}/api/faq`, faqForm, { headers });
              }
              setEditingFaq(null);
              setFaqForm({ question: '', answer: '', order: 0, published: true });
              fetchFaqs();
            } catch (err) {
              setFaqMsg({ type: 'err', text: err.response?.data?.error || 'Failed' });
            }
          }}>
            <input placeholder="Question" value={faqForm.question} onChange={e => setFaqForm({ ...faqForm, question: e.target.value })} required />
            <textarea placeholder="Answer" value={faqForm.answer} onChange={e => setFaqForm({ ...faqForm, answer: e.target.value })} required />
            <input type="number" placeholder="Order" value={faqForm.order} onChange={e => setFaqForm({ ...faqForm, order: Number(e.target.value) })} />
            <label><input type="checkbox" checked={faqForm.published} onChange={e => setFaqForm({ ...faqForm, published: e.target.checked })} /> Published</label>
            <button type="submit" className="admin-btn">{editingFaq ? 'Update' : 'Add'}</button>
          </form>
          {faqMsg && <p className="admin-msg-err">{faqMsg.text}</p>}
          <div className="admin-table-wrap">
            <table className="admin-table">
              <tbody>
                {faqs.map((f, i) => (
                  <tr key={f._id}>
                    <td>{f.question}</td>
                    <td>{f.published ? 'Yes' : 'No'}</td>
                    <td>
                      <button onClick={() => { setEditingFaq(f._id); setFaqForm({ question: f.question, answer: f.answer, order: f.order, published: f.published }); }}>Edit</button>
                      {faqDeleteId === f._id ? (
                        <>
                          <button onClick={async () => { await axios.delete(`${BACKEND_URL}/api/faq/${f._id}`, { headers }); setFaqDeleteId(null); fetchFaqs(); }}>Confirm</button>
                          <button onClick={() => setFaqDeleteId(null)}>Cancel</button>
                        </>
                      ) : (
                        <button onClick={() => setFaqDeleteId(f._id)}>Delete</button>
                      )}
                      <button onClick={async () => { await axios.put(`${BACKEND_URL}/api/faq/${f._id}`, { published: !f.published }, { headers }); fetchFaqs(); }}>Toggle</button>
                      <button disabled={i === 0} onClick={async () => { const prev = faqs[i-1]; await axios.put(`${BACKEND_URL}/api/faq/${f._id}`, { order: prev.order }, { headers }); await axios.put(`${BACKEND_URL}/api/faq/${prev._id}`, { order: f.order }, { headers }); fetchFaqs(); }}>Up</button>
                      <button disabled={i === faqs.length-1} onClick={async () => { const next = faqs[i+1]; await axios.put(`${BACKEND_URL}/api/faq/${f._id}`, { order: next.order }, { headers }); await axios.put(`${BACKEND_URL}/api/faq/${next._id}`, { order: f.order }, { headers }); fetchFaqs(); }}>Down</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : (
        <section className="admin-section" aria-label="Comments">
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Username</th>
                  <th>Comment</th>
                  <th>Type</th>
                  <th>Date</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {comments.map((c) => (
                  <tr key={c._id}>
                    <td data-label="Username">{c.username}</td>
                    <td data-label="Comment" className="comment-cell">
                      {c.comment?.length > 80 ? c.comment.substring(0, 80) + "…" : c.comment}
                    </td>
                    <td data-label="Type">
                      <span className="role-badge role-comment">{c.contentType}</span>
                    </td>
                    <td data-label="Date">{formatDate(c.createdAt)}</td>
                    <td data-label="Actions" className="admin-actions">
                      <button className="admin-btn admin-btn-danger" onClick={() => handleDeleteComment(c._id)}>
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="admin-pagination">
            <button
              className="admin-btn"
              disabled={commentPage <= 1}
              onClick={() => fetchComments(commentPage - 1)}
            >
              Prev
            </button>
            <span>Page {commentPage} of {commentPages}</span>
            <button
              className="admin-btn"
              disabled={commentPage >= commentPages}
              onClick={() => fetchComments(commentPage + 1)}
            >
              Next
            </button>
          </div>
        </section>
      )}
      </>)}
    </main>
  );
}
