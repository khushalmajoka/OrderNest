import { useState, useEffect, useCallback, useRef } from "react";
import axios from "axios";
import toast from "react-hot-toast";
import { getErrorMessage } from "../../../common/utils/api";

// Loads one page of the shop's orders. The server does the paging, searching
// and sorting, so only the rows on screen are ever downloaded.
// `page` is 0-based here (the server counts from 1).
export const useOrders = ({
  shopId,
  page,
  limit,
  search,
  sortField,
  sortOrder,
  filterParams = {},
}) => {
  const [orders, setOrders] = useState([]);
  const [totalOrders, setTotalOrders] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false); // first response has arrived
  const [error, setError] = useState(null); // why the last request failed
  const [refreshKey, setRefreshKey] = useState(0);
  const [changeToken, setChangeToken] = useState(null); // see the server's changeToken
  const loadedRef = useRef(false);
  const quietRef = useRef(false); // the next reload happens in the background
  // Same filters => same key, so the list is not reloaded for nothing
  const filterKey = JSON.stringify(filterParams);

  // Ask for the current page again (after create / delete / bulk upload).
  // quiet = a background refresh: the list is not dimmed and no bar shows.
  const refetch = useCallback((quiet = false) => {
    quietRef.current = quiet === true;
    setRefreshKey((key) => key + 1);
  }, []);

  useEffect(() => {
    if (!shopId) return;

    // A newer request (typing, paging) cancels the one still in flight
    const controller = new AbortController();
    const quiet = quietRef.current;
    quietRef.current = false;

    const fetchOrders = async () => {
      try {
        if (!quiet) setLoading(true);
        setError(null);
        const token = localStorage.getItem("token");

        const response = await axios.get(
          `${process.env.REACT_APP_BASE_URL}/api/orders/shop/${shopId}`,
          {
            headers: { Authorization: `Bearer ${token}` },
            params: {
              page: page + 1,
              limit,
              search: search || undefined,
              sortBy: sortField || undefined,
              sortDir: sortField ? sortOrder : undefined,
              ...JSON.parse(filterKey),
            },
            signal: controller.signal,
          }
        );

        setOrders(response.data.orders);
        setTotalOrders(response.data.totalOrders);
        setChangeToken(response.data.changeToken || null);
        setLoaded(true);
        loadedRef.current = true;
      } catch (err) {
        if (axios.isCancel(err)) return;
        console.error("Error fetching orders:", err);
        const message = getErrorMessage(err, "Failed to load orders.");
        // First load: the dashboard shows the message with a "Try again"
        // button. Later loads: keep the orders on screen and just tell the user.
        setError(message);
        // (a failed background refresh stays quiet: the next check tries again)
        if (loadedRef.current && !quiet) toast.error(message);
      } finally {
        if (!controller.signal.aborted && !quiet) setLoading(false);
      }
    };

    void fetchOrders();
    return () => controller.abort();
  }, [shopId, page, limit, search, sortField, sortOrder, filterKey, refreshKey]);

  return { orders, setOrders, totalOrders, loading, loaded, error, refetch, changeToken };
};
