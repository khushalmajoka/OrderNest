package com.ordernest.server.web;

import java.io.IOException;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

import org.springframework.web.filter.OncePerRequestFilter;

/** Times every request for {@link RequestStats}. Never changes the request or the answer. */
class RequestStatsFilter extends OncePerRequestFilter {

    private final RequestStats stats;

    RequestStatsFilter(RequestStats stats) {
        this.stats = stats;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        long started = System.nanoTime();
        int status = 500; // if the chain throws, it is a server failure
        try {
            chain.doFilter(request, response);
            status = response.getStatus();
        } finally {
            try {
                stats.record(request.getMethod(), request.getRequestURI(), status, (System.nanoTime() - started) / 1_000_000);
            } catch (RuntimeException ignored) {
                // counting must never break an answer
            }
        }
    }
}
