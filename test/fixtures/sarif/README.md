# SARIF 2.1.0 schema

`sarif-schema-2.1.0.json` is the SARIF 2.1.0 JSON schema as SchemaStore publishes it (the OASIS schema in
JSON Schema draft-07 form, which is the address GitHub's documentation gives for SARIF uploads). Copied
unchanged on 2026-12-29 from
`https://raw.githubusercontent.com/SchemaStore/schemastore/master/src/schemas/json/sarif-2.1.0.json`.

`test/security-review-check.test.ts` validates the SARIF that `spell security review check` writes
against it. It is test data only and is not shipped in the package.
