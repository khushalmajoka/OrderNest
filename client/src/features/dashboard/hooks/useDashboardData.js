import { useCallback, useEffect, useState } from "react";
import axios from "axios";
import { getErrorMessage } from "../../../common/utils/api";

// The numbers for the Dashboard page. `reload` asks again.
export const useDashboardData = (shopId) => {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!shopId) return undefined;
    const controller = new AbortController();
    setLoading(true);
    axios
      .get(`${process.env.REACT_APP_BASE_URL}/api/orders/shop/${shopId}/dashboard`, {
        headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
        signal: controller.signal,
      })
      .then((res) => {
        setData(res.data);
        setError("");
      })
      .catch((err) => {
        if (!axios.isCancel(err)) setError(getErrorMessage(err, "Could not load the dashboard."));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [shopId, version]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);
  return { data, error, loading, reload };
};
