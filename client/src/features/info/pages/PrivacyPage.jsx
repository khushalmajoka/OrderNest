import InfoLayout, { H2 } from "../components/InfoLayout";

const PrivacyPage = () => (
  <InfoLayout title="Privacy Policy">
    <p>Last updated: December 2026. This is a plain-words policy. It says what OrderNest keeps and why.</p>
    <H2>What a shop keeps in OrderNest</H2>
    <p>
      Shops enter their own orders: customer name, phone number, what was ordered, amounts, delivery details and the
      order status. Shops also keep their products, staff accounts and settings. This data belongs to the shop that
      entered it. Staff only see what the shop owner allows.
    </p>
    <H2>What a customer sees</H2>
    <p>
      To track an order, a customer types the Order ID and the phone number. Both must match. The tracking page does
      not show amounts or the phone number.
    </p>
    <H2>Accounts and login</H2>
    <p>
      Shop owners sign up with an email address and a password. Passwords are stored in a scrambled form, never as
      plain text. The browser keeps a login token on the device until you log out or it ends. We do not use
      advertising or tracking cookies.
    </p>
    <H2>Contact messages</H2>
    <p>
      When you use the Contact page, we keep your name, email, message and the page you were on, so we can reply and
      fix problems.
    </p>
    <H2>Where the data is kept</H2>
    <p>
      The data is stored in a MongoDB Atlas database. The app runs on Render and Vercel. Emails are sent through
      Brevo. A small Redis service (Upstash) counts how many tries someone made, to stop abuse; it holds no names or
      emails in readable form. These services process data only to run OrderNest.
    </p>
    <H2>Sharing</H2>
    <p>We do not sell your data and we do not show advertising.</p>
    <H2>Your choices</H2>
    <p>
      A customer can ask the shop to correct or remove their details. A shop owner can write to us from the Contact
      page to ask for their shop's data to be corrected or deleted.
    </p>
    <H2>Changes</H2>
    <p>If this policy changes, the date above changes too.</p>
  </InfoLayout>
);

export default PrivacyPage;
