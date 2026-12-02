package org.naruprof.kong.service.api;

<<<<<<< HEAD
=======
import org.naruprof.kong.infra.ClusterStatus;
>>>>>>> 6b7b0fc (added HTTPS redirect and load balancing)
import org.naruprof.kong.infra.GatewayStatus;
import org.naruprof.kong.infra.UpstreamHealth;
import org.springframework.context.SmartLifecycle;

import java.util.List;

/**
 * Published module facade for managing Kong gateway lifecycle and checking peer readiness.
 */
public interface GatewayLifecycleFacade extends SmartLifecycle {

    GatewayStatus getGatewayStatus();

    GatewayStatus startGateway() throws Exception;

    GatewayStatus stopGateway() throws Exception;

    List<UpstreamHealth> checkUpstreamReadiness();
<<<<<<< HEAD
=======

    ClusterStatus getClusterStatus();
>>>>>>> 6b7b0fc (added HTTPS redirect and load balancing)
}
