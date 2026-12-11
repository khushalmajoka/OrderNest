package com.ordernest.server.product;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.HashSet;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import org.bson.Document;

import com.ordernest.server.common.JsJsonModule;
import com.ordernest.server.common.JsOrder;
import com.ordernest.server.common.JsText;
import com.ordernest.server.common.JsValue;

/**
 * "Build the product list from old orders": splits the Product text of orders
 * into a name, a size and a quantity, so "12 by 18 frame", "Frame 12x18" and
 * "FRAME (12-18)" all become the product "Frame" with the size "12 x 18 inch".
 * Only reads. The rules are the Node server's.
 */
final class Suggestions {

    static final int MAX = 300;

    private static final int FLAGS = Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE;
    // what JavaScript counts as a space
    private static final String S = "[\\t\\n\\x0B\\f\\r \\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000\\ufeff]";
    private static final String N = "[0-9]++(?:\\.[0-9]++)?+";
    private static final String SEP = "(?:x|×|\\*|by|-|–)";
    private static final String UNIT = "(inches|inch|in|cm|feet|foot|ft)";
    private static final String BEFORE = "(?<![\\p{Nd}.])";
    private static final String PIECE_WORDS = "(?:pcs|pc|pics|pic|pieces|piece|nos)";

    private static final Pattern DIMENSIONS = Pattern.compile(BEFORE + "(" + N + ")" + S + "*+" + SEP + S + "*+(" + N + ")(?:" + S + "*+"
            + SEP + S + "*+(" + N + "))?(?:" + S + "*+" + UNIT + "\\b)?(?![\\p{Nd}])", FLAGS);
    private static final Pattern WEIGHT = Pattern.compile(BEFORE + "(" + N + ")" + S + "*+(kgs?|kilos?|grams?|gms?|g)\\b", FLAGS);
    private static final Pattern SPACE_DIMENSIONS = Pattern.compile(BEFORE + "([0-9]{1,3}(?:\\.[0-9]+)?)" + S
            + "+([0-9]{1,3}(?:\\.[0-9]+)?)(?![\\p{Nd}.])(?!" + S + "*(?:pcs|pc|pics|pic|pieces|piece|nos|kgs?|kilos?|grams?|gms?|g)\\b)(?:"
            + S + "*" + UNIT + "\\b)?", FLAGS);
    private static final Pattern PIECES = Pattern.compile(BEFORE + "([0-9]++)" + S + "*+" + PIECE_WORDS + "\\b\\.?", FLAGS);
    private static final Pattern THREE = Pattern.compile(BEFORE + "([0-9]{1,3})" + S + "+([0-9]{1,3}(?:\\.[0-9]+)?)" + S
            + "+([0-9]{1,3}(?:\\.[0-9]+)?)(?![\\p{Nd}.])");
    private static final Pattern BRACKETS = Pattern.compile("[()\\[\\]{}]");
    private static final Pattern LEADING = Pattern.compile("^([0-9]{1,5})" + S + "+(?=\\p{L})");
    private static final Pattern PUNCTUATION = Pattern.compile("[,:;/\\\\|]+");
    private static final Pattern EDGE = Pattern.compile("(?:^[-–.\\t\\n\\x0B\\f\\r \\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000\\ufeff]+)|(?:[-–.\\t\\n\\x0B\\f\\r \\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000\\ufeff]+$)");
    private static final Pattern TWO_LETTERS = Pattern.compile("\\p{L}{2}");
    private static final Pattern PLURAL_STAYS = Pattern.compile("(ss|us|is|ous)$");
    private static final Pattern PLURAL_ES = Pattern.compile("(xes|ches|shes|sses|zes)$");

    private static final Set<String> KEEP_UPPER = Set.of("LED", "MDF", "PVC", "UV", "ABS", "RGB", "DIY", "USB", "3D", "A3",
            "A4", "A5", "PET", "HD");
    private static final Set<String> NOISE = Set.of("ka", "ke", "ki", "size", "sz");
    private static final Set<String> EDGE_WORDS = Set.of("of", "for", "and", "with");
    private static final Set<String> KEEP_PLURAL = Set.of("glass", "dress", "canvas", "gas", "bus", "plus", "lens", "pants",
            "scissors", "jeans", "clothes", "series", "news", "tennis");

    private Suggestions() {
    }

    record Part(String name, Document size, String sizeLabel, String written, Double quantity) {
    }

    private static String unitOf(String raw) {
        String u = raw == null ? "" : raw.toLowerCase(Locale.ROOT);
        if (u.equals("cm")) {
            return "cm";
        }
        return u.equals("ft") || u.equals("feet") || u.equals("foot") ? "ft" : "inch";
    }

    private static String numberText(Object value) {
        return JsJsonModule.number(JsValue.number(value));
    }

    private static String titleCase(String text) {
        return Stream.of(text.split(" ", -1))
                .map(word -> Stream.of(word.split("-", -1)).map(part -> {
                    if (part.isEmpty()) {
                        return part;
                    }
                    if (KEEP_UPPER.contains(part.toUpperCase(Locale.ROOT))) {
                        return part.toUpperCase(Locale.ROOT);
                    }
                    return part.substring(0, 1).toUpperCase(Locale.ROOT) + part.substring(1).toLowerCase(Locale.ROOT);
                }).collect(Collectors.joining("-")))
                .collect(Collectors.joining(" "));
    }

    // "Frames" -> "Frame": only the last word, and only when it is clearly a plural
    private static String singular(String word) {
        String w = word.toLowerCase(Locale.ROOT);
        if (w.length() < 4 || KEEP_PLURAL.contains(w) || !w.endsWith("s") || PLURAL_STAYS.matcher(w).find()) {
            return word;
        }
        if (PLURAL_ES.matcher(w).find()) {
            return word.substring(0, word.length() - 2);
        }
        return w.endsWith("ies") ? word : word.substring(0, word.length() - 1);
    }

    private static String singularName(String name) {
        String[] words = name.split(" ", -1);
        words[words.length - 1] = singular(words[words.length - 1]);
        return String.join(" ", words);
    }

    private static String cut(String text, String piece) {
        int at = text.indexOf(piece);
        return text.substring(0, at) + " " + text.substring(at + piece.length());
    }

    private static boolean above0(String a, String b) {
        return Double.parseDouble(a) > 0 && Double.parseDouble(b) > 0;
    }

    /** One product written in a piece of text, or null. */
    private static Part parsePart(String text) {
        String rest = text;
        Document size = new Document("kind", "none");
        String sizeLabel = "";
        String written = "";
        Double threeQuantity = null;

        String whole = null;
        String first = null;
        String second = null;
        String third = null;
        String unit = null;
        Matcher dim = DIMENSIONS.matcher(rest);
        if (dim.find() && above0(dim.group(1), dim.group(2))) {
            whole = dim.group();
            first = dim.group(1);
            second = dim.group(2);
            third = dim.group(3);
            unit = dim.group(4);
        } else {
            // three numbers in a row ("5 12 18 frame"): how many, then the size
            Matcher three = THREE.matcher(rest);
            if (three.find() && above0(three.group(2), three.group(3))) {
                threeQuantity = Double.parseDouble(three.group(1));
                whole = three.group();
                first = three.group(2);
                second = three.group(3);
            } else {
                Matcher spaced = SPACE_DIMENSIONS.matcher(rest);
                if (spaced.find() && above0(spaced.group(1), spaced.group(2))) {
                    whole = spaced.group();
                    first = spaced.group(1);
                    second = spaced.group(2);
                    unit = spaced.group(3);
                }
            }
        }
        if (whole != null) {
            List<String> numbers = new ArrayList<>(List.of(numberText(first), numberText(second)));
            if (third != null) {
                numbers.add(numberText(third));
            }
            String dimUnit = unitOf(unit);
            // 8 x 10 and 10 x 8 are one size: the smaller first ("written" keeps how it was typed)
            double low = Math.min(Double.parseDouble(numbers.get(0)), Double.parseDouble(numbers.get(1)));
            double high = Math.max(Double.parseDouble(numbers.get(0)), Double.parseDouble(numbers.get(1)));
            size = new Document("kind", "dimensions").append("length", low).append("breadth", high);
            List<String> sides = new ArrayList<>(List.of(JsJsonModule.number(low), JsJsonModule.number(high)));
            if (third != null) {
                size.append("height", Double.parseDouble(numbers.get(2)));
                sides.add(numbers.get(2));
            }
            size.append("dimUnit", dimUnit);
            sizeLabel = String.join(" x ", sides) + " " + dimUnit;
            written = String.join(" x ", numbers) + " " + dimUnit;
            rest = cut(rest, whole);
        } else {
            Matcher weight = WEIGHT.matcher(rest);
            if (weight.find() && Double.parseDouble(weight.group(1)) > 0) {
                String weightUnit = weight.group(2).toLowerCase(Locale.ROOT).startsWith("k") ? "kg" : "g";
                size = new Document("kind", "weight").append("weight", Double.parseDouble(weight.group(1)))
                        .append("weightUnit", weightUnit);
                sizeLabel = numberText(weight.group(1)) + " " + weightUnit;
                rest = cut(rest, weight.group());
            }
        }

        // how many (not part of the name): "5 pcs", or a number in front: "4 sachet"
        Double quantity = threeQuantity;
        Matcher pieces = PIECES.matcher(rest);
        if (pieces.find()) {
            if (quantity == null) {
                quantity = Double.parseDouble(pieces.group(1));
            }
            rest = cut(rest, pieces.group());
        }
        rest = JsText.collapse(BRACKETS.matcher(rest).replaceAll(" "));
        Matcher leading = LEADING.matcher(rest);
        if (leading.find()) {
            if (quantity == null) {
                quantity = Double.parseDouble(leading.group(1));
            }
            rest = rest.substring(leading.group().length());
        }

        // tidy the name
        List<String> words = new ArrayList<>(Stream.of(JsText.collapse(PUNCTUATION.matcher(rest).replaceAll(" ")).split(" "))
                .filter(w -> !w.isEmpty() && !NOISE.contains(w.toLowerCase(Locale.ROOT)))
                .map(w -> EDGE.matcher(w).replaceAll(""))
                .filter(w -> !w.isEmpty())
                .toList());
        while (!words.isEmpty() && EDGE_WORDS.contains(words.getFirst().toLowerCase(Locale.ROOT))) {
            words.removeFirst();
        }
        while (!words.isEmpty() && EDGE_WORDS.contains(words.getLast().toLowerCase(Locale.ROOT))) {
            words.removeLast();
        }
        String name = singularName(titleCase(String.join(" ", words)));
        name = JsText.trim(name.substring(0, Math.min(100, name.length())));
        if (name.length() < 2 || !TWO_LETTERS.matcher(name).find()) {
            return null;
        }
        return new Part(name, size, sizeLabel, written, quantity);
    }

    /** Name and size as one key: capitals and a plural "s" do not matter. */
    static String keyOf(String name, String sizeLabel) {
        return singularName(titleCase(JsText.collapse(name))).toLowerCase(Locale.ROOT) + "|" + sizeLabel.toLowerCase(Locale.ROOT);
    }

    /** The size of a saved product with the smaller number first. */
    static String sizeLabelOf(Document product) {
        if (isReversed(product)) {
            Document size = (Document) product.get("size");
            return Stream.of(size.get("breadth"), size.get("length"), size.get("height")).filter(Objects::nonNull)
                    .map(Suggestions::numberText).collect(Collectors.joining(" x ")) + " " + size.get("dimUnit");
        }
        return Families.str(product, "sizeLabel");
    }

    static boolean isReversed(Document product) {
        return product.get("size") instanceof Document size && "dimensions".equals(size.get("kind"))
                && JsValue.number(size.get("length")) > JsValue.number(size.get("breadth"));
    }

    private static final class Group {
        final String key;
        final Part first;
        int count;
        final Map<Double, Integer> prices = new LinkedHashMap<>();
        final Map<String, Integer> written = new LinkedHashMap<>();

        Group(String key, Part first) {
            this.key = key;
            this.first = first;
        }
    }

    /**
     * @param existing keys of the products already in the list
     * @param min      how many orders must have it (2 = ignore one-off typos)
     */
    static Map<String, Object> suggest(List<Document> orders, Set<String> existing, int min, boolean withPrices) {
        Map<String, Group> groups = new LinkedHashMap<>();
        Set<String> known = new HashSet<>();
        for (Document order : orders) {
            if (order.get("lines") instanceof List<?> lines && !lines.isEmpty()) {
                continue; // already built from the list
            }
            // the text of an order -> its products ("Frame 12x18 + Resin 8x11" is two)
            String[] pieces = Families.str(order, "item").split("\\+", -1);
            for (String piece : pieces) {
                Part part = parsePart(piece);
                if (part == null) {
                    continue;
                }
                String key = keyOf(part.name(), part.sizeLabel());
                if (existing.contains(key)) {
                    known.add(key);
                    continue;
                }
                Group group = groups.computeIfAbsent(key, k -> new Group(k, part));
                group.count++;
                if (!part.written().isEmpty()) {
                    group.written.merge(part.written(), 1, Integer::sum);
                }
                double total = JsValue.number(order.get("total"));
                if (pieces.length == 1 && Double.isFinite(total) && total > 0) {
                    boolean many = part.quantity() != null && part.quantity() != 0;
                    double unit = Math.round((many ? total / part.quantity() : total) * 100) / 100.0;
                    if (unit > 0) {
                        group.prices.merge(unit, 1, Integer::sum);
                    }
                }
            }
        }

        List<Group> all = groups.values().stream().filter(g -> g.count >= min)
                .sorted(Comparator.<Group>comparingInt(g -> -g.count).thenComparing(g -> g.key, JsOrder.LOCALE))
                .toList();
        List<Map<String, Object>> suggestions = all.stream().limit(MAX).map(g -> {
            Map<String, Object> shown = new LinkedHashMap<>();
            shown.put("name", g.first.name());
            shown.put("size", g.first.size());
            shown.put("sizeLabel", g.first.sizeLabel());
            shown.put("count", g.count);
            // how the size was typed, when it was typed both ways (8 x 10 and 10 x 8)
            if (g.written.size() > 1) {
                shown.put("writtenAs", g.written.entrySet().stream()
                        .sorted(Comparator.<Map.Entry<String, Integer>>comparingInt(e -> -e.getValue()))
                        .map(e -> {
                            Map<String, Object> as = new LinkedHashMap<>();
                            as.put("label", e.getKey());
                            as.put("count", e.getValue());
                            return as;
                        }).toList());
            }
            if (withPrices && !g.prices.isEmpty()) {
                // the price most of those orders had; the lower one when two are equally common
                Map.Entry<Double, Integer> best = g.prices.entrySet().stream()
                        .min(Comparator.<Map.Entry<Double, Integer>>comparingInt(e -> -e.getValue())
                                .thenComparingDouble(Map.Entry::getKey))
                        .orElseThrow();
                shown.put("usualPrice", best.getKey());
                shown.put("usualCount", best.getValue());
            }
            return shown;
        }).toList();

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("suggestions", suggestions);
        result.put("groups", all.size());
        result.put("orders", all.stream().mapToInt(g -> g.count).sum());
        result.put("alreadyInList", known.size());
        return result;
    }
}
