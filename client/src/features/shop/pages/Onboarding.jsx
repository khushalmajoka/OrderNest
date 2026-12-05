import React, { useEffect, useState } from "react";
import axios from "axios";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { SHOP_CATEGORIES } from "../constants";
import { getShopLogo } from "../../../common/utils/utils";
import { getErrorMessage } from "../../../common/utils/api";
import { shrinkLogo } from "../utils/shrinkLogo";
import { clearSession } from "../../whatsNew/whatsNewStorage";

const Onboarding = () => {
  const [formData, setFormData] = useState({
    name: "",
    logo: "",
    category: "",
    phone: "",
    address: "",
  });

  const [loading, setLoading] = useState(false); // 🔁 loading state
  const navigate = useNavigate();
  const userId = localStorage.getItem("userId");
  const [email, setEmail] = useState("");

  // show which account this is, so a wrong one is noticed
  useEffect(() => {
    const token = localStorage.getItem("token");
    if (!token) return;
    axios
      .get(`${process.env.REACT_APP_BASE_URL}/api/auth/me`, { headers: { Authorization: `Bearer ${token}` } })
      .then((res) => setEmail(res.data.email || ""))
      .catch(() => {}); // the button below works without it
  }, []);

  const logOut = () => {
    clearSession();
    void navigate("/shop");
  };

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleImageUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    try {
      // Phone photos are huge; a small copy is all the app needs
      const logo = await shrinkLogo(file);
      setFormData((prev) => ({ ...prev, logo }));
    } catch {
      toast.error("Could not use this picture. Please choose another image.");
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true); // start loading

    try {
      const token = localStorage.getItem("token");

      const res = await axios.post(
        `${process.env.REACT_APP_BASE_URL}/api/shop/setup`,
        {
          ...formData,
          userId,
        },
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      if (res.status === 201) {
        const shopId = res.data.shop._id;
        localStorage.setItem("shopId", shopId);
        toast.success("Shop setup successful! 🚀");
        void navigate("/shop/dashboard");
      }
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to setup shop"));
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-4 bg-stone-50 font-poppins px-4 py-6">
      <div className="w-full max-w-md flex flex-wrap items-center justify-between gap-2">
        <p className="min-w-0 text-sm text-gray-700">
          {email && (
            <>
              Logged in as <b className="break-all">{email}</b>
            </>
          )}
        </p>
        <button
          type="button"
          onClick={logOut}
          className="ml-auto min-h-[44px] px-3 py-2 rounded-lg border border-stone-300 bg-white text-sm font-medium text-stone-800 hover:bg-stone-100"
        >
          Log out / use another account
        </button>
      </div>
      <form
        onSubmit={handleSubmit}
        className="bg-white shadow-xl rounded-xl p-5 sm:p-8 w-full max-w-md space-y-5"
      >
        <h2 className="text-2xl font-bold text-center text-gray-800 mb-4">
          🛍️ Setup Your Shop
        </h2>

        <input
          type="text"
          name="name"
          placeholder="Shop Name"
          aria-label="Shop name"
          maxLength={100}
          value={formData.name}
          onChange={handleChange}
          required
          className="w-full px-4 py-2 border rounded-md"
        />

        {/* Logo Upload */}
        <div className="space-y-2">
          <label className="block text-gray-700 font-medium">
            Shop Logo{" "}
            <span className="text-gray-500 font-normal text-sm">
              (optional)
            </span>
          </label>
          <input
            type="file"
            accept="image/*"
            onChange={handleImageUpload}
            className="w-full px-3 py-2 border rounded-md bg-white"
          />

          <img
            src={getShopLogo(formData)}
            alt="Logo Preview"
            className="w-24 h-24 object-cover rounded-full border mx-auto"
          />
          {!formData.logo && (
            <p className="text-xs text-gray-500 text-center">
              No logo? We'll use this default one. You can add your own later.
            </p>
          )}
        </div>

        <select
          name="category"
          value={formData.category}
          onChange={handleChange}
          required
          className="w-full px-4 py-2 border rounded-md"
        >
          <option value="">Select Category</option>
          {SHOP_CATEGORIES.map((category) => (
            <option key={category} value={category}>
              {category}
            </option>
          ))}
        </select>

        <input
          type="tel"
          inputMode="tel"
          name="phone"
          placeholder="Phone Number"
          aria-label="Shop phone number"
          value={formData.phone}
          onChange={(e) =>
            setFormData({ ...formData, phone: e.target.value.replace(/[^\d+\s\-()]/g, "") })
          }
          required
          className="w-full px-4 py-2 border rounded-md"
        />

        <input
          type="text"
          name="address"
          placeholder="Address (optional)"
          aria-label="Shop address"
          maxLength={300}
          value={formData.address}
          onChange={handleChange}
          className="w-full px-4 py-2 border rounded-md"
        />

        <button
          type="submit"
          disabled={loading}
          className={`w-full text-white py-2 rounded-md ${
            loading
              ? "bg-orange-300 cursor-not-allowed"
              : "bg-orange-700 hover:bg-orange-800"
          }`}
        >
          {loading ? "Submitting..." : "Complete Setup"}
        </button>
      </form>
    </div>
  );
};

export default Onboarding;
