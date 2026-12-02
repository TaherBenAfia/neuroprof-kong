package org.naruprof.kong.infra;

/**
 * Published readiness status of an upstream NaruProf module.
 */
public record UpstreamHealth(
        String name,
        String url,
        boolean ready,
        int statusCode,
        boolean optional
) {
}
