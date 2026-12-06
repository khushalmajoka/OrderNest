package com.ordernest.server.order;

import java.util.List;

/** The statuses an order can have, and which of them mean what. */
final class OrderStatuses {

    static final String RECEIVED = "Order Received";
    static final String CLOSED_OLD = "Closed (old)";

    static final List<String> ALL = List.of(RECEIVED, "Pending", "In Progress", "Completed",
            "Ready to Dispatch/Pick-Up", "Dispatched", "Delivered", "Cancelled", CLOSED_OLD);

    /** Not "open" any more. */
    static final List<String> FINISHED = List.of("Delivered", "Cancelled", CLOSED_OLD);

    /** Their balance is not money still to collect. */
    static final List<String> NO_BALANCE = List.of("Cancelled", CLOSED_OLD);

    /** Open orders in these statuses were most likely handed over already. */
    static final List<String> PROBABLY_DELIVERED = List.of("Ready to Dispatch/Pick-Up", "Dispatched");

    private OrderStatuses() {
    }
}
