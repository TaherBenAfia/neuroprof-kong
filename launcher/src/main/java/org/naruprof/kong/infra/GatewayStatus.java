package org.naruprof.kong.infra;

/**
 * Published status snapshot of the Kong gateway lifecycle.
 */
public record GatewayStatus(
        String state,
        String declarativeConfig,
        String publicOrigin,
        String error
) {
    public GatewayStatus(String state, String declarativeConfig, String publicOrigin) {
        this(state, declarativeConfig, publicOrigin, null);
    }
}
