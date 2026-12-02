package org.naruprof.kong.infra;

/**
 * Lifecycle states of the Kong gateway.
 */
public enum GatewayState {
    STOPPED,
    STARTING,
    RUNNING,
    FAILED,
    STOPPING
}
