package com.ordernest.server.order;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.LocalDate;
import java.util.Date;
import java.util.List;

import org.bson.Document;
import org.junit.jupiter.api.Test;

import com.ordernest.server.activity.ActivityLog.Change;

import tools.jackson.databind.ObjectMapper;

/** The rules of an order that need no database. */
class OrderRulesTest {

    private static final ObjectMapper JSON = new ObjectMapper();

    private static OrderInput.Checked check(String body) {
        return OrderInput.check(JSON.readTree(body), true, null, null, false);
    }

    @Test
    void moneyIsReadAsPeopleTypeItAndTheBalanceIsWorkedOut() {
        OrderInput.Checked checked = check("{\"total\":\"₹ 1,500\",\"advance\":\"500\",\"balance\":99999}");
        assertNull(checked.error());
        assertEquals(1500, checked.total());
        assertEquals(1000, checked.balance());
    }

    @Test
    void wrongInputIsRefusedWithAClearMessage() {
        assertEquals("Total amount is required.", check("{}").error());
        assertEquals("Total amount must be a number.", check("{\"total\":\"abc\"}").error());
        assertEquals("Advance cannot be more than the total amount.", check("{\"total\":10,\"advance\":11}").error());
        assertEquals("Expected delivery date is not a valid date.", check("{\"total\":1,\"expectedDeliveryDate\":\"tomorrow\"}").error());
        assertEquals("Phone number must be 10 digits (a +91 or 0 in front is fine).", check("{\"total\":1,\"phone\":\"12345\"}").error());
        assertEquals("Order executive must be a name. Numbers are not allowed.", check("{\"total\":1,\"orderExecutive\":\"Ravi 2\"}").error());
        assertEquals("That does not look like a real name. Type the real name, or leave it empty.", check("{\"total\":1,\"customerName\":\"NA\"}").error());
    }

    @Test
    void anEmptyDateRemovesItButALeftOutDateDoesNot() {
        assertTrue(check("{\"total\":1,\"expectedDeliveryDate\":\"\"}").clearDate());
        assertFalse(check("{\"total\":1}").clearDate());
    }

    @Test
    void daysBehaveLikeTheNodeServer() {
        assertEquals(LocalDate.of(2026, 3, 2), Days.loose("2026-02-30")); // rolls into March
        assertNull(Days.loose("2026-13-01"));
        assertEquals("05 Sept 2026", Days.shown(LocalDate.of(2026, 9, 5)));
    }

    @Test
    void theProductTextFollowsTheProductsAndIsNeverTooLong() {
        List<Document> two = List.of(new Document("name", "Cake").append("sizeLabel", "1 kg"), new Document("name", "Card"));
        assertEquals("Cake (1 kg), Card", OrderLines.itemText(two));
        assertEquals(200, OrderLines.itemText(java.util.Collections.nCopies(60, two.getFirst())).length());
    }

    @Test
    void peopleWithoutTheRightSeeNoMoneyAnywhere() {
        Document order = new Document("total", 10).append("advance", 1).append("balance", 9).append("item", "x")
                .append("lines", List.of(new Document("name", "x").append("unitPrice", 10).append("quantity", 1)));
        Document plain = OrderViews.withoutAmounts(order);
        assertFalse(plain.containsKey("total") || plain.containsKey("advance") || plain.containsKey("balance"));
        assertFalse(((Document) ((List<?>) plain.get("lines")).getFirst()).containsKey("unitPrice"));
        assertEquals(10, order.get("total")); // the stored order is not touched
    }

    @Test
    void theHistoryListsOnlyWhatChanged() {
        Document before = new Document("status", "Pending").append("total", 100).append("customerName", "Asha");
        Document after = new Document("status", "Delivered").append("total", 150.5).append("customerName", "Asha")
                .append("expectedDeliveryDate", new Date(0));
        assertEquals(List.of(
                new Change("Total", "₹100", "₹150.5"),
                new Change("Status", "Pending", "Delivered"),
                new Change("Delivery date", "(empty)", "01 Jan 1970")), OrderChanges.between(before, after));
    }

    @Test
    void needsReviewIsOnForFiveDaysUnlessTheShopSaysOtherwise() {
        assertEquals(new NeedsReview.Settings(true, 5), NeedsReview.of(new Document()));
        assertEquals(new NeedsReview.Settings(false, 60),
                NeedsReview.of(new Document("needsReview", new Document("enabled", false).append("days", 900))));
    }
}
