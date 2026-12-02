package org.naruprof.kong;

import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.stream.Stream;

import static org.junit.jupiter.api.Assertions.*;

/**
 * Enforces Pyramid Architecture structural boundaries across launcher packages:
 * - infra: no dependencies on service.*, dal.*, ws.*
 * - dal.api / service.api: depend only on infra (no impl, no concrete dal, no ws)
 * - service.impl: depends on service.api, dal.api, infra (never dal.kong or ws.rest)
 * - dal.kong: depends on dal.api, infra (never service.api, service.impl, or ws.rest)
 * - ws.rest: depends on service.api, infra (never service.impl, dal.api, or dal.kong)
 */
class PyramidArchitectureTest {

    private static final Path JAVA_ROOT = Path.of("src/main/java/org/naruprof/kong");

    @Test
    void infraHasNoUpwardDependencies() throws IOException {
        assertNoForbiddenImports("infra", List.of(
                "org.naruprof.kong.service.",
                "org.naruprof.kong.dal.",
                "org.naruprof.kong.ws."
        ));
    }

    @Test
    void serviceApiDependsOnlyOnInfra() throws IOException {
        assertNoForbiddenImports("service/api", List.of(
                "org.naruprof.kong.service.impl.",
                "org.naruprof.kong.dal.",
                "org.naruprof.kong.ws."
        ));
    }

    @Test
    void dalApiDependsOnlyOnInfra() throws IOException {
        assertNoForbiddenImports("dal/api", List.of(
                "org.naruprof.kong.dal.kong.",
                "org.naruprof.kong.service.",
                "org.naruprof.kong.ws."
        ));
    }

    @Test
    void serviceImplNeverTouchesConcreteDalOrWs() throws IOException {
        assertNoForbiddenImports("service/impl", List.of(
                "org.naruprof.kong.dal.kong.",
                "org.naruprof.kong.ws."
        ));
    }

    @Test
    void dalKongNeverTouchesServiceOrWs() throws IOException {
        assertNoForbiddenImports("dal/kong", List.of(
                "org.naruprof.kong.service.",
                "org.naruprof.kong.ws."
        ));
    }

    @Test
    void wsRestDependsOnlyOnServiceApiAndInfra() throws IOException {
        assertNoForbiddenImports("ws/rest", List.of(
                "org.naruprof.kong.service.impl.",
                "org.naruprof.kong.dal."
        ));
    }

    private void assertNoForbiddenImports(String layerDir, List<String> forbiddenPrefixes) throws IOException {
        Path dir = JAVA_ROOT.resolve(layerDir);
        assertTrue(Files.isDirectory(dir), "Expected Pyramid layer directory: " + dir);

        try (Stream<Path> files = Files.walk(dir)) {
            List<Path> javaFiles = files.filter(p -> p.toString().endsWith(".java")).toList();
            assertFalse(javaFiles.isEmpty(), "Expected Java files in layer: " + layerDir);

            for (Path file : javaFiles) {
                List<String> lines = Files.readAllLines(file);
                for (String line : lines) {
                    String trimmed = line.trim();
                    if (trimmed.startsWith("import ")) {
                        for (String forbidden : forbiddenPrefixes) {
                            assertFalse(
                                    trimmed.contains(forbidden),
                                    () -> "Pyramid violation in " + file + ": forbidden import '" + trimmed + "'");
                        }
                    }
                }
            }
        }
    }
}
