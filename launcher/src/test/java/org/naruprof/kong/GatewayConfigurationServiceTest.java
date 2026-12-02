package org.naruprof.kong;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.naruprof.kong.dal.kong.NativeKongConfigParserAdapter;
import org.naruprof.kong.infra.GatewayStatus;
import org.naruprof.kong.service.impl.GatewayConfigurationService;

import java.nio.file.Files;
import java.nio.file.Path;

import static org.junit.jupiter.api.Assertions.*;

class GatewayConfigurationServiceTest {
    @TempDir
    Path temp;

    private final GatewayConfigurationService service =
            new GatewayConfigurationService(new NativeKongConfigParserAdapter());

    @Test
    void validatesDeclarativeConfig() throws Exception {
        Path config = temp.resolve("kong.yml");
        Files.writeString(config, "_format_version: \"3.0\"\nservices:\n");
        assertDoesNotThrow(() -> service.validate(config));
    }

    @Test
    void rejectsMissingConfig() {
        assertThrows(IllegalArgumentException.class,
                () -> service.validate(temp.resolve("missing.yml")));
    }

    @Test
    void rejectsInvalidConfigKeys() throws Exception {
        Path config = temp.resolve("invalid.yml");
        Files.writeString(config, "foo: bar\n");
        assertThrows(IllegalArgumentException.class,
                () -> service.validate(config));
    }

    @Test
    void statusRecordPreservesFields() {
        GatewayStatus status = new GatewayStatus(
                "running", "/path/to/config.yml", "http://127.0.0.1:8080");
        assertEquals("running", status.state());
        assertEquals("/path/to/config.yml", status.declarativeConfig());
        assertEquals("http://127.0.0.1:8080", status.publicOrigin());
        assertNull(status.error());
    }
}
