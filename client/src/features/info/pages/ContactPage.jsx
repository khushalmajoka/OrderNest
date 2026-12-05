import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import axios from "axios";
import toast from "react-hot-toast";
import InfoLayout from "../components/InfoLayout";
import { getErrorMessage } from "../../../common/utils/api";

const TYPES = [
  { value: "problem", label: "A problem" },
  { value: "bug", label: "A bug (something is broken)" },
  { value: "suggestion", label: "A suggestion" },
  { value: "question", label: "A question" },
];
const inputClass =
  "w-full px-3 py-2 border border-gray-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-orange-400";
const SUPPORT_EMAIL = "ordernest.support@gmail.com";

// Anyone can write to us. Opened from the shop (Help page) it already knows the name, email and shop.
const ContactPage = () => {
  const { state } = useLocation();
  const from = state?.from || "";
  const [type, setType] = useState("problem");
  const [name, setName] = useState(state?.name || "");
  const [email, setEmail] = useState(state?.email || "");
  const [message, setMessage] = useState("");
  const [trap, setTrap] = useState(""); // a hidden box: only robots fill it
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      await axios.post(`${process.env.REACT_APP_BASE_URL}/api/contact`, {
        type,
        name,
        email,
        message,
        website: trap,
        page: from,
        shopName: state?.shopName || "",
      });
      setSent(true);
    } catch (err) {
      toast.error(getErrorMessage(err, "Could not send. Please try again."));
    } finally {
      setBusy(false);
    }
  };

  if (sent) {
    return (
      <InfoLayout title="Thank you">
        <p role="status">Your message was sent. We will reply to {email} if it needs an answer.</p>
        <p>
          <Link to={from.startsWith("/shop") ? from : "/"} className="underline text-orange-800">Go back</Link>
        </p>
      </InfoLayout>
    );
  }

  return (
    <InfoLayout title="Contact and support">
      <p>
        Tell us about a problem, a bug, an idea or a question. You can also write to{" "}
        <a href={`mailto:${SUPPORT_EMAIL}`} className="underline text-orange-800">{SUPPORT_EMAIL}</a>.
      </p>
      <form onSubmit={submit} className="space-y-4 bg-white p-4 sm:p-6 rounded-2xl shadow-sm border border-stone-200">
        <div>
          <label htmlFor="c-type" className="block text-sm font-medium mb-1">This is about</label>
          <select id="c-type" value={type} onChange={(e) => setType(e.target.value)} className={inputClass}>
            {TYPES.map((t) => (
              <option key={t.value} value={t.value}>{t.label}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="c-name" className="block text-sm font-medium mb-1">Your name</label>
          <input id="c-name" required maxLength={100} autoComplete="name" value={name}
            onChange={(e) => setName(e.target.value)} className={inputClass} />
        </div>
        <div>
          <label htmlFor="c-email" className="block text-sm font-medium mb-1">Your email (so we can reply)</label>
          <input id="c-email" type="email" required maxLength={254} autoComplete="email" value={email}
            onChange={(e) => setEmail(e.target.value)} className={inputClass} />
        </div>
        <div>
          <label htmlFor="c-message" className="block text-sm font-medium mb-1">Your message</label>
          <textarea id="c-message" required minLength={10} maxLength={2000} rows={6} value={message}
            onChange={(e) => setMessage(e.target.value)} className={inputClass}
            placeholder={type === "bug" ? "What did you do, and what happened instead?" : ""} />
          <p className="text-xs text-gray-600 mt-1">{message.length}/2000</p>
        </div>
        {/* hidden from people; robots fill it */}
        <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
          <label>
            Website
            <input tabIndex={-1} autoComplete="off" value={trap} onChange={(e) => setTrap(e.target.value)} />
          </label>
        </div>
        <button type="submit" disabled={busy}
          className={`w-full text-white font-semibold py-2 rounded-lg transition ${busy ? "bg-orange-300 cursor-not-allowed" : "bg-orange-700 hover:bg-orange-800"}`}>
          {busy ? "Sending..." : "Send message"}
        </button>
      </form>
    </InfoLayout>
  );
};

export default ContactPage;
