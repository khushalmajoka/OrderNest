package com.ordernest.server.security;

/** What a staff member can be allowed to do. Seeing orders is always allowed. */
public enum Permission {
    CREATE_ORDERS("createOrders"),
    EDIT_ORDERS("editOrders"),
    DELETE_ORDERS("deleteOrders"),
    SHARE_SLIP("shareSlip"),
    VIEW_AMOUNTS("viewAmounts"),
    MANAGE_PRODUCTS("manageProducts"),
    VIEW_CUSTOMERS("viewCustomers"),
    VIEW_REPORTS("viewReports");

    private final String key;

    Permission(String key) {
        this.key = key;
    }

    /** A saved on/off value, read the way the Node server reads one (older records may not hold true or false). */
    public static boolean isOn(Object saved) {
        return switch (saved) {
            case null -> false;
            case Boolean yes -> yes;
            case Number number -> number.doubleValue() == 1;
            case String text -> text.equals("true") || text.equals("1") || text.equals("yes");
            default -> false;
        };
    }

    /** The name saved in the database. */
    public String key() {
        return key;
    }
}
