import { Link } from "react-router-dom";
import OrderNestLogo from "../../../assets/OrderNestLogoWithoutBg.png";
import SiteFooter from "./SiteFooter";

// The frame of About, Contact, Privacy, Terms and "Page not found".
const InfoLayout = ({ title, children }) => (
  <div className="min-h-screen flex flex-col bg-stone-50 font-poppins">
    <header className="bg-white border-b border-stone-200">
      <div className="max-w-3xl mx-auto px-4 py-3 flex items-center justify-between">
        <Link to="/" aria-label="OrderNest home">
          <img src={OrderNestLogo} alt="OrderNest" className="h-9 w-auto" />
        </Link>
        <Link to="/shop" className="text-sm font-medium text-orange-800 underline py-2">
          Shop login
        </Link>
      </div>
    </header>
    <main id="main" tabIndex={-1} className="flex-1 w-full max-w-3xl mx-auto px-4 py-8 outline-none">
      <h1 className="text-2xl font-bold text-stone-900 mb-4">{title}</h1>
      <div className="space-y-4 text-sm text-gray-800 leading-relaxed">{children}</div>
    </main>
    <SiteFooter className="py-6" />
  </div>
);

export const H2 = ({ children }) => <h2 className="text-lg font-semibold text-stone-900 pt-2">{children}</h2>;

export default InfoLayout;
