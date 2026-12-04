import { useEffect, useState } from "react";
import axios from "axios";
import { DEFAULT_SKU_SHOW, resolveSkuShow } from "../../../common/utils/skuSettings";

// For windows that do not have the shop at hand (the product picker, the Excel window):
// the shop's SKU choices, asked once and kept for a minute. The defaults are used until
// the answer comes, or if it cannot be had.
let cached = null; // { at, value }
export const forgetSkuShow = () => {
  cached = null;
};

export const useSkuShow = () => {
  const [value, setValue] = useState(cached ? cached.value : DEFAULT_SKU_SHOW);
  useEffect(() => {
    if (cached && Date.now() - cached.at < 60000) {
      setValue(cached.value);
      return undefined;
    }
    let alive = true;
    const userId = localStorage.getItem("userId");
    axios
      .get(`${process.env.REACT_APP_BASE_URL}/api/shop/${userId}`, { headers: { Authorization: `Bearer ${localStorage.getItem("token")}` } })
      .then((res) => {
        const next = resolveSkuShow(res.data.shop);
        cached = { at: Date.now(), value: next };
        if (alive) setValue(next);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  return value;
};
