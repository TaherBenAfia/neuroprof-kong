package org.naruprof.kong.service.impl;

import org.naruprof.kong.dal.api.KongProcessPort;
import org.naruprof.kong.dal.api.UpstreamProbePort;
<<<<<<< HEAD
=======
import org.naruprof.kong.infra.ClusterStatus;
>>>>>>> 6b7b0fc (added HTTPS redirect and load balancing)
import org.naruprof.kong.infra.GatewayState;
import org.naruprof.kong.infra.GatewayStatus;
import org.naruprof.kong.infra.UpstreamHealth;
import org.naruprof.kong.service.api.GatewayConfigurationFacade;
import org.naruprof.kong.service.api.GatewayLifecycleFacade;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.nio.file.Path;
import java.util.List;
import java.util.concurrent.atomic.AtomicReference;

/**
 * Internal gateway lifecycle orchestration service.
 * Coordinates config validation, native process startup/shutdown, and peer readiness probing.
 */
@Service
public class GatewayLifecycleService implements GatewayLifecycleFacade {

    private static final Logger log = LoggerFactory.getLogger(GatewayLifecycleService.class);

    private final GatewayConfigurationFacade configurationFacade;
    private final KongProcessPort processPort;
    private final UpstreamProbePort upstreamProbePort;

    private final String kongBin;
    private final Path nativeConfig;
    private final Path config;
    private final String publicOrigin;
    private final String kongPrefix;
    private final String statusUrl;
    private final String rendererUrl;
    private final String vertxUrl;
    private final String naruHttpUrl;
    private final String twinUrl;

    private final AtomicReference<GatewayState> state = new AtomicReference<>(GatewayState.STOPPED);
    private volatile String lastError = null;
    private volatile boolean running = false;
    private volatile boolean spawnedProcess = false;

    public GatewayLifecycleService(
            GatewayConfigurationFacade configurationFacade,
            KongProcessPort processPort,
            UpstreamProbePort upstreamProbePort,
            @Value("${naruprof.kong.bin:kong}") String kongBin,
            @Value("${naruprof.kong.native-conf:config/kong-native.conf}") String nativeConfig,
            @Value("${naruprof.kong.config:config/kong-native.yml}") String config,
            @Value("${naruprof.public-origin:http://127.0.0.1:8080}") String publicOrigin,
            @Value("${naruprof.kong.prefix:/usr/local/kong}") String kongPrefix,
            @Value("${naruprof.kong.status-url:http://127.0.0.1:8100/status}") String statusUrl,
            @Value("${RENDERER_URL:http://127.0.0.1:3000}") String rendererUrl,
            @Value("${VERTX_URL:http://127.0.0.1:8081}") String vertxUrl,
            @Value("${NARU_HTTP_URL:http://127.0.0.1:8082}") String naruHttpUrl,
            @Value("${TWIN_URL:http://127.0.0.1:8083}") String twinUrl) {
        this.configurationFacade = configurationFacade;
        this.processPort = processPort;
        this.upstreamProbePort = upstreamProbePort;
        this.kongBin = kongBin;
        this.nativeConfig = Path.of(nativeConfig);
        this.config = Path.of(config);
        this.publicOrigin = publicOrigin;
        this.kongPrefix = kongPrefix;
        this.statusUrl = statusUrl;
        this.rendererUrl = rendererUrl;
        this.vertxUrl = vertxUrl;
        this.naruHttpUrl = naruHttpUrl;
        this.twinUrl = twinUrl;
    }

    @Override
    public void start() {
        try {
            startGateway();
        } catch (Exception e) {
            log.error("Failed to start Kong gateway", e);
            lastError = e.getMessage();
            state.set(GatewayState.FAILED);
        }
    }

    @Override
    public void stop() {
        try {
            stopGateway();
        } catch (Exception e) {
            log.error("Failed to stop Kong gateway", e);
            lastError = e.getMessage();
        }
    }

    @Override
    public void stop(Runnable callback) {
        stop();
        callback.run();
    }

    @Override
    public boolean isRunning() {
        return running;
    }

    @Override
    public int getPhase() {
        return Integer.MAX_VALUE - 100;
    }

    @Override
    public boolean isAutoStartup() {
        return true;
    }

    @Override
    public GatewayStatus startGateway() throws Exception {
        String token = System.getenv("GATEWAY_TO_VERTX_TOKEN");
        if (token == null || token.isBlank()) {
            lastError = "GATEWAY_TO_VERTX_TOKEN must be set in the environment before starting Kong";
            state.set(GatewayState.FAILED);
            throw new IllegalStateException(lastError);
        }

        state.set(GatewayState.STARTING);
        lastError = null;
        log.info("Validating Kong configuration: {}", config);
        configurationFacade.validate(kongBin, config);

        if (processPort.isAlreadyActive(publicOrigin)) {
            running = true;
            spawnedProcess = false;
            state.set(GatewayState.RUNNING);
            log.info("Kong gateway is already active and ready at {}", publicOrigin);
            return getGatewayStatus();
        }

        spawnedProcess = true;
        processPort.startProcess(kongBin, nativeConfig, kongPrefix);
        processPort.waitForReadiness(statusUrl);

        running = true;
        state.set(GatewayState.RUNNING);
        log.info("Kong gateway started and ready at {}", publicOrigin);
        return getGatewayStatus();
    }

    @Override
    public GatewayStatus stopGateway() throws Exception {
        state.set(GatewayState.STOPPING);
        if (!spawnedProcess) {
            running = false;
            state.set(GatewayState.STOPPED);
            log.info("Kong gateway was externally active; preserved on shutdown");
            return getGatewayStatus();
        }

        processPort.stopProcess(kongBin, kongPrefix);
        running = false;
        spawnedProcess = false;
        state.set(GatewayState.STOPPED);
        log.info("Kong gateway stopped");
        return getGatewayStatus();
    }

    @Override
    public GatewayStatus getGatewayStatus() {
        return new GatewayStatus(
                state.get().name().toLowerCase(),
                config.toString(),
                publicOrigin,
                lastError
        );
    }

    @Override
    public List<UpstreamHealth> checkUpstreamReadiness() {
        // Per FINAL handoff & integration-v1.md:
        // Renderer probes GET /, Vert.x/NARU/Twin probe GET /internal/health/ready without role tokens.
        // Twin is optional so catching-up Ditto does not block core startup.
        return List.of(
                upstreamProbePort.probe("renderer", rendererUrl + "/", false),
<<<<<<< HEAD
                upstreamProbePort.probe("vertx", vertxUrl + "/internal/health/ready", false),
=======
                upstreamProbePort.probe("vertx-peer-1", vertxUrl + "/internal/health/ready", false),
                upstreamProbePort.probe("vertx-peer-2", System.getenv().getOrDefault("VERTX_PEER_2_URL", "http://127.0.0.1:8084") + "/internal/health/ready", true),
>>>>>>> 6b7b0fc (added HTTPS redirect and load balancing)
                upstreamProbePort.probe("naru", naruHttpUrl + "/internal/health/ready", false),
                upstreamProbePort.probe("twin", twinUrl + "/internal/health/ready", true)
        );
    }
<<<<<<< HEAD
=======

    @Override
    public ClusterStatus getClusterStatus() {
        String mode = System.getenv().getOrDefault("KONG_MODE", "db-less");
        String httpsOrigin = System.getenv().getOrDefault("NARUPROF_HTTPS_ORIGIN", "https://127.0.0.1:8443");
        boolean httpsEnabled = java.nio.file.Files.isRegularFile(Path.of("certs/kong.crt"))
                || Boolean.parseBoolean(System.getenv().getOrDefault("KONG_HTTPS_ENABLED", "false"));

        String node1Url = System.getenv().getOrDefault("KONG_NODE_1_STATUS_URL", "http://127.0.0.1:8100/status");
        String node2Url = System.getenv().getOrDefault("KONG_NODE_2_STATUS_URL", "http://127.0.0.1:8102/status");

        List<UpstreamHealth> kongNodes = List.of(
                upstreamProbePort.probe("kong-node-1", node1Url, false),
                upstreamProbePort.probe("kong-node-2", node2Url, true)
        );
        return new ClusterStatus(mode, httpsEnabled, httpsOrigin, kongNodes, checkUpstreamReadiness());
    }
>>>>>>> 6b7b0fc (added HTTPS redirect and load balancing)
}
