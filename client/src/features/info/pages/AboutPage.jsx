import { Link } from "react-router-dom";
import InfoLayout, { H2 } from "../components/InfoLayout";

const AboutPage = () => (
  <InfoLayout title="About OrderNest">
    <p>
      OrderNest is a simple order app for small shops. The shop keeps all its orders in one place, updates their
      status, and shares a link so customers can see where their order is.
    </p>
    <H2>What it does</H2>
    <ul className="list-disc pl-5 space-y-1">
      <li>The shop adds orders and moves them from "Order Received" to "Delivered".</li>
      <li>Customers track an order with the Order ID and their phone number. No account is needed.</li>
      <li>The shop can share a product catalog link and send WhatsApp updates.</li>
      <li>The owner can add staff and choose what each person is allowed to do.</li>
    </ul>
    <H2>Who built it</H2>
    <p>
      OrderNest is designed and built by <b>KHUSHAL MAJOKA</b>, for a real shop, and improved from what shop owners
      and staff say they need.
    </p>
    <H2>Say hello</H2>
    <p>
      Found a problem, or have an idea? Please <Link to="/contact" className="underline text-orange-800">write to us</Link>.
      Every message is read.
    </p>
  </InfoLayout>
);

export default AboutPage;
