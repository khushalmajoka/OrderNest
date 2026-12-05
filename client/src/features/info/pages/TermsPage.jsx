import { Link } from "react-router-dom";
import InfoLayout, { H2 } from "../components/InfoLayout";

const TermsPage = () => (
  <InfoLayout title="Terms of Use">
    <p>Last updated: December 2026. By using OrderNest you agree to these simple rules.</p>
    <H2>Using OrderNest</H2>
    <ul className="list-disc pl-5 space-y-1">
      <li>Use it only for running your shop and following up on orders.</li>
      <li>Keep your password private. You are responsible for what happens in your account and your staff accounts.</li>
      <li>Do not try to break the app, get into other shops' data, or send spam.</li>
    </ul>
    <H2>Your data</H2>
    <p>
      The orders and details you enter are yours. Please enter only data you are allowed to keep, and look after
      your customers' details with care. Please read the <Link to="/privacy" className="underline text-orange-800">Privacy Policy</Link>.
    </p>
    <H2>No promises</H2>
    <p>
      OrderNest is provided "as is". We try to keep it working and safe, but it may sometimes be slow or
      unavailable, for example while a free server wakes up. Please keep your own copy of important data, such as an
      Excel export.
    </p>
    <H2>Stopping</H2>
    <p>We may suspend an account that breaks these rules. You can stop using OrderNest at any time.</p>
    <H2>Changes</H2>
    <p>These terms may change. The date above shows the latest version. Questions? Use the Contact page.</p>
  </InfoLayout>
);

export default TermsPage;
