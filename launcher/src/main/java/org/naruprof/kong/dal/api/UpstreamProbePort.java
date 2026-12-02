package org.naruprof.kong.dal.api;

import org.naruprof.kong.infra.UpstreamHealth;

/**
 * DAL port for private readiness probing of peer modules (Renderer, Vert.x, NARU, Ditto/Twin).
 */
public interface UpstreamProbePort {

    UpstreamHealth probe(String name, String healthUrl, boolean optional);
}
