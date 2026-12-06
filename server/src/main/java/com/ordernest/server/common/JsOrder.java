package com.ordernest.server.common;

import java.util.Comparator;

/**
 * The order of JavaScript's localeCompare for the texts this app sorts: spaces,
 * then punctuation and symbols, then digits, then letters (capitals do not
 * matter unless nothing else differs; then small letters come first).
 */
public final class JsOrder {

    // punctuation and symbols in the order Node puts them
    private static final String MARKS = "_-,;:!?.'\"()[]{}@*/\\&#%`^+<=>|~$₹";

    public static final Comparator<String> LOCALE = JsOrder::compare;

    private JsOrder() {
    }

    private static int compare(String a, String b) {
        int length = Math.min(a.length(), b.length());
        for (int i = 0; i < length; i++) {
            int difference = Integer.compare(weight(a.charAt(i)), weight(b.charAt(i)));
            if (difference != 0) {
                return difference;
            }
        }
        if (a.length() != b.length()) {
            return Integer.compare(a.length(), b.length());
        }
        for (int i = 0; i < length; i++) {
            if (a.charAt(i) != b.charAt(i)) {
                return Character.isLowerCase(a.charAt(i)) ? -1 : 1;
            }
        }
        return 0;
    }

    private static int weight(char c) {
        if (Character.isWhitespace(c) || c == ' ') {
            return 0;
        }
        int mark = MARKS.indexOf(c);
        if (mark >= 0) {
            return 1 + mark;
        }
        if (c >= '0' && c <= '9') {
            return 1000 + c - '0';
        }
        // Hindi letters, vowel signs and the halant sort in their Unicode order, after English letters
        if (c >= 0x0900 && c <= 0x097F) {
            return 200_000 + c;
        }
        return Character.isLetter(c) ? 100_000 + Character.toLowerCase(c) : 2000 + c;
    }
}
