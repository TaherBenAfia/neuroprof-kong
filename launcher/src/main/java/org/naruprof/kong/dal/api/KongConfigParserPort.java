package org.naruprof.kong.dal.api;

import java.nio.file.Path;

/**
 * DAL port for invoking the native Kong binary to parse and validate declarative YAML.
 */
public interface KongConfigParserPort {

    /**
     * Validates the declarative YAML using the native Kong binary if available.
     * Returns true if the native binary executed validation, or false if the binary
     * is unavailable and only structural validation applies.
     */
    boolean parseWithBinary(String kongBin, Path config) throws Exception;
}
