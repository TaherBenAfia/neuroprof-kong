import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const gatewayDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const pluginDir = path.join(gatewayDir, "plugins", "naruprof-trust");

test("Unit: naruprof-trust Lua plugin & Kong module registration", async (t) => {
  await t.test("handler.lua implements access, header_filter, log and uses only built-in Kong Lua modules", () => {
    const handlerPath = path.join(pluginDir, "handler.lua");
    assert.ok(fs.existsSync(handlerPath), "handler.lua must exist");
    const src = fs.readFileSync(handlerPath, "utf8");

    assert.match(src, /PRIORITY\s*=\s*1000/);
    assert.match(src, /VERSION\s*=\s*"1\.1\.0"/);
    assert.match(src, /function\s+trust:access\s*\(conf\)/);
    assert.match(src, /function\s+trust:header_filter\s*\(conf\)/);
    assert.match(src, /function\s+trust:log\s*\(conf\)/);
    assert.match(src, /clear_header\("Authorization"\)/);
    assert.match(src, /set_header\("Authorization",\s*"Bearer "\s*\.\.\s*bearer\)/);
    assert.match(src, /X-LearnHarness-Desktop/);

    // Verify all require(...) calls only reference bundled Kong modules
    const requires = [...src.matchAll(/require\("([^"]+)"\)/g)].map((m) => m[1]);
    assert.deepEqual(requires, ["kong.tools.uuid", "kong.tools.uuid"]);
  });

  await t.test("schema.lua declares referenceable encrypted bearer and internal identity headers", () => {
    const schemaPath = path.join(pluginDir, "schema.lua");
    assert.ok(fs.existsSync(schemaPath), "schema.lua must exist");
    const src = fs.readFileSync(schemaPath, "utf8");

    assert.match(src, /name\s*=\s*"naruprof-trust"/);
    assert.match(src, /bearer\s*=\s*\{[^}]*required\s*=\s*true[^}]*referenceable\s*=\s*true[^}]*encrypted\s*=\s*true/);
    assert.match(src, /log_timing/);
    assert.match(src, /internal_identity_headers/);
  });

  await t.test("rockspec packages kong.plugins.naruprof-trust.{handler,schema} matching VERSION", () => {
    const rockspecPath = path.join(pluginDir, "naruprof-trust-1.1.0-1.rockspec");
    assert.ok(fs.existsSync(rockspecPath), "naruprof-trust-1.1.0-1.rockspec must exist");
    const src = fs.readFileSync(rockspecPath, "utf8");

    assert.match(src, /package\s*=\s*"naruprof-trust"/);
    assert.match(src, /version\s*=\s*"1\.1\.0-1"/);
    assert.match(src, /\["kong\.plugins\.naruprof-trust\.handler"\]\s*=\s*"handler\.lua"/);
    assert.match(src, /\["kong\.plugins\.naruprof-trust\.schema"\]\s*=\s*"schema\.lua"/);
  });

  await t.test("kong-native.conf and compose files enable naruprof-trust, lua_package_path, and env vault", () => {
    const nativeConf = fs.readFileSync(path.join(gatewayDir, "config", "kong-native.conf"), "utf8");
    assert.match(nativeConf, /plugins\s*=\s*bundled,naruprof-trust/);
    assert.match(nativeConf, /lua_package_path\s*=/);
    assert.match(nativeConf, /vaults\s*=\s*env/);

    for (const composeFile of ["docker-compose.yml", "docker-compose.integrated.yml"]) {
      const compose = fs.readFileSync(path.join(gatewayDir, composeFile), "utf8");
      assert.match(compose, /KONG_PLUGINS:\s*bundled,naruprof-trust/, `${composeFile} missing KONG_PLUGINS`);
      assert.match(compose, /KONG_LUA_PACKAGE_PATH:/, `${composeFile} missing KONG_LUA_PACKAGE_PATH`);
      assert.match(compose, /KONG_VAULTS:\s*env/, `${composeFile} missing KONG_VAULTS: env`);
      assert.match(compose, /plugins\/naruprof-trust\/handler\.lua:/, `${composeFile} missing handler.lua mount`);
      assert.match(compose, /plugins\/naruprof-trust\/schema\.lua:/, `${composeFile} missing schema.lua mount`);
    }
  });
});
