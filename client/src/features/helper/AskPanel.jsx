// "Tap to ask": the questions of the Help page, inside the bird's bubble.
// Nothing is sent anywhere: it only searches the answers the app already has.
import { useEffect, useMemo, useState } from "react";
import axios from "axios";
import { helpFor } from "../help/questions";
import { matchQuestions, suggestedFor } from "./answers";

// what this person may do, so they see only questions they can act on
const useAccount = () => {
  const [account, setAccount] = useState(undefined); // undefined = still asking
  useEffect(() => {
    let gone = false;
    axios
      .get(`${process.env.REACT_APP_BASE_URL}/api/shop/${localStorage.getItem("userId")}`, {
        headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
      })
      .then((res) => !gone && setAccount(res.data.account || null))
      // not reached: show the questions that are for everyone
      .catch(() => !gone && setAccount(null));
    return () => {
      gone = true;
    };
  }, []);
  return account;
};

// windowOpen: a form is open behind, so nothing here may leave the page
const AskPanel = ({ name, path, windowOpen, notFound, onShow, onGo, onClose }) => {
  const account = useAccount();
  const [search, setSearch] = useState("");
  const [chosen, setChosen] = useState(notFound);

  const all = useMemo(() => helpFor(account).flatMap((t) => t.questions), [account]);
  const list = search.trim() ? matchQuestions(all, search) : suggestedFor(all, path);

  return (
    <div role="dialog" aria-label={`Ask ${name}`} className="helper-bubble helper-menu">
      {chosen ? (
        <>
          <strong>{chosen.q}</strong>
          {chosen === notFound && <span>I could not find it on this screen. These are the steps:</span>}
          <span>{chosen.a}</span>
          <div className="helper-row">
            {chosen.show && !windowOpen && (
              <button type="button" className="helper-main" onClick={() => onShow(chosen)}>Show me</button>
            )}
            <button type="button" onClick={() => setChosen(null)}>Ask another</button>
          </div>
        </>
      ) : (
        <>
          <span>Hi, I am {name}. What do you want to know?</span>
          <input type="search" aria-label="Ask a question" placeholder="For example: add product" value={search} onChange={(e) => setSearch(e.target.value)} />
          {account === undefined ? (
            <span role="status">One moment...</span>
          ) : (
            <>
              {list.map((x) => (
                <button type="button" key={x.q} className="helper-question" onClick={() => setChosen(x)}>{x.q}</button>
              ))}
              {list.length === 0 && <span role="status">I do not know this one. Try another word.</span>}
            </>
          )}
        </>
      )}
      <div className="helper-row">
        {!windowOpen && (
          <>
            <button type="button" onClick={() => onGo("/shop/help")}>Open Help</button>
            <button type="button" onClick={() => onGo("/shop/settings?section=look")}>Change or hide me</button>
          </>
        )}
        <button type="button" onClick={onClose}>Close</button>
      </div>
    </div>
  );
};

export default AskPanel;
