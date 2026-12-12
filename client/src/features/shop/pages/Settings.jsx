import { Link, useNavigate } from "react-router-dom";
import Navbar from "../components/Navbar";
import AppearanceCard from "../components/AppearanceCard";
import HelperCard from "../components/HelperCard";
import SettingsSections from "../components/SettingsSections";
import StatusColorsCard from "../components/StatusColorsCard";
import ShopProfileCard from "../components/ShopProfileCard";
import TableColumnsCard from "../components/TableColumnsCard";
import SlipSettingsCard from "../components/SlipSettingsCard";
import WhatsAppMessagesCard from "../components/WhatsAppMessagesCard";
import AmountsPrivacyCard from "../components/AmountsPrivacyCard";
import CleanNamesCard from "../components/CleanNamesCard";
import CloseOldOrdersCard from "../components/CloseOldOrdersCard";
import OrderStatusesCard from "../components/OrderStatusesCard";
import WhatsAppPromptCard from "../components/WhatsAppPromptCard";
import NextOrderNumberCard from "../components/NextOrderNumberCard";
import NeedsReviewCard from "../components/NeedsReviewCard";
import SharePictureCard from "../components/SharePictureCard";
import SkuSettingsCard from "../components/SkuSettingsCard";
import DeliveryAreaCard from "../components/DeliveryAreaCard";
import NamingStyleCard from "../components/NamingStyleCard";
import { can, isAdmin } from "../../../common/utils/permissions";
import { clearSession } from "../../whatsNew/whatsNewStorage";
import { useShop } from "../hooks/useShop";
import LoadingScreen from "../../../common/components/LoadingScreen";

// Name, email and password now live on the My account page
const LoginMoved = () => (
  <div className="bg-white rounded-lg shadow-sm border border-stone-200 p-4 text-sm text-gray-700">
    Your login details and your password are now on the{" "}
    <Link to="/shop/account" className="underline text-orange-800 font-medium">My account</Link> page.
  </div>
);

const Settings = () => {
  const navigate = useNavigate();
  const { shop, account, error, reload } = useShop();

  const handleLogout = () => {
    clearSession();
    void navigate("/shop");
  };

  if (!shop && error) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen gap-4 bg-stone-50 font-poppins px-4 text-center">
        <p className="text-gray-700">{error}</p>
        <button
          onClick={reload}
          className="px-5 py-2 rounded-lg bg-orange-700 text-white hover:bg-orange-800"
        >
          Try again
        </button>
      </div>
    );
  }

  if (!shop) {
    return <LoadingScreen message="Opening your settings" />;
  }

  return (
    <div className="min-h-screen bg-stone-50 font-poppins">
      <Navbar shop={shop} account={account} onLogout={handleLogout} />

      <main id="main" tabIndex={-1} className="scroll-mt-24 outline-none p-4 md:p-8 max-w-5xl mx-auto">
        <h1 className="text-2xl font-bold text-stone-900 mb-6">Settings</h1>

        {isAdmin(account) ? (
          <SettingsSections
            sections={[
              {
                id: "shop",
                label: "Shop",
                content: (
                  <div className="space-y-6">
                    <div className="max-w-xl">
                      <ShopProfileCard shop={shop} onSaved={reload} />
                    </div>
                    <SlipSettingsCard shop={shop} />
                    <div className="max-w-xl">
                      <SharePictureCard shop={shop} onSaved={reload} />
                    </div>
                    <div className="max-w-xl">
                      <SkuSettingsCard shop={shop} onSaved={reload} />
                    </div>
                    <div className="max-w-xl">
                      <DeliveryAreaCard shop={shop} onSaved={reload} />
                    </div>
                    <div className="max-w-xl">
                      <NamingStyleCard shop={shop} onSaved={reload} />
                    </div>
                  </div>
                ),
              },
              {
                id: "orders",
                label: "Orders",
                content: (
                  // Two columns on a wide screen, one on a phone
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
                    <div className="space-y-6 min-w-0">
                      <OrderStatusesCard shop={shop} onSaved={reload} />
                      <NextOrderNumberCard />
                      <NeedsReviewCard shop={shop} onSaved={reload} />
                      <AmountsPrivacyCard />
                    </div>
                    <div className="space-y-6 min-w-0">
                      <TableColumnsCard shop={shop} />
                      <StatusColorsCard shop={shop} />
                    </div>
                  </div>
                ),
              },
              {
                id: "whatsapp",
                label: "WhatsApp",
                content: (
                  <div className="space-y-6">
                    <div className="max-w-xl">
                      <WhatsAppPromptCard shop={shop} onSaved={reload} />
                    </div>
                    <WhatsAppMessagesCard shop={shop} />
                  </div>
                ),
              },
              // The developer inside a shop must not touch the owner's login
              ...(account.devMode
                ? []
                : [
                    {
                      id: "account",
                      label: "My login",
                      content: (
                        <div className="max-w-xl">
                          <LoginMoved />
                        </div>
                      ),
                    },
                  ]),
              {
                id: "look",
                label: "Appearance",
                content: (
                  <div className="max-w-xl space-y-6">
                    <AppearanceCard />
                    <HelperCard />
                  </div>
                ),
              },
              {
                id: "cleanup",
                label: "Clean up",
                content: (
                  <div className="space-y-6">
                    <CloseOldOrdersCard shop={shop} />
                    <CleanNamesCard shop={shop} />
                  </div>
                ),
              },
            ]}
          />
        ) : (
          <div className="max-w-md space-y-6">
            <LoginMoved />

            {/* Only staff who may see amounts have anything to hide */}
            {can(account, "viewAmounts") && <AmountsPrivacyCard />}

            <AppearanceCard />
            <HelperCard />
          </div>
        )}
      </main>
    </div>
  );
};

export default Settings;
