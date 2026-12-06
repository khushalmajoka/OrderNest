package com.ordernest.server.shop;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.junit.jupiter.api.Test;

/** The settings are checked against the same lists as in the Node server. */
class ShopListsTest {

    private static final Path MODELS = Path.of("../server-node/models");
    private static final Pattern QUOTED = Pattern.compile("\"([^\"]*)\"");

    @Test
    void sameListsAsTheNodeServer() throws IOException {
        assertEquals(all("orderStatuses.js"), ShopLists.ORDER_STATUSES);
        assertEquals(all("statusColors.js"), ShopLists.COLOR_NAMES);
        assertEquals(all("tableColumns.js"), ShopLists.TABLE_COLUMNS);
        assertEquals(all("slipFields.js"), ShopLists.SLIP_FIELDS);
        assertEquals(named("whatsappMessages.js", "LANGUAGES"), ShopLists.LANGUAGES);
        assertEquals(named("whatsappMessages.js", "TAGS"), ShopLists.MESSAGE_TAGS);
    }

    // every quoted word of the list, with the comments taken out
    private static List<String> all(String file) throws IOException {
        String code = Files.readString(MODELS.resolve(file)).replaceAll("//[^\n]*", "");
        return quoted(code);
    }

    private static List<String> named(String file, String name) throws IOException {
        Matcher list = Pattern.compile(name + ":\\s*\\[([^\\]]*)\\]").matcher(Files.readString(MODELS.resolve(file)));
        if (!list.find()) {
            throw new IllegalStateException(name + " not found in " + file);
        }
        return quoted(list.group(1));
    }

    private static List<String> quoted(String code) {
        return QUOTED.matcher(code).results().map(found -> found.group(1)).toList();
    }
}
