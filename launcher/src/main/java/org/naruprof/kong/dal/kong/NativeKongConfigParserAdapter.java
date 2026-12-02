package org.naruprof.kong.dal.kong;

import org.naruprof.kong.dal.api.KongConfigParserPort;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.nio.file.Path;
import java.util.concurrent.TimeUnit;

/**
 * Concrete adapter executing `kong config parse` against the native Kong binary.
 */
@Component
public class NativeKongConfigParserAdapter implements KongConfigParserPort {

    private static final Logger log = LoggerFactory.getLogger(NativeKongConfigParserAdapter.class);

    @Override
    public boolean parseWithBinary(String kongBin, Path config) throws Exception {
        try {
            ProcessBuilder pb = new ProcessBuilder(kongBin, "config", "parse", config.toAbsolutePath().toString())
                    .redirectErrorStream(true);
            Process process = pb.start();
            String output = new String(process.getInputStream().readAllBytes());
            boolean finished = process.waitFor(30, TimeUnit.SECONDS);
            if (!finished) {
                process.destroyForcibly();
                throw new IllegalStateException("kong config parse timed out after 30s");
            }
            int exitCode = process.exitValue();
            if (exitCode != 0) {
                String sanitised = output.replaceAll("(?i)(bearer|token|secret|authorization)[^\\s,]*", "[REDACTED]");
                throw new IllegalArgumentException(
                        "kong config parse failed (exit " + exitCode + "): " + sanitised);
            }
            return true;
        } catch (IOException e) {
            log.debug("Kong binary '{}' unavailable: {}", kongBin, e.getMessage());
            return false;
        }
    }
}
