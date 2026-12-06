package com.ordernest.server.product;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * How a product name is written, the way shopping websites write it: each main word starts with a capital, small
 * words (with, and, of, ...) stay small, short codes (LED, MDF, 3D, A4) stay as they are, and a size is written
 * "17 x 23". A name typed in capitals only ("WOODEN FRAME") is written normally. Only letters of scripts that have
 * capitals change (Hindi stays as typed).
 */
public final class ProductNames {

    private static final java.util.regex.Pattern DIGIT = java.util.regex.Pattern.compile("\\d");
    private static final Set<String> SMALL = Set.of("a", "an", "and", "as", "at", "but", "by", "for", "from", "in", "of",
            "on", "or", "per", "the", "to", "with", "without", "x");
    private static final Set<String> UNITS = Set.of("cm", "mm", "m", "kg", "g", "gm", "ml", "l", "ltr", "inch", "inches",
            "ft", "pc", "pcs", "sq");
    // 17/23, 17x23, 17X23, 17*23, 17×23 between two numbers: a size
    private static final Pattern SIZE = Pattern.compile(
            "(?<![\\p{L}\\p{N}.])(\\d+(?:\\.\\d+)?)\\s*[/xX×*]\\s*(\\d+(?:\\.\\d+)?)(?:\\s*[/xX×*]\\s*(\\d+(?:\\.\\d+)?))?(?![\\p{L}\\p{N}])");
    private static final boolean ON = !"false".equalsIgnoreCase(System.getenv("TIDY_PRODUCT_NAMES"));

    private ProductNames() {
    }

    /** The name as it is written (spaces tidied too). Unchanged when the switch TIDY_PRODUCT_NAMES=false is set. */
    public static String tidy(String name) {
        if (!ON || name == null) {
            return name;
        }
        return write(name);
    }

    /** Does this shop want its product names written the same way? On unless the admin switched it off in Settings. */
    public static boolean on(com.ordernest.server.security.CurrentShop shop) {
        return !Boolean.FALSE.equals(shop.document().get("consistentNames"));
    }

    static String write(String name) {
        String sized = SIZE.matcher(name.trim().replaceAll("\\s+", " ")).replaceAll(m -> Matcher.quoteReplacement(m.group(1) + " x " + m.group(2) + (m.group(3) != null ? " x " + m.group(3) : "")));
        long letters = sized.codePoints().filter(Character::isLetter).count();
        String shout = sized.replace(" x ", " X "); // the "x" of a size is small even in a name typed in capitals
        boolean shouting = letters > 4 && shout.equals(shout.toUpperCase(Locale.ROOT)) && !shout.equals(shout.toLowerCase(Locale.ROOT));
        String[] words = sized.split(" ");
        List<String> out = new ArrayList<>();
        for (int i = 0; i < words.length; i++) {
            String word = words[i];
            String previous = i == 0 ? "" : words[i - 1];
            out.add(word(shouting ? word.toLowerCase(Locale.ROOT) : word, i == 0 || i == words.length - 1, previous));
        }
        return String.join(" ", out);
    }

    private static String word(String word, boolean edge, String previous) {
        if (word.isEmpty()) {
            return word;
        }
        String letters = word.replaceAll("[^\\p{L}]", "");
        if (letters.isEmpty()) {
            return word; // numbers, signs
        }
        String lower = word.toLowerCase(Locale.ROOT);
        // a unit after a number stays small: 8 x 10 inch
        if (UNITS.contains(lower) && DIGIT.matcher(previous).find()) {
            return lower;
        }
        // short codes and mixed words keep what was typed: LED, MDF, 3D, A4, iPhone
        boolean hasDigit = DIGIT.matcher(word).find();
        boolean upper = letters.equals(letters.toUpperCase(Locale.ROOT)) && !letters.equals(letters.toLowerCase(Locale.ROOT));
        boolean inner = !letters.equals(letters.toLowerCase(Locale.ROOT)) && !letters.equals(capital(letters.toLowerCase(Locale.ROOT)));
        if (hasDigit && !word.equals(lower)) {
            return word;
        }
        if (upper && letters.length() <= 4 && letters.length() >= 2) {
            return word;
        }
        if (inner) {
            return word;
        }
        if (!edge && SMALL.contains(lower)) {
            return lower;
        }
        // capital after "-", "/" and an opening bracket or quote: Wall-Mounted, (Small)
        StringBuilder built = new StringBuilder();
        boolean start = true;
        for (int i = 0; i < word.length(); i++) {
            char c = word.charAt(i);
            if (Character.isLetter(c)) {
                built.append(start ? Character.toUpperCase(c) : Character.toLowerCase(c));
                start = false;
            } else {
                built.append(c);
                // after an apostrophe inside a word the letter stays small (Women's); after - / ( the next one is a capital
                start = c == '-' || c == '/' || c == '(' || c == '"' || c == '“' || c == '[';
            }
        }
        return built.toString();
    }

    private static String capital(String lowerWord) {
        return lowerWord.isEmpty() ? lowerWord : Character.toUpperCase(lowerWord.charAt(0)) + lowerWord.substring(1);
    }
}
