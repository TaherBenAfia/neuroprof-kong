package org.naruprof.kong;

import org.junit.jupiter.api.Test;
import org.naruprof.kong.dal.api.KongProcessPort;
import org.naruprof.kong.dal.api.UpstreamProbePort;
import org.naruprof.kong.infra.GatewayStatus;
import org.naruprof.kong.infra.UpstreamHealth;
import org.naruprof.kong.service.api.GatewayConfigurationFacade;
import org.naruprof.kong.service.impl.GatewayLifecycleService;

import java.nio.file.Path;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class GatewayLifecycleServiceTest {

    private final GatewayConfigurationFacade noopConfig = new GatewayConfigurationFacade() {
        @Override
        public void validate(String kongBin, Path config) {
        }

        @Override
        public void validate(Path config) {
        }
    };

    private final KongProcessPort fakeProcessPort = new KongProcessPort() {
        @Override
        public boolean isAlreadyActive(String publicOrigin) {
            return true;
        }

        @Override
        public void startProcess(String kongBin, Path nativeConfig, String kongPrefix) {
        }

        @Override
        public void waitForReadiness(String statusUrl) {
        }

        @Override
        public void stopProcess(String kongBin, String kongPrefix) {
        }
    };

    private final UpstreamProbePort fakeProbePort = (name, healthUrl, optional) ->
            new UpstreamHealth(name, healthUrl, !optional, optional ? 503 : 200, optional);

    @Test
    void checksAllFourModuleReadinessIncludingOptionalTwin() {
        GatewayLifecycleService service = new GatewayLifecycleService(
                noopConfig, fakeProcessPort, fakeProbePort,
                "kong", "config/kong-native.conf", "config/kong-native.yml",
                "http://127.0.0.1:8080", "/usr/local/kong", "http://127.0.0.1:8100/status",
                "http://127.0.0.1:3000", "http://127.0.0.1:8081",
                "http://127.0.0.1:8082", "http://127.0.0.1:8083"
        );

        List<UpstreamHealth> upstreams = service.checkUpstreamReadiness();
<<<<<<< HEAD
        assertEquals(4, upstreams.size());
        assertTrue(upstreams.stream().anyMatch(u -> u.name().equals("renderer") && u.url().endsWith("/") && u.ready() && !u.optional()));
        assertTrue(upstreams.stream().anyMatch(u -> u.name().equals("vertx") && u.url().endsWith("/internal/health/ready") && u.ready() && !u.optional()));
        assertTrue(upstreams.stream().anyMatch(u -> u.name().equals("naru") && u.url().equals("http://127.0.0.1:8082/internal/health/ready") && u.ready() && !u.optional()));
        assertTrue(upstreams.stream().anyMatch(u -> u.name().equals("twin") && u.url().endsWith("/internal/health/ready") && !u.ready() && u.optional()));
=======
        assertEquals(5, upstreams.size());
        assertTrue(upstreams.stream().anyMatch(u -> u.name().equals("renderer") && u.url().endsWith("/") && u.ready() && !u.optional()));
        assertTrue(upstreams.stream().anyMatch(u -> u.name().equals("vertx-peer-1") && u.url().endsWith("/internal/health/ready") && u.ready() && !u.optional()));
        assertTrue(upstreams.stream().anyMatch(u -> u.name().equals("vertx-peer-2") && u.url().endsWith("/internal/health/ready") && u.optional()));
        assertTrue(upstreams.stream().anyMatch(u -> u.name().equals("naru") && u.url().equals("http://127.0.0.1:8082/internal/health/ready") && u.ready() && !u.optional()));
        assertTrue(upstreams.stream().anyMatch(u -> u.name().equals("twin") && u.url().endsWith("/internal/health/ready") && !u.ready() && u.optional()));

        var cluster = service.getClusterStatus();
        assertEquals(2, cluster.kongNodes().size());
        assertEquals(5, cluster.backendPeers().size());
>>>>>>> 6b7b0fc (added HTTPS redirect and load balancing)
    }

    @Test
    void initialStatusIsStopped() {
        GatewayLifecycleService service = new GatewayLifecycleService(
                noopConfig, fakeProcessPort, fakeProbePort,
                "kong", "config/kong-native.conf", "config/kong-native.yml",
                "http://127.0.0.1:8080", "/usr/local/kong", "http://127.0.0.1:8100/status",
                "http://127.0.0.1:3000", "http://127.0.0.1:8081",
                "http://127.0.0.1:8082", "http://127.0.0.1:8083"
        );

        GatewayStatus status = service.getGatewayStatus();
        assertEquals("stopped", status.state());
        assertEquals("http://127.0.0.1:8080", status.publicOrigin());
    }
}
