package org.naruprof.kong.dal.api;

import java.nio.file.Path;

/**
 * DAL port for native Kong process lifecycle management.
 */
public interface KongProcessPort {

    boolean isAlreadyActive(String publicOrigin);

    void startProcess(String kongBin, Path nativeConfig, String kongPrefix) throws Exception;

    void waitForReadiness(String statusUrl) throws Exception;

    void stopProcess(String kongBin, String kongPrefix) throws Exception;
}
