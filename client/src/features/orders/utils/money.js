// What a customer still has to pay on an order (0 when it is paid)
export const dueOf = (order) => Math.max(0, (Number(order?.total) || 0) - (Number(order?.advance) || 0));
export const rupees = (n) => `₹${Number(n || 0).toLocaleString("en-IN")}`;
// "Payment received" is for orders with money still to come (not cancelled ones)
export const canTakePayment = (order) => order?.status !== "Cancelled" && dueOf(order) > 0;
