import { Suspense } from "react";
import {
  BrowserRouter as Router,
  Routes,
  Route,
} from "react-router-dom";
import { Toaster } from "react-hot-toast";
import LoadingScreen from "./common/components/LoadingScreen";
import ErrorBoundary from "./common/components/ErrorBoundary";
import PageTitle from "./common/components/PageTitle";
import DevStrip from "./common/components/DevStrip";
import HelperMount from "./features/helper/HelperMount";
import { pages } from "./common/utils/pages";

const {
  TrackOrderPage, LoginPage, SignupPage, ForgotPasswordPage, VerifyEmailPage, DashboardPage, OrdersPage, AccountPage, CustomersPage, ReportsPage,
  Onboarding, Settings, StaffPage, ActivityPage, VisitorsPage, ProductsPage, DeveloperPage, CatalogPage, HelpPage,
  AboutPage, ContactPage, PrivacyPage, TermsPage, NotFoundPage,
} = pages;

function App() {
  return (
    <Router>
      <PageTitle />
      <DevStrip />
      <Toaster position="bottom-right" />
      <ErrorBoundary>
        <Suspense fallback={<LoadingScreen message="Just a moment" />}>
          <Routes>
            {/* Customer Route */}
            <Route path="/" element={<TrackOrderPage />} />
            {/* Customer catalog: opened with the secret link the shop shares */}
            <Route path="/c/:token" element={<CatalogPage />} />

            {/* Shop Routes */}
            <Route path="/shop" element={<LoginPage />} />
            <Route path="/shop/signup" element={<SignupPage />} />
            <Route path="/shop/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/shop/verify-email" element={<VerifyEmailPage />} />
            <Route path="/shop/dashboard" element={<DashboardPage />} />
            <Route path="/shop/orders" element={<OrdersPage />} />
            <Route path="/shop/account" element={<AccountPage />} />
            <Route path="/shop/customers" element={<CustomersPage />} />
            <Route path="/shop/reports" element={<ReportsPage />} />
            <Route path="/shop/onboarding" element={<Onboarding />} />
            <Route path="/shop/settings" element={<Settings />} />
            <Route path="/shop/staff" element={<StaffPage />} />
            <Route path="/shop/activity" element={<ActivityPage />} />
            <Route path="/shop/visitors" element={<VisitorsPage />} />
            <Route path="/shop/products" element={<ProductsPage />} />
            <Route path="/shop/help" element={<HelpPage />} />

            {/* Developer only: no link anywhere; the server decides who gets any data */}
            <Route path="/developer" element={<DeveloperPage />} />

            {/* Public pages */}
            <Route path="/about" element={<AboutPage />} />
            <Route path="/contact" element={<ContactPage />} />
            <Route path="/privacy" element={<PrivacyPage />} />
            <Route path="/terms" element={<TermsPage />} />

            {/* Unknown URL -> a proper "Page not found" page */}
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </Suspense>
      </ErrorBoundary>
      {/* last on the page, so it comes last when moving with the Tab key */}
      <HelperMount />
    </Router>
  );
}

export default App;
