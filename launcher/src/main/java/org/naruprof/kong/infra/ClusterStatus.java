package org.naruprof.kong.infra;

import java.util.List;

/**
 * Published cluster, HTTPS listener, and multi-peer health snapshot.
 */
public record ClusterStatus(
        String mode,
        boolean httpsEnabled,
        String httpsOrigin,
        List<UpstreamHealth> kongNodes,
        List<UpstreamHealth> backendPeers
) {
}
