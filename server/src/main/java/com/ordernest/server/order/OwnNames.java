package com.ordernest.server.order;

import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

import org.bson.Document;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.stereotype.Component;

import com.ordernest.server.common.JsText;
import com.ordernest.server.common.JsValue;
import com.ordernest.server.security.CurrentShop;

/**
 * The names of the people who work in a shop (the owner and the staff). A customer name that is one of these is
 * almost always a mistake: someone typed their own name where the customer's name goes.
 */
@Component
class OwnNames {

    static final String MESSAGE =
            "This is the same as the name of the owner or a staff member of this shop. If the customer really has this name, confirm to save it. If you are not sure, leave the name empty.";

    /** The answer code the web app looks for, to ask "save it anyway?". */
    static final String CODE = "OWN_NAME";

    private final MongoTemplate mongo;

    OwnNames(MongoTemplate mongo) {
        this.mongo = mongo;
    }

    /** "  Nirmit   MADAAN " -> "nirmit madaan" */
    static String key(String name) {
        return JsText.collapse(name == null ? "" : name).toLowerCase(Locale.ROOT);
    }

    /** The names, as keys (see {@link #key}). */
    Set<String> of(CurrentShop shop) {
        Set<String> names = new HashSet<>();
        mongo.getCollection("users").find(new Document("$or", List.of(
                new Document("_id", shop.document().get("owner")),
                new Document("role", "staff").append("shopId", shop.id()))))
                .projection(new Document("name", 1))
                .forEach(person -> {
                    String name = key(JsValue.string(person.get("name")));
                    if (name.length() >= 3) { // a one or two letter name would stop real customers
                        names.add(name);
                    }
                });
        return names;
    }
}
