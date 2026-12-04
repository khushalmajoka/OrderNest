package com.ordernest.server.shop;

import java.util.List;

/** The fixed lists the settings are checked against; the same as the Node server's (a test checks). */
final class ShopLists {

    static final List<String> ORDER_STATUSES = List.of("Order Received", "Pending", "In Progress", "Completed",
            "Ready to Dispatch/Pick-Up", "Dispatched", "Delivered", "Cancelled", "Closed (old)");

    /** The statuses a shop may switch off. */
    static final List<String> HIDEABLE_STATUSES = List.of("Pending", "In Progress", "Completed",
            "Ready to Dispatch/Pick-Up", "Dispatched");

    static final List<String> COLOR_NAMES = List.of("yellow", "orange", "red", "pink", "purple", "blue", "teal",
            "green", "gray");

    static final List<String> TABLE_COLUMNS = List.of("orderId", "customerName", "item", "phone", "total", "advance",
            "balance", "status", "delivery", "orderExecutive", "address", "createdAt", "updatedAt");

    static final List<String> SLIP_FIELDS = List.of("logo", "shopName", "shopPhone", "shopAddress", "orderId",
            "customerName", "customerPhone", "deliveryAddress", "item", "productNote", "expectedDelivery", "executive",
            "orderDate", "amount", "totals");

    /** Where a SKU code can be shown: the Products list, the product picker of Create order, the delivery slip, the Excel file. */
    static final List<String> SKU_PLACES = List.of("products", "picker", "slip", "excel");

    static final List<String> LANGUAGES = List.of("en", "hi", "hinglish");
    static final List<String> MESSAGE_TAGS = List.of("name", "shop", "orderId", "status", "link");
    static final int MESSAGE_MAX_LENGTH = 600;

    static final int REVIEW_DEFAULT_DAYS = 5;
    static final int REVIEW_MIN_DAYS = 1;
    static final int REVIEW_MAX_DAYS = 60;

    private ShopLists() {
    }
}
