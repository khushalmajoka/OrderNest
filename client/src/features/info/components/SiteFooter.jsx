import { Link } from "react-router-dom";

// The small links under the public pages. Also says who built the app.
const links = [
  { to: "/about", label: "About" },
  { to: "/contact", label: "Contact" },
  { to: "/privacy", label: "Privacy" },
  { to: "/terms", label: "Terms" },
];

const SiteFooter = ({ className = "" }) => (
  <footer className={`text-center text-xs text-gray-600 ${className}`}>
    <nav aria-label="About OrderNest" className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
      {links.map((l) => (
        <Link key={l.to} to={l.to} className="underline py-2 px-1 hover:text-orange-800">
          {l.label}
        </Link>
      ))}
    </nav>
    <p className="mt-1">Built by KHUSHAL MAJOKA</p>
  </footer>
);

export default SiteFooter;
