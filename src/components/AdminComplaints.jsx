import { useEffect, useState } from "react";
import { adminList, adminRemove, adminUpdate } from "../lib/complaints";
import "../styles/admin-complaints.css";

const statuses = ["all", "open", "answered", "solved"];

export default function AdminComplaints() {
  const [status, setStatus] = useState("all");
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [items, setItems] = useState([]);
  const [draftReplies, setDraftReplies] = useState({});
  const [saving, setSaving] = useState({});
  const [error, setError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(null);

  const load = async (nextPage = page) => {
    setError("");
    const response = await adminList({ status, page: nextPage });
    if (response.success) {
      const complaints = Array.isArray(response.data) ? response.data : [];
      setItems(complaints);
      setPage(response.pagination?.page || nextPage);
      setPages(response.pagination?.pages || 1);
      setDraftReplies((current) => {
        const drafts = { ...current };
        complaints.forEach((item) => {
          if (drafts[item._id] === undefined) drafts[item._id] = item.reply || "";
        });
        return drafts;
      });
    } else {
      setError(response.error || "Unable to load complaints");
    }
  };

  useEffect(() => {
    load(1);
  }, [status]);

  const save = async (item, payload) => {
    setSaving((current) => ({ ...current, [item._id]: true }));
    setError("");
    const response = await adminUpdate(item._id, payload);
    setSaving((current) => ({ ...current, [item._id]: false }));
    if (!response.success) {
      setError(response.error || "Unable to update complaint");
      return;
    }
    await load(page);
  };

  const sendReply = (item) => save(item, { reply: draftReplies[item._id] || "" });

  const markSolved = (item) => {
    const draft = draftReplies[item._id] || "";
    const original = item.reply || "";
    save(item, draft !== original ? { status: "solved", reply: draft } : { status: "solved" });
  };

  const remove = async (item) => {
    setSaving((current) => ({ ...current, [item._id]: true }));
    setError("");
    const response = await adminRemove(item._id);
    setSaving((current) => ({ ...current, [item._id]: false }));
    setConfirmDelete(null);
    if (!response.success) {
      setError(response.error || "Unable to delete complaint");
      return;
    }
    await load(page);
  };

  return (
    <section className="admin-section admin-complaints" aria-label="Complaints">
      <div className="admin-complaints__toolbar">
        <label htmlFor="complaints-status">Status</label>
        <select
          id="complaints-status"
          value={status}
          onChange={(event) => {
            setStatus(event.target.value);
            setPage(1);
          }}
        >
          {statuses.map((option) => (
            <option key={option} value={option}>
              {option === "all" ? "All" : option}
            </option>
          ))}
        </select>
      </div>
      {error && <p className="admin-msg-err" role="alert">{error}</p>}
      <div className="admin-table-wrap">
        <table className="admin-table admin-complaints__table">
          <thead>
            <tr>
              <th>User</th>
              <th>Subject</th>
              <th>Message</th>
              <th>Status</th>
              <th>Reply</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => {
              const deletedUser = !item.user;
              const isSaving = Boolean(saving[item._id]);
              return (
                <tr key={item._id}>
                  <td data-label="User">
                    {deletedUser ? "Deleted user" : item.user.name || "Unknown"}
                    <br />
                    {deletedUser ? "" : item.user.email || ""}
                  </td>
                  <td data-label="Subject">{item.subject}</td>
                  <td data-label="Message" className="admin-complaints__message">{item.message}</td>
                  <td data-label="Status">{item.status}</td>
                  <td data-label="Reply">
                    <textarea
                      maxLength={2000}
                      value={draftReplies[item._id] ?? item.reply ?? ""}
                      onChange={(event) =>
                        setDraftReplies((current) => ({
                          ...current,
                          [item._id]: event.target.value,
                        }))
                      }
                    />
                  </td>
                  <td data-label="Actions" className="admin-actions">
                    <button
                      type="button"
                      className="admin-btn"
                      disabled={isSaving}
                      onClick={() => sendReply(item)}
                    >
                      {isSaving ? "Saving..." : "Send reply"}
                    </button>
                    <button
                      type="button"
                      className="admin-btn"
                      disabled={isSaving}
                      onClick={() => markSolved(item)}
                    >
                      Mark solved
                    </button>
                    {confirmDelete === item._id ? (
                      <>
                        <button
                          type="button"
                          className="admin-btn admin-btn-danger"
                          disabled={isSaving}
                          onClick={() => remove(item)}
                        >
                          Confirm
                        </button>
                        <button
                          type="button"
                          className="admin-btn"
                          disabled={isSaving}
                          onClick={() => setConfirmDelete(null)}
                        >
                          Cancel
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        className="admin-btn admin-btn-danger"
                        disabled={isSaving}
                        onClick={() => setConfirmDelete(item._id)}
                      >
                        Delete
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="admin-pagination">
        <button className="admin-btn" disabled={page <= 1} onClick={() => load(page - 1)}>Prev</button>
        <span>Page {page} of {pages}</span>
        <button className="admin-btn" disabled={page >= pages} onClick={() => load(page + 1)}>Next</button>
      </div>
    </section>
  );
}
