package org.naruprof.kong.service.impl;

import org.naruprof.kong.dal.api.KongConfigParserPort;
import org.naruprof.kong.service.api.GatewayConfigurationFacade;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.nio.file.Files;
import java.nio.file.Path;

/**
 * Internal configuration validation service.
 * Performs structural checks and delegates native binary validation through KongConfigParserPort.
 */
@Service
public class GatewayConfigurationService implements GatewayConfigurationFacade {

    private static final Logger log = LoggerFactory.getLogger(GatewayConfigurationService.class);

    private final KongConfigParserPort configParserPort;

    public GatewayConfigurationService(KongConfigParserPort configParserPort) {
        this.configParserPort = configParserPort;
    }

    @Override
    public void validate(String kongBin, Path config) throws Exception {
        if (!Files.isRegularFile(config)) {
            throw new IllegalArgumentException("Kong declarative config not found: " + config);
        }

        String text = Files.readString(config);
        if (!text.contains("_format_version:") || !text.contains("services:")) {
            throw new IllegalArgumentException("Invalid Kong declarative config (missing required keys): " + config);
        }

        boolean binaryValidated = configParserPort.parseWithBinary(kongBin, config);
        if (binaryValidated) {
            log.info("Kong config validated via native binary: {}", config);
        } else {
            log.warn("Kong binary '{}' unavailable; structural validation passed for {}", kongBin, config);
        }
    }

    @Override
    public void validate(Path config) throws Exception {
        validate("kong", config);
    }
}
