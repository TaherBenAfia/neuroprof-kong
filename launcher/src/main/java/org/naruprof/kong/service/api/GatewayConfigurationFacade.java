package org.naruprof.kong.service.api;

import java.nio.file.Path;

/**
 * Published module facade for validating Kong declarative configurations.
 */
public interface GatewayConfigurationFacade {

    void validate(String kongBin, Path config) throws Exception;

    void validate(Path config) throws Exception;
}
