package com.ordernest.server.shop;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.bson.Document;

/**
 * A shop as the Node server sends it: the stored record, with the values a shop
 * has when nothing was said, without empty groups, and never the catalog link.
 */
final class ShopView {

    private ShopView() {
    }

    static Map<String, Object> of(Document shop) {
        Document copy = new Document(shop);
        copy.remove("catalog");
        copy.putIfAbsent("address", "");
        copy.putIfAbsent("isSetupComplete", false);
        copy.putIfAbsent("totalOrderCount", 0);
        copy.putIfAbsent("slipNote", "");
        return withoutEmptyGroups(copy);
    }

    private static Map<String, Object> withoutEmptyGroups(Map<?, ?> group) {
        Map<String, Object> kept = new LinkedHashMap<>();
        group.forEach((key, value) -> {
            Object shown = shown(value);
            if (!(shown instanceof Map<?, ?> map && map.isEmpty())) {
                kept.put((String) key, shown);
            }
        });
        return kept;
    }

    private static Object shown(Object value) {
        if (value instanceof Map<?, ?> group) {
            return withoutEmptyGroups(group);
        }
        if (value instanceof List<?> list) {
            return list.stream().map(ShopView::shown).toList();
        }
        return value;
    }
}
