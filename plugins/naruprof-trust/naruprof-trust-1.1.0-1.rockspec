package = "naruprof-trust"
version = "1.1.0-1"

source = {
  url = "git+https://github.com/naruprof/naruprof-kong.git",
  tag = "v1.1.0"
}

description = {
  summary = "NaruProf edge trust, header sanitization, and SSE cache-control plugin for Kong Gateway",
  license = "Apache-2.0"
}

dependencies = {
  "lua >= 5.1"
}

build = {
  type = "builtin",
  modules = {
    ["kong.plugins.naruprof-trust.handler"] = "handler.lua",
    ["kong.plugins.naruprof-trust.schema"] = "schema.lua"
  }
}
