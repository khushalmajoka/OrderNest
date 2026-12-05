import { Link } from "react-router-dom";
import InfoLayout from "../components/InfoLayout";

const NotFoundPage = () => (
  <InfoLayout title="Page not found">
    <p>We could not find this page. The address may be wrong, or the page may have moved.</p>
    <p className="flex flex-wrap gap-4">
      <Link to="/" className="underline text-orange-800 py-2">Track an order</Link>
      <Link to="/shop" className="underline text-orange-800 py-2">Shop login</Link>
      <Link to="/contact" className="underline text-orange-800 py-2">Contact us</Link>
    </p>
  </InfoLayout>
);

export default NotFoundPage;
