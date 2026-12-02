package org.naruprof.kong.ws.rest;

<<<<<<< HEAD
=======
import org.naruprof.kong.infra.ClusterStatus;
>>>>>>> 6b7b0fc (added HTTPS redirect and load balancing)
import org.naruprof.kong.infra.GatewayStatus;
import org.naruprof.kong.infra.UpstreamHealth;
import org.naruprof.kong.service.api.GatewayLifecycleFacade;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * WS-REST adapter exposing Kong gateway lifecycle status and upstream readiness.
 * Depends strictly on the published service-api facade and infra types.
 */
@RestController
@RequestMapping("/api/gateway")
public class GatewayStatusController {

    private final GatewayLifecycleFacade gatewayLifecycle;

    public GatewayStatusController(GatewayLifecycleFacade gatewayLifecycle) {
        this.gatewayLifecycle = gatewayLifecycle;
    }

    @GetMapping("/status")
    public GatewayStatus getStatus() {
        return gatewayLifecycle.getGatewayStatus();
    }

    @GetMapping("/upstreams")
    public List<UpstreamHealth> getUpstreams() {
        return gatewayLifecycle.checkUpstreamReadiness();
    }
<<<<<<< HEAD
=======

    @GetMapping("/cluster")
    public ClusterStatus getCluster() {
        return gatewayLifecycle.getClusterStatus();
    }
>>>>>>> 6b7b0fc (added HTTPS redirect and load balancing)
}
