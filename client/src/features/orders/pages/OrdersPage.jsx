import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import LoadingScreen from "../../../common/components/LoadingScreen";
import TopProgressBar from "../../../common/components/TopProgressBar";
import OrdersSkeleton from "../components/OrdersSkeleton";

import { useShop } from "../../shop/hooks/useShop";
import { useOrders } from "../hooks/useOrders";
import { useOrderSummary } from "../hooks/useOrderSummary";
import { useAutoRefresh } from "../hooks/useAutoRefresh";
import UpdatedLabel from "../components/UpdatedLabel";
import StatusGuideDialog from "../components/StatusGuideDialog";
import NeedsReviewBanner from "../components/NeedsReviewBanner";
import NeedsReviewDialog from "../components/NeedsReviewDialog";
import { trackUse } from "../../../common/utils/usage";
import { useBalanceHidden, useListAmountsHidden } from "../hooks/useAmountsHidden";
import SummaryStrip, { presetFilters } from "../components/SummaryStrip";

import Navbar from "../../shop/components/Navbar";
import SearchBar from "../../../common/components/SearchBar";
import ActionsBar from "../../../common/components/ActionsBar";
import OrderList from "../components/OrderList";
import {
  CreateOrderModal,
  ExportDialog,
  MappingModal,
  WithOpening,
  preloadSmallDialogs,
} from "../lazyDialogs";
import WhatsNewModal from "../../whatsNew/WhatsNewModal";
import {
  hasSeenWhatsNew,
  markWhatsNewSeen,
  clearSession,
} from "../../whatsNew/whatsNewStorage";
import axios from "axios";
import { getErrorMessage } from "../../../common/utils/api";
import { mapExcelRow } from "../utils/excelImport";
import FilterPanel from "../components/FilterPanel";
import FilterChips from "../components/FilterChips";
import {
  EMPTY_FILTERS,
  countActiveFilters,
  filterChips,
  filtersToParams,
} from "../utils/filters";
import { SlidersHorizontal } from "lucide-react";
import { can, isAdmin } from "../../../common/utils/permissions";
import WorkingNote from "../../../common/components/WorkingNote";

const OrdersPage = () => {
  const { shop, account, error: shopError, reload: reloadShop } = useShop();
  const navigate = useNavigate();

  // a link such as /shop/orders?search=ORD-123 (from the Visitors page) opens with that search,
  // and /shop/orders?view=overdue (from the Dashboard page) with that list of orders
  const [firstSearch] = useState(() => (new URLSearchParams(window.location.search).get("search") || "").slice(0, 100));
  const [searchInput, setSearchInput] = useState(firstSearch); // what is typed
  const [search, setSearch] = useState(firstSearch); // what is sent to the server
  const [filters, setFilters] = useState(() => presetFilters(new URLSearchParams(window.location.search).get("view")) || EMPTY_FILTERS);
  const [showFilters, setShowFilters] = useState(false);
  const [showExport, setShowExport] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showMappingModal, setShowMappingModal] = useState(false);
  const [excelHeaders, setExcelHeaders] = useState([]);
  const [excelData, setExcelData] = useState([]);
  const [bulkUploading, setBulkUploading] = useState(false);
  const [showWhatsNew, setShowWhatsNew] = useState(
    () => !hasSeenWhatsNew(localStorage.getItem("userId"))
  );

  const [currentPage, setCurrentPage] = useState(0);
  const [ordersPerPage, setOrdersPerPage] = useState(50);
  const [sortField, setSortField] = useState(null);
  const [sortOrder, setSortOrder] = useState("asc");

  const {
    orders,
    setOrders,
    totalOrders,
    loading,
    loaded,
    error: ordersError,
    refetch,
    changeToken,
  } = useOrders({
    shopId: shop?._id,
    page: currentPage,
    limit: ordersPerPage,
    search,
    sortField,
    sortOrder,
    filterParams: filtersToParams(filters),
  });

  // Fetch the Create and Edit windows quietly, so they open at once
  useEffect(() => {
    const timer = setTimeout(preloadSmallDialogs, 1500);
    return () => clearTimeout(timer);
  }, []);

  // The numbers above the orders: asked again whenever an order is created,
  // edited or deleted
  const [summaryVersion, setSummaryVersion] = useState(0);
  const summary = useOrderSummary(shop?._id, summaryVersion);
  // Money: only for people who may see it; the eye hides it with dots
  const canSeeAmounts = can(account, "viewAmounts");
  // Two separate controls: the eye on the Balance box, and a Settings switch
  // for Total, Advance and Balance in the order list
  const [balanceHidden, toggleBalanceHidden] = useBalanceHidden(localStorage.getItem("userId"));
  const [listAmountsHidden] = useListAmountsHidden(localStorage.getItem("userId"));
  const refreshSummary = () => setSummaryVersion((v) => v + 1);

  // Someone else (another computer, a staff member) changed orders: bring the
  // list and the numbers up to date quietly. Not while an order is being edited.
  const [editingOrder, setEditingOrder] = useState(false);
  const { checkedAt, checkNow } = useAutoRefresh({
    shopId: shop?._id,
    token: changeToken,
    paused: editingOrder,
    onChanged: () => {
      refreshSummary();
      refetch(true);
      toast("Orders updated", { id: "orders-updated", icon: "🔄" });
    },
  });
  const [refreshing, setRefreshing] = useState(false);
  const [showStatusGuide, setShowStatusGuide] = useState(false);
  const [showReview, setShowReview] = useState(() => new URLSearchParams(window.location.search).get("review") === "1");
  const handleRefreshClick = async () => {
    trackUse("orders.refresh");
    setRefreshing(true);
    refreshSummary();
    refetch();
    await checkNow();
    setTimeout(() => setRefreshing(false), 800);
  };

  // Wait for a pause in typing, then search the whole list from page 1
  useEffect(() => {
    const timer = setTimeout(() => {
      if (searchInput.trim()) trackUse("orders.search");
      setSearch(searchInput.trim());
      setCurrentPage(0);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // New filters start again from page 1
  const applyFilters = (next) => {
    setFilters(next);
    setCurrentPage(0);
    setShowFilters(false);
  };
  const filterCount = countActiveFilters(filters);

  // Changing the sort starts again from page 1
  const handleSortField = (field) => {
    trackUse("orders.sort");
    setSortField(field);
    setCurrentPage(0);
  };
  const handleSortOrder = (order) => {
    setSortOrder(order);
    setCurrentPage(0);
  };

  const handleOrderDeleted = () => {
    refreshSummary();
    // Last row of a later page: step back, otherwise just reload this page
    if (orders.length === 1 && currentPage > 0) {
      setCurrentPage((page) => page - 1);
    } else {
      refetch();
    }
  };

  // An order was saved from its row: update it where it is (the row lights up),
  // and when the list is in its usual "latest activity first" order, bring the
  // list up to date so the edited order moves to the top
  const handleOrderUpdated = (updated) => {
    refreshSummary();
    setOrders((prev) => prev.map((order) => (order._id === updated._id ? updated : order)));
    if (!sortField) showFirstPageAgain();
    else refetch(true); // quietly, so the "has anything changed?" check starts from this edit
  };

  // Several orders changed at once (Next step / Change status): update them
  // all, and bring the list up to date once
  const handleOrdersUpdated = (updatedList) => {
    const byId = new Map(updatedList.map((o) => [o._id, o]));
    refreshSummary();
    setOrders((prev) => prev.map((order) => byId.get(order._id) || order));
    if (!sortField) showFirstPageAgain();
    else refetch(true);
  };

  const showFirstPageAgain = () => {
    refreshSummary();
    setCurrentPage(0);
    refetch();
  };

  const handleWhatsNewConfirmed = () => {
    markWhatsNewSeen(localStorage.getItem("userId"));
    setShowWhatsNew(false);
  };

  const handleLogout = () => {
    clearSession();
    void navigate("/shop");
  };

  const handleBulkUpload = (e) => {
    const input = e.target;
    const file = input.files[0];
    // Forget the chosen file, so choosing the same file again works
    // (a broken file can be fixed and picked again)
    input.value = "";
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        // The Excel reader is a big library: downloaded only when a file is chosen
        const XLSX = await import("xlsx");
        const workbook = XLSX.read(event.target.result, { type: "array" });
        const data = XLSX.utils.sheet_to_json(
          workbook.Sheets[workbook.SheetNames[0]]
        );
        if (!Array.isArray(data) || data.length === 0) {
          return toast.error("Excel sheet is empty or invalid.");
        }

        setExcelHeaders(Object.keys(data[0]));
        setExcelData(data);
        setShowMappingModal(true);
      } catch (err) {
        console.error("Could not read the Excel file:", err);
        toast.error("Could not read this file. Please use a valid .xlsx, .xls or .csv file.");
      }
    };
    reader.onerror = () => toast.error("Could not open this file. Please try again.");
    reader.readAsArrayBuffer(file);
  };

  const handleMappingConfirm = async (fieldMap) => {
    setShowMappingModal(false);
    setBulkUploading(true);
    try {
      const mappedOrders = excelData.map((row) => mapExcelRow(row, fieldMap));

      const token = localStorage.getItem("token");

      const res = await axios.post(
        `${process.env.REACT_APP_BASE_URL}/api/orders/bulk-upload`,
        { orders: mappedOrders },
        { headers: { Authorization: `Bearer ${token}` } }
      );

      showFirstPageAgain();
      const unclear = res.data.namesCleared || 0;
      toast.success(
        `${res.data.insertedOrders.length} orders uploaded.` +
          (unclear
            ? ` ${unclear} unclear customer name${unclear === 1 ? " was" : "s were"} left empty (like "NA").`
            : ""),
        { duration: unclear ? 8000 : 4000 }
      );
    } catch (err) {
      toast.error(getErrorMessage(err, "Bulk upload failed."), {
        duration: 9000,
      });
    } finally {
      setBulkUploading(false);
    }
  };

  if (!shop && shopError) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen gap-4 bg-stone-50 font-poppins px-4 text-center">
        <p className="text-gray-700">{shopError}</p>
        <button
          onClick={reloadShop}
          className="px-5 py-2 rounded-lg bg-orange-700 text-white hover:bg-orange-800"
        >
          Try again
        </button>
      </div>
    );
  }

  if (!shop) {
    return <LoadingScreen message="Opening your orders" />;
  }

  return (
    <div className="min-h-screen bg-stone-50 font-poppins">
      <TopProgressBar active={loading && loaded} />
      <Navbar shop={shop} account={account} onLogout={handleLogout} />
      <main id="main" tabIndex={-1} className="scroll-mt-24 outline-none p-4 md:p-8">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 mb-6">
          <h1 className="text-xl md:text-2xl font-bold text-gray-800">Orders</h1>

          <div className="flex flex-col md:flex-row md:items-center gap-3 md:gap-4">
            <div className="flex items-center gap-2 w-full md:w-auto">
              <SearchBar
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
              />
              <button
                onClick={() => setShowFilters(true)}
                className={`relative shrink-0 flex items-center gap-1 px-3 py-2 min-h-[44px] md:min-h-0 rounded-md border shadow-sm text-sm md:text-base ${
                  filterCount
                    ? "bg-orange-50 border-orange-400 text-orange-800"
                    : "bg-white border-gray-300 text-gray-700"
                }`}
              >
                <SlidersHorizontal size={18} /> Filters
                {filterCount > 0 && (
                  <span className="ml-1 min-w-5 h-5 px-1 rounded-full bg-orange-700 text-white text-xs flex items-center justify-center">
                    {filterCount}
                  </span>
                )}
              </button>
            </div>
            <ActionsBar
              onCreateClick={
                can(account, "createOrders")
                  ? () => setShowCreateModal(true)
                  : null
              }
              onFileChange={isAdmin(account) ? handleBulkUpload : null}
              onExportClick={isAdmin(account) ? () => setShowExport(true) : null}
            />
          </div>
        </div>

        <SummaryStrip
          summary={summary}
          filters={filters}
          onPick={(next) => {
            if (countActiveFilters(next) > 0) trackUse("orders.tile");
            applyFilters(next);
          }}
          amountsHidden={balanceHidden}
          onToggleAmounts={toggleBalanceHidden}
        />

        {can(account, "editOrders") && (
          <NeedsReviewBanner
            review={summary?.review}
            onOpen={() => {
              trackUse("orders.review_open");
              setShowReview(true);
            }}
          />
        )}

        <FilterChips
          filters={filters}
          onChange={(next) => {
            if (countActiveFilters(next) > 0) trackUse("orders.filter");
            applyFilters(next);
          }}
          onClearAll={() => applyFilters(EMPTY_FILTERS)}
        />

        {!loaded && ordersError ? (
          <div className="flex flex-col items-center gap-3 py-10 text-center">
            <p className="text-gray-700">{ordersError}</p>
            <button
              onClick={refetch}
              className="px-5 py-2 rounded-lg bg-orange-700 text-white hover:bg-orange-800"
            >
              Try again
            </button>
          </div>
        ) : !loaded ? (
          <OrdersSkeleton />
        ) : (
          // Keep the table on screen (dimmed) while the next page loads
          <div className={loading ? "opacity-60 transition-opacity" : ""}>
            <UpdatedLabel
              since={checkedAt}
              refreshing={refreshing || loading}
              onRefresh={handleRefreshClick}
              onGuide={() => setShowStatusGuide(true)}
            />
            <OrderList
              orders={orders}
              shop={shop}
              account={account}
              totalOrders={totalOrders}
              searching={Boolean(search) || filterCount > 0}
              maskAmounts={canSeeAmounts && listAmountsHidden}
              ordersPerPage={ordersPerPage}
              setOrdersPerPage={setOrdersPerPage}
              currentPage={currentPage}
              setCurrentPage={setCurrentPage}
              sortField={sortField}
              sortOrder={sortOrder}
              setSortField={handleSortField}
              setSortOrder={handleSortOrder}
              onUpdated={handleOrderUpdated}
              onBulkUpdated={handleOrdersUpdated}
              onDelete={handleOrderDeleted}
              onEditingChange={setEditingOrder}
            />
          </div>
        )}

        <WithOpening>
        {showExport && (
          <ExportDialog
            shopId={shop._id}
            totalOrders={totalOrders}
            params={{
              search: search || undefined,
              sortBy: sortField || undefined,
              sortDir: sortField ? sortOrder : undefined,
              ...filtersToParams(filters),
            }}
            summary={[
              ...(search ? [`Search: ${search}`] : []),
              ...filterChips(filters).map((chip) => chip.label),
            ]}
            onClose={() => setShowExport(false)}
          />
        )}

        {showReview && (
          <NeedsReviewDialog
            onClose={() => setShowReview(false)}
            onChanged={handleOrdersUpdated}
            onSnoozed={refreshSummary}
          />
        )}
        {showStatusGuide && <StatusGuideDialog shop={shop} onClose={() => setShowStatusGuide(false)} />}

        {showCreateModal && (
          <CreateOrderModal
            shopId={shop._id}
            defaultExecutive={account?.name || ""}
            canSeePrices={canSeeAmounts}
            canManageProducts={can(account, "manageProducts")}
            onClose={() => setShowCreateModal(false)}
            onOrderCreated={showFirstPageAgain}
          />
        )}

        {showMappingModal && (
          <MappingModal
            headers={excelHeaders}
            onConfirm={handleMappingConfirm}
            onClose={() => setShowMappingModal(false)}
          />
        )}
        </WithOpening>

        {showFilters && (
          <FilterPanel
            showAmounts={canSeeAmounts}
            filters={filters}
            onApply={applyFilters}
            onClose={() => setShowFilters(false)}
          />
        )}

        {showWhatsNew && <WhatsNewModal onConfirm={handleWhatsNewConfirmed} />}

        {bulkUploading && (
          <div className="fixed top-0 left-0 w-full h-full bg-black bg-opacity-40 flex items-center justify-center z-50">
            <div className="bg-white p-4 rounded-md shadow-lg w-[min(92vw,24rem)]">
              <WorkingNote label="Uploading orders..." hint="Please do not close this page. Many orders can take a minute." />
            </div>
          </div>
        )}
      </main>
    </div>
  );
};

export default OrdersPage;
