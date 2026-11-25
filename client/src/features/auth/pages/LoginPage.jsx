import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import OrderNestLogo from "../../../assets/OrderNestLogoWithoutBg.png";
import toast from "react-hot-toast";
import PasswordInput from "../../../common/components/PasswordInput";
import SiteFooter from "../../info/components/SiteFooter";

const Login = () => {
  const [form, setForm] = useState({
    identifier: "", // email (admin) or username (staff)
    password: "",
  });
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    const token = localStorage.getItem("token");
    if (token) {
      void navigate("/shop/dashboard");
    }
  }, [navigate]);

  const handleChange = (e) => {
    setForm({ ...form, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);

    try {
      const res = await fetch(
        `${process.env.REACT_APP_BASE_URL}/api/auth/login`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(form),
        }
      );

      const data = await res.json();

      if (res.ok) {
        toast.success("Login successful!");

        const user = data.user;

        localStorage.setItem("userId", user._id);
        localStorage.setItem("token", data.token);
        if(user.shopId) localStorage.setItem("shopId", user.shopId);
        localStorage.removeItem("devShop");
        if (data.isDeveloper) localStorage.setItem("isDeveloper", "1");
        else localStorage.removeItem("isDeveloper");

        if (!user.shopId && data.isDeveloper) {
          void navigate("/developer"); // the developer may have no shop of their own
        } else if (!user.shopId) {
          void navigate("/shop/onboarding");
        } else {
          void navigate("/shop/dashboard");
        }
      } else if (data.code === "EMAIL_NOT_VERIFIED") {
        // Signed up but never typed the emailed code: send a code now
        const email = form.identifier.trim();
        let sent = false;
        try {
          const again = await fetch(`${process.env.REACT_APP_BASE_URL}/api/auth/resend-verification`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email }),
          });
          sent = again.ok;
          if (!sent) {
            const problem = await again.json().catch(() => ({}));
            toast.error(problem.error || "Could not send the code.");
          }
        } catch {
          toast.error("Could not send the code. Try \"Send the code again\".");
        }
        toast("Please confirm your email first.");
        void navigate("/shop/verify-email", { state: { email, unconfirmed: true, fresh: sent } });
      } else {
        toast.error(data.error || data.message || "Login failed");
      }
    } catch (err) {
      console.error(err);
      toast.error("Can't reach the server. Check your internet and try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col md:flex-row items-center justify-center md:justify-evenly gap-6 bg-gradient-to-br from-orange-100 to-gray-100 px-4 py-8 font-poppins">
      <img
        src={OrderNestLogo}
        alt="OrderNest Logo"
        className="logo-plate w-40 md:w-auto max-w-full h-auto"
      />
      <div className="max-w-md w-full bg-white p-5 sm:p-8 rounded-2xl shadow-md">
        <div className="flex flex-col items-center mb-6">
          <h1 className="text-2xl sm:text-3xl text-center font-bold text-gray-800 mb-2">
            Welcome to OrderNest
          </h1>
          <p className="text-sm text-gray-500">
            Simplify Orders. Amplify Growth.
          </p>
        </div>

        <form className="space-y-5" onSubmit={handleSubmit}>
          <div>
            <label htmlFor="login-identifier" className="block text-sm font-medium text-gray-700 mb-1">
              Email or username
            </label>
            <input
              id="login-identifier"
              type="text"
              name="identifier"
              autoComplete="username"
              autoCapitalize="none"
              value={form.identifier}
              onChange={handleChange}
              placeholder="you@example.com or your username"
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-400"
              required
            />
          </div>
          <div>
            <label htmlFor="login-password" className="block text-sm font-medium text-gray-700 mb-1">
              Password
            </label>
            <PasswordInput
              id="login-password"
              name="password"
              value={form.password}
              onChange={handleChange}
              placeholder="••••••••"
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-400"
              required
            />
            <div className="text-right text-xs mt-1">
              <Link
                to="/shop/forgot-password"
                className="tap inline-block text-orange-700 hover:underline"
              >
                Forgot password?
              </Link>
            </div>
          </div>
          <button
            type="submit"
            disabled={loading}
            className={`w-full text-white font-semibold py-2 rounded-lg transition ${
              loading
                ? "bg-orange-300 cursor-not-allowed"
                : "bg-orange-700 hover:bg-orange-800"
            }`}
          >
            {loading ? "Logging in..." : "Login"}
          </button>
        </form>

        <p className="text-center text-sm text-gray-600 mt-4">
          Don't have an account?{" "}
          <Link to="/shop/signup" className="text-orange-700 hover:underline">
            Sign up
          </Link>
        </p>
        <SiteFooter className="mt-5 pt-3 border-t border-gray-100" />
      </div>
    </div>
  );
};

export default Login;
