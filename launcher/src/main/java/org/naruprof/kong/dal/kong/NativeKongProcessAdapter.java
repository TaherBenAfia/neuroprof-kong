package org.naruprof.kong.dal.kong;

import org.naruprof.kong.dal.api.KongProcessPort;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.net.HttpURLConnection;
import java.net.URI;
import java.nio.file.Path;
import java.util.concurrent.TimeUnit;

/**
 * Concrete native Kong process adapter implementing KongProcessPort.
 */
@Component
public class NativeKongProcessAdapter implements KongProcessPort {

    private static final Logger log = LoggerFactory.getLogger(NativeKongProcessAdapter.class);
    private static final int READINESS_TIMEOUT_MS = 30_000;
    private static final int READINESS_POLL_INTERVAL_MS = 500;

    @Override
    public boolean isAlreadyActive(String publicOrigin) {
        try {
            HttpURLConnection conn = (HttpURLConnection) URI.create(publicOrigin + "/health").toURL().openConnection();
            conn.setConnectTimeout(1500);
            conn.setReadTimeout(1500);
            int code = conn.getResponseCode();
            conn.disconnect();
            return code == 200 || code == 404;
        } catch (Exception ignored) {
            return false;
        }
    }

    @Override
    public void startProcess(String kongBin, Path nativeConfig, String kongPrefix) throws Exception {
        log.info("Starting Kong with prefix: {}", kongPrefix);
        ProcessBuilder pb = new ProcessBuilder(
                kongBin, "start",
                "-c", nativeConfig.toAbsolutePath().toString(),
                "--prefix", kongPrefix)
                .redirectErrorStream(true)
                .inheritIO();

        // Pass environment without exposing secrets on the command line
        pb.environment().putAll(System.getenv());

        Process process = pb.start();
        boolean exited = process.waitFor(60, TimeUnit.SECONDS);
        if (!exited) {
            process.destroyForcibly();
            throw new IllegalStateException("kong start did not exit within 60 seconds");
        }
        int exitCode = process.exitValue();
        if (exitCode != 0) {
            throw new IllegalStateException("kong start failed with exit code " + exitCode);
        }
    }

    @Override
    public void waitForReadiness(String statusUrl) throws Exception {
        log.info("Waiting for Kong readiness at {}", statusUrl);
        long deadline = System.currentTimeMillis() + READINESS_TIMEOUT_MS;
        while (System.currentTimeMillis() < deadline) {
            try {
                HttpURLConnection conn = (HttpURLConnection) URI.create(statusUrl).toURL().openConnection();
                conn.setConnectTimeout(2000);
                conn.setReadTimeout(2000);
                conn.setRequestMethod("GET");
                int code = conn.getResponseCode();
                conn.disconnect();
                if (code == 200) {
                    log.info("Kong is ready (status 200)");
                    return;
                }
            } catch (IOException ignored) {
                // Not ready yet
            }
            Thread.sleep(READINESS_POLL_INTERVAL_MS);
        }
        throw new IllegalStateException(
                "Kong did not become ready within " + READINESS_TIMEOUT_MS + "ms at " + statusUrl);
    }

    @Override
    public void stopProcess(String kongBin, String kongPrefix) throws Exception {
        log.info("Stopping Kong with prefix: {}", kongPrefix);
        ProcessBuilder pb = new ProcessBuilder(
                kongBin, "quit", "--prefix", kongPrefix)
                .redirectErrorStream(true)
                .inheritIO();
        Process process = pb.start();
        boolean exited = process.waitFor(30, TimeUnit.SECONDS);
        if (!exited) {
            log.warn("kong quit timed out, trying kong stop --prefix {}", kongPrefix);
            process.destroyForcibly();
            ProcessBuilder stopPb = new ProcessBuilder(
                    kongBin, "stop", "--prefix", kongPrefix)
                    .redirectErrorStream(true)
                    .inheritIO();
            Process stopProcess = stopPb.start();
            stopProcess.waitFor(15, TimeUnit.SECONDS);
        }
    }
}
