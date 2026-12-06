package com.ordernest.server.order;

import java.util.List;

import org.bson.Document;

import com.ordernest.server.security.Account;
import com.ordernest.server.security.Permission;

/**
 * Orders as they are sent. Money is only for people who may see it: everyone
 * else gets orders without these fields.
 */
final class OrderViews {

    private OrderViews() {
    }

    static boolean seesAmounts(Account account) {
        return account.can(Permission.VIEW_AMOUNTS);
    }

    /** With the values an order has when nothing was saved for them. */
    static Document withDefaults(Document stored) {
        Document order = new Document(stored);
        order.putIfAbsent("advance", 0);
        order.putIfAbsent("balance", 0);
        order.putIfAbsent("status", OrderStatuses.RECEIVED);
        if (order.get("lines") instanceof List<?> lines) {
            order.put("lines", lines.stream().map(line -> {
                if (!(line instanceof Document saved)) {
                    return line;
                }
                Document copy = new Document(saved);
                copy.putIfAbsent("unit", "piece");
                return copy;
            }).toList());
        }
        return order;
    }

    static Document withoutAmounts(Document order) {
        Document plain = new Document(order);
        plain.remove("total");
        plain.remove("advance");
        plain.remove("balance");
        // prices of the products on the order are amounts too
        if (plain.get("lines") instanceof List<?> lines) {
            plain.put("lines", lines.stream().map(line -> {
                if (!(line instanceof Document saved)) {
                    return line;
                }
                Document copy = new Document(saved);
                copy.remove("unitPrice");
                return copy;
            }).toList());
        }
        return plain;
    }

    static Document forAccount(Account account, Document order) {
        return seesAmounts(account) ? order : withoutAmounts(order);
    }
}
