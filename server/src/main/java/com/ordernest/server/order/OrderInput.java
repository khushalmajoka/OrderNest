package com.ordernest.server.order;

import java.util.Date;
import java.util.regex.Pattern;

import com.ordernest.server.common.CustomerName;
import com.ordernest.server.common.JsText;
import com.ordernest.server.common.JsValue;

import tools.jackson.databind.JsonNode;

/**
 * Checks the name, money, status and date of an order before it is saved. Used
 * by create, edit and Excel upload, so all three follow the same rules.
 */
final class OrderInput {

    /**
     * @param error        null when everything is fine
     * @param customerName null when no name was sent
     * @param date         null when no delivery date was sent
     * @param clearDate    the date was sent empty on purpose (remove it)
     * @param nameCleared  an Excel name that is not a real name was left empty
     */
    record Checked(String error, String customerName, double total, double advance, Date date, boolean clearDate,
            boolean nameCleared) {

        static Checked wrong(String error) {
            return new Checked(error, null, 0, 0, null, false, false);
        }

        double balance() {
            return total - advance; // always worked out here, never trusted from the screen
        }
    }

    private record Amount(Double value, boolean error) {
    }

    private static final Pattern DIGIT = Pattern.compile("\\p{Nd}");
    private static final Pattern MONEY_NOISE = Pattern.compile(
            "[,₹\\t\\n\\x0B\\f\\r \\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000\\ufeff]");
    private static final Pattern PHONE_NOISE = Pattern.compile(
            "[\\-()\\t\\n\\x0B\\f\\r \\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000\\ufeff]");
    private static final Pattern PHONE = Pattern.compile("[0-9]{10,13}");
    private static final int MAX_ADDRESS = 500;
    static final int MAX_NOTES = 500;

    private OrderInput() {
    }

    private static boolean given(JsonNode value) {
        return value != null && !value.isNull() && !value.isMissingNode();
    }

    /**
     * @param totalRequired    create and edit need a total; Excel rows may leave it empty
     * @param existingExecutive the order's executive now: an old value left alone is never refused
     * @param existingName      the same for the customer's name
     */
    static Checked check(JsonNode input, boolean totalRequired, String existingExecutive, String existingName,
            boolean junkNameAsEmpty) {
        return check(input, totalRequired, existingExecutive, existingName, junkNameAsEmpty, java.util.Set.of());
    }

    /** @param ownNames keys of the names of the shop's own people: a customer name equal to one of them is refused */
    static Checked check(JsonNode input, boolean totalRequired, String existingExecutive, String existingName,
            boolean junkNameAsEmpty, java.util.Set<String> ownNames) {
        String[][] limits = { { "customerName", "Customer name", "100" }, { "item", "Item", "200" },
                { "orderExecutive", "Order executive", "100" } };
        for (String[] limit : limits) {
            JsonNode value = input.get(limit[0]);
            if (!given(value)) {
                continue;
            }
            if (value.isObject() || value.isArray()) {
                return Checked.wrong(limit[1] + " must be text.");
            }
            if (JsValue.string(value).length() > Integer.parseInt(limit[2])) {
                return Checked.wrong(limit[1] + " is too long (" + limit[2] + " letters at most).");
            }
        }
        JsonNode executive = input.get("orderExecutive");
        if (executive != null && (executive.isString() || executive.isNumber())) {
            String typed = JsText.trim(JsValue.string(executive));
            String old = JsText.trim(existingExecutive == null ? "" : existingExecutive);
            if (!typed.isEmpty() && DIGIT.matcher(typed).find() && !typed.equals(old)) {
                return Checked.wrong("Order executive must be a name. Numbers are not allowed.");
            }
        }
        String customerName = null;
        boolean nameCleared = false;
        if (given(input.get("customerName"))) {
            customerName = JsText.collapse(JsValue.string(input.get("customerName")));
            if (!customerName.equals(JsText.collapse(existingName == null ? "" : existingName))) {
                String problem = CustomerName.problem(customerName);
                if (problem == null && ownNames.contains(OwnNames.key(customerName))) {
                    problem = OwnNames.MESSAGE;
                }
                if (problem != null) {
                    if (!junkNameAsEmpty) {
                        return Checked.wrong(problem);
                    }
                    customerName = "";
                    nameCleared = true;
                }
            }
        }

        String phone = phoneProblem(input.get("phone"));
        if (phone != null) {
            return Checked.wrong(phone);
        }
        JsonNode address = input.get("address");
        if (given(address)) {
            if (!address.isString()) {
                return Checked.wrong("Address must be text.");
            }
            if (address.stringValue().length() > MAX_ADDRESS) {
                return Checked.wrong("Address is too long (" + MAX_ADDRESS + " letters at most).");
            }
        }

        JsonNode notes = input.get("notes");
        if (given(notes)) {
            if (!notes.isString()) {
                return Checked.wrong("Notes must be text.");
            }
            if (notes.stringValue().length() > MAX_NOTES) {
                return Checked.wrong("The notes are too long (" + MAX_NOTES + " letters at most).");
            }
        }

        Amount total = amount(input.get("total"));
        Amount advance = amount(input.get("advance"));
        JsonNode sentDate = input.get("expectedDeliveryDate");
        boolean noDate = !given(sentDate) || (sentDate.isString() && sentDate.stringValue().isEmpty());
        Date date = noDate ? null : date(sentDate);

        if (total.error()) {
            return Checked.wrong("Total amount must be a number.");
        }
        if (advance.error()) {
            return Checked.wrong("Advance must be a number.");
        }
        if (!noDate && date == null) {
            return Checked.wrong("Expected delivery date is not a valid date.");
        }
        if (total.value() == null && totalRequired) {
            return Checked.wrong("Total amount is required.");
        }
        double totalValue = total.value() == null ? 0 : total.value();
        double advanceValue = advance.value() == null ? 0 : advance.value();
        if (totalValue < 0) {
            return Checked.wrong("Total amount cannot be negative.");
        }
        if (advanceValue < 0) {
            return Checked.wrong("Advance cannot be negative.");
        }
        if (advanceValue > totalValue) {
            return Checked.wrong("Advance cannot be more than the total amount.");
        }
        JsonNode status = input.get("status");
        if (status != null && !(status.isString() && status.stringValue().isEmpty())
                && !(status.isString() && OrderStatuses.ALL.contains(status.stringValue()))) {
            return Checked.wrong("Status must be one of: " + String.join(", ", OrderStatuses.ALL) + ".");
        }
        // "sent empty" means "" or null, not "left out"
        boolean clearDate = sentDate != null && (sentDate.isNull() || (sentDate.isString() && sentDate.stringValue().isEmpty()));
        return new Checked(null, customerName, totalValue, advanceValue, date, clearDate, nameCleared);
    }

    // "1,500", "₹ 1500" and 1500 all mean 1500. Empty means "not given".
    private static Amount amount(JsonNode raw) {
        if (!given(raw)) {
            return new Amount(null, false);
        }
        if (raw.isNumber()) {
            double value = raw.doubleValue();
            return Double.isFinite(value) ? new Amount(value, false) : new Amount(null, true);
        }
        if (!raw.isString()) {
            return new Amount(null, true);
        }
        String cleaned = MONEY_NOISE.matcher(raw.stringValue()).replaceAll("");
        if (cleaned.isEmpty()) {
            return new Amount(null, false);
        }
        double value = JsValue.number((Object) cleaned);
        return Double.isFinite(value) ? new Amount(value, false) : new Amount(null, true);
    }

    private static Date date(JsonNode raw) {
        if (raw.isNumber() || raw.isBoolean()) {
            double millis = JsValue.number(raw);
            return Math.abs(millis) <= 8.64e15 ? new Date((long) millis) : null;
        }
        return raw.isObject() ? null : Days.parse(JsValue.string(raw));
    }

    // 10 digits, or with a country or zero prefix. Empty is allowed.
    private static String phoneProblem(JsonNode raw) {
        if (!given(raw) || (raw.isString() && raw.stringValue().isEmpty())) {
            return null;
        }
        if (!raw.isString() && !raw.isNumber()) {
            return "Phone must be text or a number.";
        }
        String digits = PHONE_NOISE.matcher(JsText.trim(JsValue.string(raw))).replaceAll("");
        if (digits.startsWith("+")) {
            digits = digits.substring(1);
        }
        if (digits.isEmpty() || PHONE.matcher(digits).matches()) {
            return null;
        }
        return "Phone number must be 10 digits (a +91 or 0 in front is fine).";
    }
}
