package com.ordernest.server.order;

import java.time.DateTimeException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.ZoneOffset;
import java.util.Date;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Days and dates, read and written the way the Node server does it. */
final class Days {

    static final ZoneOffset INDIA = ZoneOffset.ofHoursMinutes(5, 30);

    private static final Pattern DAY = Pattern.compile("(\\d{4})-(\\d{2})-(\\d{2})");
    private static final Pattern DATE_TIME = Pattern.compile(
            "(\\d{4})(?:-(\\d{1,2})(?:-(\\d{1,2}))?)?(?:[T ](\\d{2}):(\\d{2})(?::(\\d{2})(?:\\.(\\d+))?)?)?(Z|[+-]\\d{2}:?\\d{2})?");
    // September is "Sept" in the Node server's British dates
    private static final String[] MONTHS = { "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sept", "Oct", "Nov", "Dec" };

    private Days() {
    }

    /** "2026-11-20" as a day; null when it is not one. Like Node, 30 February rolls into March. */
    static LocalDate loose(String text) {
        Matcher m = DAY.matcher(text);
        return m.matches() ? day(Integer.parseInt(m.group(1)), Integer.parseInt(m.group(2)), Integer.parseInt(m.group(3))) : null;
    }

    private static LocalDate day(int year, int month, int day) {
        if (month < 1 || month > 12 || day < 1 || day > 31) {
            return null;
        }
        return LocalDate.of(year, month, 1).plusDays(day - 1L);
    }

    /** "2026-11-20", or the same with a time and zone (UTC when none); null when it cannot be read. */
    static Date parse(String text) {
        Matcher m = DATE_TIME.matcher(text);
        if (!m.matches()) {
            return null;
        }
        LocalDate day = day(Integer.parseInt(m.group(1)), part(m.group(2), 1), part(m.group(3), 1));
        if (day == null) {
            return null;
        }
        try {
            String fraction = m.group(7) == null ? "" : m.group(7);
            int millis = Integer.parseInt((fraction + "000").substring(0, 3));
            LocalTime time = LocalTime.of(part(m.group(4), 0), part(m.group(5), 0), part(m.group(6), 0), millis * 1_000_000);
            String zone = m.group(8);
            ZoneOffset offset = zone == null ? ZoneOffset.UTC : ZoneOffset.of(zone);
            return Date.from(LocalDateTime.of(day, time).toInstant(offset));
        } catch (DateTimeException e) {
            return null;
        }
    }

    private static int part(String text, int fallback) {
        return text == null ? fallback : Integer.parseInt(text);
    }

    static Date startUtc(LocalDate day) {
        return Date.from(day.atStartOfDay().toInstant(ZoneOffset.UTC));
    }

    static Date endUtc(LocalDate day) {
        return Date.from(day.atTime(23, 59, 59, 999_000_000).toInstant(ZoneOffset.UTC));
    }

    static Date startIndia(LocalDate day) {
        return Date.from(day.atStartOfDay().toInstant(INDIA));
    }

    static Date endIndia(LocalDate day) {
        return Date.from(day.atTime(23, 59, 59, 999_000_000).toInstant(INDIA));
    }

    /** A YYYYMMDD stamp as a day. */
    static LocalDate ofStamp(String stamp) {
        return LocalDate.of(Integer.parseInt(stamp.substring(0, 4)), Integer.parseInt(stamp.substring(4, 6)),
                Integer.parseInt(stamp.substring(6, 8)));
    }

    /** "05 Jan 2026". */
    static String shown(LocalDate day) {
        return String.format(java.util.Locale.ROOT, "%02d %s %d", day.getDayOfMonth(), MONTHS[day.getMonthValue() - 1], day.getYear());
    }

    static LocalDate utcDay(Instant moment) {
        return moment.atZone(ZoneOffset.UTC).toLocalDate();
    }
}
