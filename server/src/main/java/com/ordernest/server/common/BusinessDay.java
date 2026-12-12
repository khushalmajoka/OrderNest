package com.ordernest.server.common;

import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;

import org.springframework.stereotype.Component;

import com.ordernest.server.config.AppSettings;

/** The calendar day in the shop's time zone (not UTC), written YYYYMMDD. */
@Component
public class BusinessDay {

    private final DateTimeFormatter format;
    private final ZoneId zone;

    public BusinessDay(AppSettings settings) {
        this.zone = ZoneId.of(settings.timeZone());
        this.format = DateTimeFormatter.ofPattern("yyyyMMdd").withZone(zone);
    }

    public String stamp(Instant moment) {
        return format.format(moment);
    }

    public ZoneId zone() {
        return zone;
    }

    public String today() {
        return stamp(Instant.now());
    }
}
