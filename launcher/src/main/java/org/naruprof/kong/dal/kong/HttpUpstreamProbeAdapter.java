package org.naruprof.kong.dal.kong;

import org.naruprof.kong.dal.api.UpstreamProbePort;
import org.naruprof.kong.infra.UpstreamHealth;
import org.springframework.stereotype.Component;

import java.net.HttpURLConnection;
import java.net.URI;

/**
 * Concrete HTTP health probe adapter for peer modules.
 */
@Component
public class HttpUpstreamProbeAdapter implements UpstreamProbePort {

    @Override
    public UpstreamHealth probe(String name, String healthUrl, boolean optional) {
        try {
            HttpURLConnection conn = (HttpURLConnection) URI.create(healthUrl).toURL().openConnection();
            conn.setConnectTimeout(1500);
            conn.setReadTimeout(1500);
            conn.setRequestMethod("GET");
            int code = conn.getResponseCode();
            conn.disconnect();
            return new UpstreamHealth(name, healthUrl, code >= 200 && code < 300, code, optional);
        } catch (Exception e) {
            return new UpstreamHealth(name, healthUrl, false, 0, optional);
        }
    }
}
