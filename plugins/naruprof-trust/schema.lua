return {
  name = "naruprof-trust",
  fields = {
    { config = {
        type = "record",
        fields = {
          { log_timing = { type = "boolean", default = true } },
          { bearer = { type = "string", required = true, referenceable = true, encrypted = true } },
          { internal_identity_headers = {
              type = "array",
              elements = { type = "string" },
              default = { "X-NaruProf-Service", "X-NaruProf-Agent", "X-NaruProf-Internal" },
          } },
        },
      },
    },
  },
}
