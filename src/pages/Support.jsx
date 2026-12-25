import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import SEOHelmet from "../components/seo/SEOHelmet";
import { useAuth } from "../context/AuthContext";
import { create, listMine } from "../lib/complaints";
import { markComplaintReplySeen } from "../hooks/useNotifications";
import "./Support.css";

export default function Support() {
  const { user, loading } = useAuth();
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [messages, setMessages] = useState([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    if (!user) return;
    let mounted = true;
    (async () => {
      const response = await listMine();
      if (!mounted) return;
      if (response.success) {
        setMessages(Array.isArray(response.data) ? response.data : []);
      } else {
        setError(response.error || "Unable to load messages");
      }
    })();
    return () => {
      mounted = false;
    };
  }, [user]);

  useEffect(() => {
    if (!user) return;
    messages
      .filter((item) => item.reply && !item.userSeenReply)
      .forEach(async (item) => {
        const id = item._id;
        const response = await markComplaintReplySeen(id);
        if (response.success) {
          setMessages((current) =>
            current.map((currentItem) =>
              currentItem._id === id ? { ...currentItem, userSeenReply: true } : currentItem
            )
          );
        }
      });
  }, [messages, user]);

  const submit = async (event) => {
    event.preventDefault();
    setSending(true);
    setError("");
    setSuccess("");
    const response = await create(subject, message);
    setSending(false);
    if (response.success) {
      setSubject("");
      setMessage("");
      setSuccess("Complaint submitted.");
      const mine = await listMine();
      if (mine.success) {
        setMessages(Array.isArray(mine.data) ? mine.data : []);
      }
    } else {
      setError(response.error || "Unable to submit complaint");
    }
  };

  if (loading) return null;

  if (!user) {
    return (
      <main className="support-page">
        <SEOHelmet title="Help & Complaints - TobbiHub" description="Get help or submit a complaint to TobbiHub" />
        <h1>Help &amp; complaints</h1>
        <p className="support-login">
          Please log in to submit or view complaints.
          <Link to="/login">Login</Link>
        </p>
      </main>
    );
  }

  return (
    <main className="support-page">
      <SEOHelmet title="Help & Complaints - TobbiHub" description="Get help or submit a complaint to TobbiHub" />
      <h1>Help &amp; complaints</h1>
      <form className="support-card" onSubmit={submit}>
        {error && <p className="support-error" role="alert">{error}</p>}
        <label>
          Subject
          <input
            value={subject}
            onChange={(event) => setSubject(event.target.value)}
            maxLength={120}
            required
          />
        </label>
        <label>
          Message
          <textarea
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            maxLength={2000}
            required
          />
        </label>
        <button type="submit" disabled={sending}>
          {sending ? "Sending..." : "Send complaint"}
        </button>
        {success && <p className="support-success">{success}</p>}
      </form>

      <h2>My messages</h2>
      <div className="support-list">
        {messages.map((item) => (
          <article className="support-message" key={item._id}>
            <span className="support-status">{item.status}</span>
            <h3>{item.subject}</h3>
            <p>{item.message}</p>
            {item.reply && (
              <div className="support-reply">
                <strong>Reply</strong>
                <p>{item.reply}</p>
              </div>
            )}
          </article>
        ))}
      </div>
    </main>
  );
}
